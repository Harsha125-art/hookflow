
import https from "node:https";
import net from "node:net";

import prisma from "../config/prisma.js";
import { decrypt } from "../utils/encryption.js";
import { generateSignature } from "../utils/signature.js";
import { PermanentDeliveryError } from "../utils/error.js";
import { validateWebhookUrl } from "../utils/ssrf.js";

export const getDeliveryDetails = async (deliveryId) => {
  const delivery = await prisma.delivery.findUnique({
    where: {
      id: deliveryId,
    },
    include: {
      event: true,
      endpoint: true,
    },
  });

  if (!delivery) {
    throw new PermanentDeliveryError(
      `Delivery not found: ${deliveryId}`
    );
  }

  if (!delivery.endpoint.isActive) {
    throw new PermanentDeliveryError("Endpoint is inactive");
  }

  return delivery;
};

const sendPinnedRequest = (url, addresses, headers, body) => {
  const parsedUrl = new URL(url);

  // Prefer IPv4 for broader network compatibility.
  const selectedAddress =
    addresses.find((item) => item.family === 4) ?? addresses[0];

  return new Promise((resolve, reject) => {
    const options = {
      method: "POST",
      headers,
      timeout: 10000,

      lookup: (hostname, options, callback) => {
  if (options?.all) {
    callback(null, [
      {
        address: selectedAddress.address,
        family: selectedAddress.family,
      },
    ]);
  } else {
    callback(
      null,
      selectedAddress.address,
      selectedAddress.family
    );
  }
},
    };

    // Preserve TLS hostname verification and SNI.
    if (!net.isIP(parsedUrl.hostname)) {
      options.servername = parsedUrl.hostname;
    }

    const request = https.request(parsedUrl, options, (response) => {
      let responseBody = "";

      response.setEncoding("utf8");

      response.on("data", (chunk) => {
        if (responseBody.length < 1000) {
          responseBody += chunk.slice(
            0,
            1000 - responseBody.length
          );
        }
      });

      response.on("end", () => {
        resolve({
          success:
            response.statusCode >= 200 &&
            response.statusCode < 300,
          statusCode: response.statusCode,
          responseBody,
          retryAfter: response.headers["retry-after"] ?? null,
        });
      });
    });

    request.setTimeout(10000, () => {
      request.destroy(new Error("Webhook request timed out"));
    });

    request.on("error", reject);

    request.end(body);
  });
};

export const sendWebhook = async (delivery) => {
  const url = delivery.endpoint.url;

  // Resolve and validate every address before connecting.
  const addresses = await validateWebhookUrl(url);

  const secret = decrypt(delivery.endpoint.secret);

  const payloadString = JSON.stringify({
    id: delivery.event.id,
    eventType: delivery.event.eventType,
    payload: delivery.event.payload,
    createdAt: delivery.event.createdAt,
  });

  const signature = generateSignature(
    JSON.parse(payloadString),
    secret
  );

  // Connect only to an IP address returned by our validator.
  // Redirects are not automatically followed.
  return sendPinnedRequest(
    url,
    addresses,
    {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(payloadString),
      "X-HookFlow-Signature": signature,
      "X-HookFlow-Event-Id": delivery.event.id,
    },
    payloadString
  );
};

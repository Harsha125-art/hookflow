
import dns from "node:dns/promises";
import ipaddr from "ipaddr.js";

const isPublicIp = (address) => {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
};

export const validateWebhookUrl = async (url) => {
  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("Invalid webhook URL");
  }

  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    throw new Error("Webhook URL must use HTTPS without credentials");
  }

  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, "");

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw new Error("Local hostnames are not allowed");
  }

  // Handle direct IP addresses.
  if (ipaddr.isValid(hostname)) {
    if (!isPublicIp(hostname)) {
      throw new Error("Private or restricted IP address");
    }

    const parsed = ipaddr.process(hostname);

    return [{
      address: parsed.toString(),
      family: parsed.kind() === "ipv4" ? 4 : 6,
    }];
  }

  // Resolve DNS and validate every returned address.
  let addresses;

  try {
    addresses = await dns.lookup(hostname, {
      all: true,
      verbatim: true,
    });
  } catch {
    throw new Error("Unable to resolve webhook hostname");
  }

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicIp(address))
  ) {
    throw new Error(
      "Hostname resolves to a private or restricted IP address"
    );
  }

  return addresses;
};

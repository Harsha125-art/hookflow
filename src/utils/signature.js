
import crypto from "node:crypto";

export const generateSignature = (payload, secret) => {
  const payloadString = JSON.stringify(payload);

  return crypto
    .createHmac("sha256", secret)
    .update(payloadString)
    .digest("hex");
};

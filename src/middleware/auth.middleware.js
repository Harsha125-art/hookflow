
import crypto from "node:crypto";
import prisma from "../config/prisma.js";

export const authenticateTenant = async (req, res, next) => {
  try {
    // 1. Read API key from request header
    const apiKey = req.headers["x-api-key"];

    if (!apiKey) {
      return res.status(401).json({
        error: "API key is required",
      });
    }

    // 2. Hash the received API key
    const apiKeyHash = crypto
      .createHash("sha256")
      .update(apiKey)
      .digest("hex");

    // 3. Find tenant using the hashed API key
    const tenant = await prisma.tenant.findUnique({
      where: {
        apiKeyHash,
      },
      select: {
        id: true,
        name: true,
      },
    });

    // 4. Reject invalid API keys
    if (!tenant) {
      return res.status(401).json({
        error: "Invalid API key",
      });
    }

    // 5. Attach tenant information to request
    req.tenant = tenant;

    // 6. Continue to the next middleware/controller
    next();

  } catch (error) {
    console.error("Authentication error:", error);

    return res.status(500).json({
      error: "Authentication failed",
    });
  }
};

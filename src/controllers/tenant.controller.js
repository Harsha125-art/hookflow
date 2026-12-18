
import crypto from "node:crypto";
import { z } from "zod";
import prisma from "../config/prisma.js";

const tenantSchema = z.object({
  name: z.string().trim().min(2).max(100),
});

export const createTenant = async (req, res) => {
  try {
    // 1. Validate incoming request
    const validation = tenantSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: "Invalid tenant details",
        details: validation.error.issues,
      });
    }

    // 2. Generate a secure API key
    const apiKey = `hf_${crypto.randomBytes(32).toString("hex")}`;

    // 3. Hash the API key before storing it
    const apiKeyHash = crypto
      .createHash("sha256")
      .update(apiKey)
      .digest("hex");

    // 4. Create tenant in PostgreSQL
    const tenant = await prisma.tenant.create({
      data: {
        name: validation.data.name,
        apiKeyHash,
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
      },
    });

    // 5. Return the raw API key only once
    return res.status(201).json({
      message: "Tenant registered successfully",
      tenant,
      apiKey,
    });

  } catch (error) {
    console.error("Tenant registration failed:", error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
};


export const getMyTenant = async (req, res) => {
  return res.status(200).json({
    message: "Authenticated successfully",
    tenant: req.tenant,
  });
};

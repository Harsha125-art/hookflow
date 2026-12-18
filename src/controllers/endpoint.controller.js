
import crypto from "node:crypto";
import { z } from "zod";
import prisma from "../config/prisma.js";
import { encrypt } from "../utils/encryption.js";


const endpointSchema = z.object({
  url: z.string().url().refine((value) => {
    const parsedUrl = new URL(value);

    const isSecure =
      parsedUrl.protocol === "https:";

    

    return (
      (isSecure) &&
      !parsedUrl.username &&
      !parsedUrl.password
    );
  }, "Endpoint must use HTTPS, except for explicitly enabled local testing")
});


export const createEndpoint = async (req, res) => {
  try {
    // 1. Validate the endpoint URL
    const validation = endpointSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: "Invalid endpoint URL",
        details: validation.error.issues,
      });
    }

    // 2. Generate a unique signing secret
    const secret = `whsec_${crypto.randomBytes(32).toString("hex")}`;

    // 3. Encrypt the secret before storing it
    const encryptedSecret = encrypt(secret);

    // 4. Create endpoint for the authenticated tenant
    const endpoint = await prisma.endpoint.create({
      data: {
        tenantId: req.tenant.id,
        url: validation.data.url,
        secret: encryptedSecret,
      },
      select: {
        id: true,
        url: true,
        isActive: true,
        createdAt: true,
      },
    });

    // 5. Return the raw signing secret only once
    return res.status(201).json({
      message: "Endpoint registered successfully",
      endpoint,
      signingSecret: secret,
    });

  } catch (error) {
    // Duplicate endpoint for the same tenant
    if (error.code === "P2002") {
      return res.status(409).json({
        error: "This endpoint is already registered",
      });
    }

    console.error("Endpoint registration failed:", error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
};
export const updateEndpointStatus = async (req, res) => {
  try {
    const { endpointId } = req.params;
    const { isActive } = req.body;
    const tenantId = req.tenant.id;

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        error: "isActive must be a boolean",
      });
    }

    const result = await prisma.endpoint.updateMany({
      where: {
        id: endpointId,
        tenantId,
      },
      data: {
        isActive,
      },
    });

    if (result.count === 0) {
      return res.status(404).json({
        error: "Endpoint not found",
      });
    }

    return res.status(200).json({
      message: isActive
        ? "Endpoint activated successfully"
        : "Endpoint deactivated successfully",
      endpointId,
      isActive,
    });
  } catch (error) {
    console.error("Updating endpoint status failed:", error);

    return res.status(500).json({
      error: "Failed to update endpoint status",
    });
  }
};
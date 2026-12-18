
import { z } from "zod";
import prisma from "../config/prisma.js";


const eventSchema = z.object({
  eventType: z.string().trim().min(1).max(100),
  payload: z.record(z.string(), z.unknown()),
});

export const createEvent = async (req, res) => {
  try {
    // 1. Validate the incoming event
    const validation = eventSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: "Invalid event data",
        details: validation.error.issues,
      });
    }

    const { eventType, payload } = validation.data;

    // 2. Read optional idempotency key
    const idempotencyKey = req.headers["idempotency-key"];

    if (
      idempotencyKey !== undefined &&
      (typeof idempotencyKey !== "string" ||
        idempotencyKey.length < 1 ||
        idempotencyKey.length > 255)
    ) {
      return res.status(400).json({
        error: "Invalid idempotency key",
      });
    }

    if (idempotencyKey) {
  const existingEvent = await prisma.event.findUnique({
    where: {
      tenantId_idempotencyKey: {
        tenantId: req.tenant.id,
        idempotencyKey,
      },
    },
    include: {
      deliveries: {
        select: {
          id: true,
        },
      },
    },
  });

  if (existingEvent) {
    const sameRequest =
  existingEvent.eventType === eventType &&
  isSamePayload(existingEvent.payload, payload);

    if (!sameRequest) {
      return res.status(409).json({
        error: "Idempotency key was already used with different event data",
      });
    }

    return res.status(200).json({
      message: "Event already accepted",
      eventId: existingEvent.id,
      eventType: existingEvent.eventType,
      deliveryCount: existingEvent.deliveries.length,
      status: "DUPLICATE",
    });
  }
}

    // 3. Perform all database operations atomically
    const result = await prisma.$transaction(async (tx) => {

      // Save the event
      const event = await tx.event.create({
        data: {
          tenantId: req.tenant.id,
          eventType,
          payload,
          idempotencyKey: idempotencyKey ?? null,
        },
      });

      // Find active endpoints belonging to this tenant
      const endpoints = await tx.endpoint.findMany({
        where: {
          tenantId: req.tenant.id,
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      // Create one delivery and outbox record per endpoint
      const deliveries = [];

      for (const endpoint of endpoints) {
        const delivery = await tx.delivery.create({
          data: {
            eventId: event.id,
            endpointId: endpoint.id,
            status: "PENDING",
            outboxEvents: {
              create: {},
            },
          },
        });

        deliveries.push(delivery);
      }

      

      return {
        event,
        deliveries,
      };
    });

    // 4. Return the result
    return res.status(202).json({
      message: "Event accepted for processing",
      eventId: result.event.id,
      eventType: result.event.eventType,
      deliveryCount: result.deliveries.length,
      status: "PENDING",
    });

    

   } catch (error) {
    if (error.code === "P2002" && idempotencyKey) {
      try {
        const existingEvent = await prisma.event.findUnique({
          where: {
            tenantId_idempotencyKey: {
              tenantId: req.tenant.id,
              idempotencyKey,
            },
          },
          include: {
            deliveries: {
              select: {
                id: true,
              },
            },
          },
        });

        if (existingEvent) {
          const sameRequest =
            existingEvent.eventType === eventType &&
            JSON.stringify(existingEvent.payload) === JSON.stringify(payload);

          if (!sameRequest) {
            return res.status(409).json({
              error: "Idempotency key was already used with different event data",
            });
          }

          return res.status(200).json({
            message: "Event already accepted",
            eventId: existingEvent.id,
            eventType: existingEvent.eventType,
            deliveryCount: existingEvent.deliveries.length,
            status: "DUPLICATE",
          });
        }
      } catch (lookupError) {
        console.error("Idempotency lookup failed:", lookupError);
      }
    }

    console.error("Event ingestion failed:", error);

    return res.status(500).json({
      error: "Failed to ingest event",
    });
  }
}

const canonicalize = (value) => {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value !== null && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = canonicalize(value[key]);
        return result;
      }, {});
  }

  return value;
};

const isSamePayload = (first, second) => {
  return (
    JSON.stringify(canonicalize(first)) ===
    JSON.stringify(canonicalize(second))
  );
};
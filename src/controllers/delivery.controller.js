
import prisma from "../config/prisma.js";

export const replayDelivery = async (req, res) => {
  try {
    const { deliveryId } = req.params;
    const tenantId = req.tenant.id;

    // Find the delivery and verify tenant ownership.
    const delivery = await prisma.delivery.findFirst({
      where: {
        id: deliveryId,
        endpoint: {
          tenantId,
        },
      },
      include: {
        endpoint: true,
      },
    });

    if (!delivery) {
      return res.status(404).json({
        error: "Delivery not found",
      });
    }

    if (delivery.status !== "DEAD") {
      return res.status(409).json({
        error: "Only DEAD deliveries can be replayed",
        currentStatus: delivery.status,
      });
    }

    if (!delivery.endpoint.isActive) {
      return res.status(409).json({
        error: "Cannot replay delivery to an inactive endpoint",
      });
    }

    // Reset the retry cycle and create a new outbox job atomically.
    await prisma.$transaction(async (tx) => {
      const updated = await tx.delivery.updateMany({
        where: {
          id: deliveryId,
          status: "DEAD",
        },
        data: {
          status: "PENDING",
          retryCount: 0,
          nextRetryAt: null,
        },
      });

      if (updated.count === 0) {
        throw new Error("Delivery is no longer eligible for replay");
      }

      await tx.outboxEvent.create({
        data: {
          deliveryId,
          availableAt: new Date(),
        },
      });
    });

    return res.status(202).json({
      message: "Delivery replay scheduled successfully",
      deliveryId,
      status: "PENDING",
      previousAttempts: delivery.attempts,
    });

  } catch (error) {
    console.error("Delivery replay failed:", error);

    if (error.message === "Delivery is no longer eligible for replay") {
      return res.status(409).json({
        error: error.message,
      });
    }

    return res.status(500).json({
      error: "Failed to replay delivery",
    });
  }
};
export const getDeliveryStatus = async (req, res) => {
  try {
    const { deliveryId } = req.params;
    const tenantId = req.tenant.id;

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
    );

    const skip = (page - 1) * limit;

    const delivery = await prisma.delivery.findFirst({
      where: {
        id: deliveryId,
        endpoint: {
          tenantId,
        },
      },
      include: {
        event: {
          select: {
            id: true,
            eventType: true,
            createdAt: true,
          },
        },
        endpoint: {
          select: {
            id: true,
            url: true,
          },
        },

      },
    });

    if (!delivery) {
      return res.status(404).json({
        error: "Delivery not found",
      });
    }
    const [attempts, totalAttempts] = await prisma.$transaction([
      prisma.deliveryAttempt.findMany({
        where: {
          deliveryId,
        },
        orderBy: {
          attemptNumber: "desc",
        },
        skip,
        take: limit,
      }),

      prisma.deliveryAttempt.count({
        where: {
          deliveryId,
        },
      }),
    ]);

    return res.status(200).json({
      delivery: {
        id: delivery.id,
        status: delivery.status,
        attempts: delivery.attempts,
        retryCount: delivery.retryCount,
        nextRetryAt: delivery.nextRetryAt,
        lastStatusCode: delivery.lastStatusCode,
        lastError: delivery.lastError,
        createdAt: delivery.createdAt,
        updatedAt: delivery.updatedAt,
      },
      event: delivery.event,
      endpoint: delivery.endpoint,
      attempts,
      pagination: {
        page,
        limit,
        totalAttempts,
        totalPages: Math.ceil(totalAttempts / limit),
      },
    });
  } catch (error) {
    console.error("Fetching delivery status failed:", error);

    return res.status(500).json({
      error: "Failed to fetch delivery status",
    });
  }
};
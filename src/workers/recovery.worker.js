import prisma from "../config/prisma.js";

let isRecovering = false;

export const recoverStuckDeliveries = async () => {
  if (isRecovering) return;

  isRecovering = true;

  try {
    const leaseExpiredAt = new Date(Date.now() - 60 * 1000);

    const stuckDeliveries = await prisma.delivery.findMany({
      where: {
        status: "PROCESSING",
        processingStartedAt: {
          lt: leaseExpiredAt,
        },
      },
      select: {
        id: true,
      },
      take: 50,
    });

    for (const delivery of stuckDeliveries) {
      await prisma.$transaction(async (tx) => {
        const recovered = await tx.delivery.updateMany({
          where: {
            id: delivery.id,
            status: "PROCESSING",
            processingStartedAt: {
              lt: leaseExpiredAt,
            },
          },
          data: {
            status: "PENDING",
            processingStartedAt: null,
            leaseToken: null,
          },
        });

        if (recovered.count === 0) return false;

        await tx.outboxEvent.create({
          data: {
            deliveryId: delivery.id,
            availableAt: new Date(),
          },
        });
        return true;
      });

      console.log(`Recovered stuck delivery: ${delivery.id}`);
    }
  } catch (error) {
    console.error("Delivery recovery failed:", error);
  } finally {
    isRecovering = false;
  }
};
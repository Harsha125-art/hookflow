import prisma from "../config/prisma.js";

export const renewDeliveryLease = async (deliveryId,leaseToken) => {
  const result = await prisma.delivery.updateMany({
    where: {
      id: deliveryId,
      leaseToken,
      status: "PROCESSING",
    },
    data: {
      processingStartedAt: new Date(),
    },
  });

  return result.count === 1;
};
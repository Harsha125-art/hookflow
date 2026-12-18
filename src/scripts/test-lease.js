import prisma from "../config/prisma.js";

const runTest = async () => {
  const delivery = await prisma.delivery.findFirst({
    where: {
      status: "DEAD",
    },
    select: {
      id: true,
    },
  });

  if (!delivery) {
    throw new Error("No DEAD delivery found for testing");
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Simulate Worker A claiming an expired delivery.
      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: "PROCESSING",
          processingStartedAt: new Date(Date.now() - 120000),
          leaseToken: "token-A",
        },
      });

      // Simulate Worker B reclaiming the expired delivery.
      const workerB = await tx.delivery.updateMany({
        where: {
          id: delivery.id,
          status: "PROCESSING",
          processingStartedAt: {
            lt: new Date(Date.now() - 60000),
          },
        },
        data: {
          processingStartedAt: new Date(),
          leaseToken: "token-B",
        },
      });

      console.log("Worker B claim count:", workerB.count);

      // Worker A tries to renew using its old token.
      const heartbeatA = await tx.delivery.updateMany({
        where: {
          id: delivery.id,
          status: "PROCESSING",
          leaseToken: "token-A",
        },
        data: {
          processingStartedAt: new Date(),
        },
      });

      console.log("Worker A heartbeat count:", heartbeatA.count);

      // Worker A tries to complete using its old token.
      const completionA = await tx.delivery.updateMany({
        where: {
          id: delivery.id,
          status: "PROCESSING",
          leaseToken: "token-A",
        },
        data: {
          status: "SUCCEEDED",
          leaseToken: null,
        },
      });

      console.log("Worker A completion count:", completionA.count);

      // Roll back all test modifications.
      throw new Error("ROLLBACK_LEASE_TEST");
    });
  } catch (error) {
    if (error.message !== "ROLLBACK_LEASE_TEST") {
      throw error;
    }

    console.log("Test transaction rolled back successfully.");
  }
};

runTest()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
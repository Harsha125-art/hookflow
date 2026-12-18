
import prisma from "../config/prisma.js";
import { getRabbitChannel } from "../config/rabbitmq.js";
import {
  getDeliveryDetails,
  sendWebhook,
} from "../services/delivery.service.js";

import {
  calculateRetryDelay,
  shouldRetry,
  hasAttemptsRemaining,
} from "../utils/retry.js";
import { PermanentDeliveryError } from "../utils/error.js";
import { renewDeliveryLease } from "./lease.worker.js";
import crypto from "node:crypto";
import {
  deliveryCounter,
  deliveryAttemptCounter,
  deliveryDuration,
} from "../config/metrics.js";

let consumerTag;
let activeJobs = 0;
let isWorkerShuttingDown = false;
let resolveIdle;

export const startDeliveryWorker = async () => {
  const channel = getRabbitChannel();

  await channel.prefetch(1);

  console.log("Delivery worker is waiting for jobs...");

  let consumer=await channel.consume("deliveries", async (message) => {
    if (!message) return;
    if (isWorkerShuttingDown) {
  channel.nack(message, false, true);
  return;
}

activeJobs++;

    let delivery;

    try {
      const job = JSON.parse(message.content.toString());

      console.log("Received delivery job:", job);

      delivery = await getDeliveryDetails(job.deliveryId);

      // Prevent duplicate jobs from sending an already completed delivery.
      if (
        delivery.status === "SUCCEEDED" ||
        delivery.status === "DEAD"

      ) {
        channel.ack(message);
        return;
      }

      const leaseToken = crypto.randomUUID();

      const leaseExpiredAt = new Date(Date.now() - 60 * 1000);

      const claim = await prisma.delivery.updateMany({
        where: {
          id: delivery.id,
          OR: [
            {
              status: "PENDING",
            },
            {
              status: "PROCESSING",
              processingStartedAt: {
                lt: leaseExpiredAt,
              },
            },
          ],
        },
        data: {
          status: "PROCESSING",
          processingStartedAt: new Date(),
          leaseToken,
          nextRetryAt: null,
        },
      });

      if (claim.count === 0) {
        channel.ack(message);
        return;
      }

      const heartbeat = setInterval(async () => {
        try {
          const renewed = await renewDeliveryLease(delivery.id, leaseToken);

          if (!renewed) {
            console.error(
              `Lost processing lease for delivery: ${delivery.id}`
            );
          }
        } catch (error) {
          console.error("Lease renewal failed:", error);
        }
      }, 20000);

      const startedAt = Date.now();

      let result;
      let deliveryError = null;

      try {
        result = await sendWebhook(delivery);
      } catch (error) {
        deliveryError = error;
      } finally {
        clearInterval(heartbeat);
      }
      const durationMs = Date.now() - startedAt;
      const attemptNumber = delivery.attempts + 1;

      const success = result?.success === true;
      const statusCode = result?.statusCode ?? null;

      const retryable = !success && (
        deliveryError
          ? shouldRetry(null)
          : shouldRetry(statusCode)
      );

      const currentRetryCount = delivery.retryCount + 1;

      const retryAllowed =
        retryable && hasAttemptsRemaining(currentRetryCount);

      const retryAfter =
        statusCode === 429 ? result?.retryAfter : null;

      const retryDelay = calculateRetryDelay(
        currentRetryCount,
        retryAfter
      );

      const retryAt = retryAllowed
        ? new Date(Date.now() + retryDelay)
        : null;

      const finalStatus = success
        ? "SUCCEEDED"
        : retryAllowed
          ? "PENDING"
          : "DEAD";

      await prisma.$transaction(async (tx) => {
        // First, verify that this worker still owns the delivery.
        const ownership = await tx.delivery.updateMany({
          where: {
            id: delivery.id,
            status: "PROCESSING",
            leaseToken,
          },
          data: {
            status: finalStatus,
            attempts: { increment: 1 },
            retryCount: success ? delivery.retryCount : { increment: 1 },
            nextRetryAt: retryAt,
            processingStartedAt: null,
            leaseToken: null,
            lastStatusCode: statusCode,
            lastError: success
              ? null
              : deliveryError?.message ?? `HTTP ${statusCode}`,
          },
        });

        // Another worker may have reclaimed this delivery.
        if (ownership.count === 0) {
          throw new Error("LEASE_LOST");
        }

        // Only the current owner can record this attempt.
        await tx.deliveryAttempt.create({
          data: {
            deliveryId: delivery.id,
            attemptNumber,
            status: success ? "SUCCEEDED" : "FAILED",
            statusCode,
            responseBody: result?.responseBody ?? null,
            error: deliveryError?.message ?? null,
            durationMs,
          },
        });

        if (retryAllowed) {
          await tx.outboxEvent.create({
            data: {
              deliveryId: delivery.id,
              availableAt: retryAt,
            },
          });
        }
      });

            // Record metrics only after successful database commit.
      const attemptStatus = success ? "SUCCEEDED" : "FAILED";

      deliveryAttemptCounter.inc({
        status: attemptStatus,
      });

      deliveryDuration.observe(
        { status: attemptStatus },
        durationMs / 1000
      );

      // Count only terminal delivery outcomes.
      if (finalStatus === "SUCCEEDED" || finalStatus === "DEAD") {
        deliveryCounter.inc({
          status: finalStatus,
        });
      }

      if (success) {
        console.log(`Delivery ${delivery.id}: SUCCEEDED`);
      } else if (retryAllowed) {
        console.log(
          `Delivery ${delivery.id}: RETRY scheduled at ${retryAt.toISOString()}`
        );
      } else {
        console.log(`Delivery ${delivery.id}: DEAD`);
      }

      channel.ack(message);

    } catch (error) {
      console.error("Delivery processing failed:", error);
      if (error.message === "LEASE_LOST") {
        console.log(
          `Worker lost ownership of delivery: ${delivery?.id}`
        );

        channel.ack(message);
        return;
      }

      if (error instanceof PermanentDeliveryError) {
        console.error("Sending message to DLQ:", error.message);

        // Reject without requeueing.
        // RabbitMQ routes this message to deliveries.dlq.
        channel.nack(message, false, false);
      } else {
        console.error("Temporary error. Requeueing message.");

        // Requeue for another processing attempt.
        channel.nack(message, false, true);
      }
    }
    finally {
  activeJobs--;

  if (activeJobs === 0 && resolveIdle) {
    resolveIdle();
    resolveIdle = null;
  }
}
  });
  consumerTag = consumer.consumerTag;
};
export const stopDeliveryWorker = async (timeoutMs = 15000) => {
  isWorkerShuttingDown = true;

  if (consumerTag) {
    const channel = getRabbitChannel();

    await channel.cancel(consumerTag);
    consumerTag = null;
  }

  if (activeJobs === 0) {
    console.log("Delivery worker stopped gracefully");
    return true;
  }

  console.log(`Waiting for ${activeJobs} active deliveries...`);

  const completed = new Promise((resolve) => {
    resolveIdle = () => resolve(true);
  });

  const timeout = new Promise((resolve) => {
    setTimeout(() => resolve(false), timeoutMs);
  });

  const finished = await Promise.race([completed, timeout]);

  if (!finished) {
    console.warn(
      `Shutdown timeout reached. ${activeJobs} deliveries still active.`
    );
    return false;
  }

  console.log("All active deliveries completed");
  return true;
};
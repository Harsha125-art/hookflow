
import prisma from "../config/prisma.js";
import { getRabbitConfirmChannel } from "../config/rabbitmq.js";

let isDispatching = false;

export const dispatchOutboxEvents = async () => {
  // Prevent overlapping polling cycles in this process.
  if (isDispatching) return;

  isDispatching = true;

  try {
    const channel = getRabbitConfirmChannel();

    // Find up to 50 unpublished outbox records.
    const outboxEvents = await prisma.outboxEvent.findMany({
  where: {
    publishedAt: null,
    availableAt: {
      lte: new Date(),
    },
  },
  orderBy: { availableAt: "asc" },
  take: 50,
});

    for (const outboxEvent of outboxEvents) {
      try {
        const message = {
          deliveryId: outboxEvent.deliveryId,
        };

        channel.publish(
          "hookflow.deliveries",
          "delivery.created",
          Buffer.from(JSON.stringify(message)),
          {
            persistent: true,
            contentType: "application/json",
          }
        );

        // Wait until RabbitMQ confirms the publication.
        await channel.waitForConfirms();

        // Only mark as published after confirmation.
        await prisma.outboxEvent.update({
          where: {
            id: outboxEvent.id,
          },
          data: {
            publishedAt: new Date(),
            attempts: {
              increment: 1,
            },
          },
        });

        console.log(
          `Outbox event published: ${outboxEvent.id}`
        );
      } catch (error) {
        console.error(
          `Failed to publish outbox event ${outboxEvent.id}:`,
          error.message
        );

        // Leave publishedAt null so a future poll can retry.
        await prisma.outboxEvent.update({
          where: {
            id: outboxEvent.id,
          },
          data: {
            attempts: {
              increment: 1,
            },
          },
        }).catch((updateError) => {
          console.error("Failed to update outbox attempts:", updateError);
        });
      }
    }
  } catch (error) {
    console.error("Outbox dispatcher failed:", error);
  } finally {
    isDispatching = false;
  }
};


import { getRabbitChannel } from "../config/rabbitmq.js";

export const publishDeliveryJob = (deliveryId) => {
  const channel = getRabbitChannel();

  const message = {
    deliveryId,
    createdAt: new Date().toISOString(),
  };

  const published = channel.publish(
    "hookflow.deliveries",
    "delivery.created",
    Buffer.from(JSON.stringify(message)),
    {
      persistent: true,
      contentType: "application/json",
    }
  );

  console.log("Delivery job published:", message);

  return published;
};

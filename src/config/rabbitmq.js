
import amqp from "amqplib";

let connection;
let channel;
let confirmChannel;


export const connectRabbitMQ = async () => {
  connection = await amqp.connect(process.env.RABBITMQ_URL);

  channel = await connection.createChannel();
  confirmChannel = await connection.createConfirmChannel();

  // Main delivery exchange
  await channel.assertExchange(
    "hookflow.deliveries",
    "direct",
    { durable: true }
  );

  // Dead-letter exchange
  await channel.assertExchange(
    "hookflow.dlx",
    "direct",
    { durable: true }
  );

  // Dead-letter queue
  await channel.assertQueue(
    "deliveries.dlq",
    { durable: true }
  );

  await channel.bindQueue(
    "deliveries.dlq",
    "hookflow.dlx",
    "delivery.failed"
  );

  // Main queue routes rejected messages to the DLQ.
  await channel.assertQueue("deliveries", {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": "hookflow.dlx",
      "x-dead-letter-routing-key": "delivery.failed",
    },
  });

  await channel.bindQueue(
    "deliveries",
    "hookflow.deliveries",
    "delivery.created"
  );

  console.log("RabbitMQ exchanges and queues initialized");

  return channel;
};


export const getRabbitChannel = () => {
  if (!channel) {
    throw new Error("RabbitMQ channel is not initialized");
  }

  return channel;
};

export const getRabbitConfirmChannel = () => {
  if (!confirmChannel) {
    throw new Error("RabbitMQ confirm channel is not initialized");
  }

  return confirmChannel;
};

export const closeRabbitMQ = async () => {
  try {
    if (channel) {
      await channel.close();
      channel = null;
    }

    if (confirmChannel) {
      await confirmChannel.close();
      confirmChannel = null;
    }

    if (connection) {
      await connection.close();
      connection = null;
    }

    console.log("RabbitMQ connections closed");
  } catch (error) {
    console.error("RabbitMQ shutdown error:", error);
    throw error;
  }
};

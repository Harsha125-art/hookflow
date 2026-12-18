
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import prisma from "./config/prisma.js";
import tenantRoutes from "./routes/tenant.routes.js";
import endpointRoutes from "./routes/endpoint.routes.js";
import eventRoutes from "./routes/event.routes.js";
import { connectRabbitMQ } from "./config/rabbitmq.js";
import { publishDeliveryJob } from "./utils/publishMessage.js";
import { startDeliveryWorker } from "./workers/delivery.worker.js";
import redis from "./config/redis.js";
import { dispatchOutboxEvents } from "./workers/outbox.worker.js";
import deliveryRoutes from "./routes/delivery.routes.js";
import { recoverStuckDeliveries } from "./workers/recovery.worker.js";
import { closeRabbitMQ } from "./config/rabbitmq.js";
import {
  stopDeliveryWorker,
} from "./workers/delivery.worker.js";
import { metricsMiddleware } from "./middleware/metric.middleware.js";
import { register } from "./config/metrics.js";

const app = express();
let server;
let outboxInterval;
let recoveryInterval;
let isShuttingDown = false;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

app.use("/api/v1/tenants", tenantRoutes);
app.use("/api/v1/endpoints", endpointRoutes);
app.use("/api/v1/events", eventRoutes);
app.use("/api/v1/deliveries", deliveryRoutes);
app.get("/metrics", async (req, res) => {
  res.set("Content-Type", register.contentType);
  res.end(await register.metrics());
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    service: "HookFlow API",
  });
});

app.get("/health/db", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "OK",
      database: "Connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      status: "ERROR",
      database: "Disconnected",
    });
  }
});



const PORT = process.env.PORT || 3000;

const startServer = async () => {
  try {
    const redisStatus = await redis.ping();

    if (redisStatus !== "PONG") {
      throw new Error("Redis connection failed");
    }

    console.log("Redis connected successfully");

    if (process.env.RUN_WORKERS !== "false") {
  await connectRabbitMQ();

  await startDeliveryWorker();

  outboxInterval = setInterval(() => {
    dispatchOutboxEvents();
  }, 1000);

  console.log("Outbox dispatcher started");

  recoveryInterval = setInterval(() => {
    recoverStuckDeliveries();
  }, 15000);

  console.log("Delivery recovery worker started");
}

    server = app.listen(PORT, () => {
      console.log(`HookFlow API running on port ${PORT}`);
    });

  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};



startServer();

const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`\n${signal} received. Starting graceful shutdown...`);

  try {
    // 1. Stop scheduled background tasks
    clearInterval(outboxInterval);
    clearInterval(recoveryInterval);

    console.log("Background schedulers stopped");

    // 2. Stop accepting new HTTP requests
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }

    console.log("HTTP server closed");

    // 3. Stop receiving new RabbitMQ jobs
  if (process.env.RUN_WORKERS !== "false") {
  const workerStopped = await stopDeliveryWorker(15000);

  if (!workerStopped) {
    console.warn("Forcing shutdown of remaining worker operations");
  }

  await closeRabbitMQ();
}

    // 5. Close Redis
    await redis.quit();

    console.log("Redis connection closed");

    // 6. Close PostgreSQL
    await prisma.$disconnect();

    console.log("Prisma connection closed");
    console.log("Graceful shutdown completed");

    process.exit(0);
  } catch (error) {
    console.error("Graceful shutdown failed:", error);
    process.exit(1);
  }
};

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
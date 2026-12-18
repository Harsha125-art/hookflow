import client from "prom-client";

// Collect default Node.js metrics
const register = new client.Registry();

client.collectDefaultMetrics({
  register,
});

// API request counter
export const httpRequestCounter = new client.Counter({
  name: "hookflow_http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"],
  registers: [register],
});

// API request duration
export const httpRequestDuration = new client.Histogram({
  name: "hookflow_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

// Webhook delivery counter
export const deliveryCounter = new client.Counter({
  name: "hookflow_deliveries_total",
  help: "Total webhook deliveries",
  labelNames: ["status"],
  registers: [register],
});

// Delivery attempt counter
export const deliveryAttemptCounter = new client.Counter({
  name: "hookflow_delivery_attempts_total",
  help: "Total webhook delivery attempts",
  labelNames: ["status"],
  registers: [register],
});

// Delivery processing duration
export const deliveryDuration = new client.Histogram({
  name: "hookflow_delivery_duration_seconds",
  help: "Webhook delivery processing duration",
  labelNames: ["status"],
  buckets: [0.1, 0.5, 1, 2, 5, 10, 15],
  registers: [register],
});
export { register };
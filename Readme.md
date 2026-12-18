# HookFlow 🚀

### A Multi-Tenant Webhook Delivery Platform Built for Reliability and Scalability

HookFlow is a backend infrastructure platform that enables applications to register webhook endpoints, publish events, and reliably deliver those events to external services.

Built with Node.js, Express, PostgreSQL, Redis, and RabbitMQ, HookFlow uses asynchronous event processing, fault recovery, secure webhook delivery, and distributed system design principles to handle webhook delivery reliably.

The project focuses on solving practical backend engineering challenges such as message persistence, retry mechanisms, duplicate event handling, rate limiting, tenant isolation, and observability.

---

## ✨ Key Features

- **Multi-Tenant Architecture:** Tenant isolation with API-key-based authentication.
- **Asynchronous Event Processing:** Decouples event ingestion from webhook delivery using RabbitMQ.
- **Transactional Outbox Pattern:** Reliably coordinates database transactions and message publishing.
- **Reliable Delivery:** Automatic retries with exponential backoff and jitter.
- **Dead Letter Queue:** Isolates deliveries that exhaust their retry attempts.
- **Idempotency:** Prevents duplicate event creation for repeated requests with the same idempotency key.
- **Webhook Security:** HMAC-SHA256 signatures, encrypted endpoint secrets, HTTPS-only validation, and SSRF protection.
- **DNS-Pinned Delivery:** Validates resolved IP addresses and pins outbound connections to mitigate DNS rebinding.
- **Distributed Rate Limiting:** Redis-backed token bucket algorithm implemented using atomic Lua scripts.
- **Delivery Tracking:** Maintains delivery states and individual attempt history.
- **Lease-Based Recovery:** Detects abandoned processing jobs and recovers eligible deliveries.
- **Horizontal API Scaling:** Multiple API instances behind an NGINX load balancer.
- **Observability:** Prometheus metrics and Grafana dashboards.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A[Client Application] --> B[NGINX Load Balancer]

    B --> C[API Instance 1]
    B --> D[API Instance 2]

    C --> E[Authentication and Rate Limiting]
    D --> E

    E --> F[Event Ingestion]

    F --> G[(PostgreSQL)]
    G --> H[Transactional Outbox]

    H --> I[Outbox Dispatcher]
    I --> J[RabbitMQ]

    J --> K[Delivery Worker]
    K --> L[Webhook Security and HTTPS Delivery]

    L --> M[External Webhook Endpoint]

    K --> N[Retry and Backoff]
    N --> J

    K --> O[Dead Letter Queue]

    P[(Redis)] --> E

    Q[Recovery Worker] --> G

    R[Prometheus] --> C
    R --> D
    R --> S[Grafana Dashboard]
```

### Architecture Overview

1. **API Layer:** NGINX distributes incoming requests across multiple Express API instances.
2. **Authentication and Rate Limiting:** Tenant API keys authenticate requests, while Redis enforces per-tenant request limits.
3. **Event Persistence:** Events, delivery records, and outbox entries are stored transactionally in PostgreSQL.
4. **Message Publishing:** The outbox dispatcher publishes pending delivery jobs to RabbitMQ.
5. **Delivery Processing:** Background workers consume jobs and send signed HTTPS webhook requests to registered endpoints.
6. **Failure Handling:** Failed deliveries are retried using exponential backoff and jitter. Deliveries that exhaust their retry attempts are moved to a dead-letter state.
7. **Recovery:** Lease-based recovery detects abandoned processing jobs and makes eligible deliveries available again.
8. **Monitoring:** Prometheus collects application metrics, which are visualized through Grafana dashboards.

---

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Backend | Node.js, Express.js |
| Database | PostgreSQL, Prisma ORM |
| Message Broker | RabbitMQ |
| Caching and Rate Limiting | Redis, Lua |
| Security | API Keys, AES-256-GCM, HMAC-SHA256, SSRF Protection |
| Load Balancing | NGINX |
| Monitoring | Prometheus, Grafana |
| Testing | Postman, Grafana k6 |
| Infrastructure | Docker, Docker Compose |

---

## ⚙️ Core Engineering Concepts

### 1. Transactional Outbox Pattern

A common distributed systems problem occurs when a database transaction succeeds but publishing the corresponding message to a message broker fails.

HookFlow addresses this using the Transactional Outbox Pattern.

- Event data and outbox records are persisted within the same PostgreSQL transaction.
- A background dispatcher polls unpublished outbox records.
- Pending records are published to RabbitMQ.
- Successfully published records are marked as published.

This avoids the database/message-broker dual-write problem and supports reliable message publishing.

### 2. Reliable Webhook Delivery

Webhook deliveries are processed asynchronously using RabbitMQ workers.

The delivery mechanism includes:

- Exponential backoff with jitter.
- Configurable retry limits.
- Retry handling for transient HTTP failures such as 408, 429, and 5xx responses.
- Delivery attempt tracking.
- Dead-letter handling after exhausted retries.

HookFlow follows **at-least-once delivery semantics**. Duplicate deliveries are possible in certain failure scenarios, so receiving applications should use event IDs for deduplication.

### 3. Lease-Based Processing and Recovery

Workers claim deliveries using processing leases.

- A worker acquires a lease before processing a delivery.
- Lease heartbeats extend ownership while processing continues.
- Expired leases identify potentially abandoned jobs.
- A recovery worker makes eligible abandoned deliveries available for processing again.

This helps recover from worker crashes and interrupted processing.

### 4. Webhook Security

Security mechanisms implemented in HookFlow include:

- Tenant API keys stored as cryptographic hashes.
- Endpoint signing secrets encrypted using AES-256-GCM.
- Webhook payload signatures generated using HMAC-SHA256.
- HTTPS-only endpoint validation.
- Rejection of URLs containing embedded credentials.
- DNS resolution and validation of resolved IP addresses.
- Blocking of private and restricted IP addresses.
- DNS-pinned outbound connections to mitigate DNS rebinding.
- Automatic redirect following disabled for outbound webhook requests.

### 5. Distributed Rate Limiting

HookFlow implements a Redis-backed token bucket rate limiter using Lua scripts.

- Each tenant has an independent rate-limit bucket.
- Redis TIME is used for time calculations.
- Lua scripts perform bucket updates atomically.
- Rate limits are enforced consistently across multiple API instances.
- Requests exceeding the available token capacity receive HTTP 429 responses.

---

## 📊 Observability

HookFlow integrates Prometheus and Grafana for application monitoring.

### Prometheus Metrics

The application exposes metrics covering:

- HTTP request rates.
- HTTP request latency.
- Successful and failed delivery attempts.
- Delivery outcomes.
- Delivery processing duration.

### Grafana Dashboards

Dashboards visualize:

- API request throughput.
- Average API latency.
- Successful deliveries.
- Failed delivery attempts.
- Delivery attempt success rate.

---

## 🧪 Testing and Performance

HookFlow was tested using Postman and Grafana k6 against a locally Dockerized deployment.

### Event Ingestion Load Test

**Test configuration:** 25 virtual users over 2 minutes.

| Metric | Result |
|---|---:|
| Total HTTP requests | 1,559 |
| Accepted events (202) | 124 |
| Rate-limited requests (429) | 1,435 |
| Average latency | 8.45 ms |
| p95 latency | 20.55 ms |
| Maximum latency | 39.93 ms |
| Throughput | 12.94 requests/sec |
| Expected-response checks | 100% |

The Redis-backed token bucket rate limiter correctly enforced per-tenant request limits under concurrent load.

All requests received one of the expected responses: HTTP 202 or HTTP 429.

The configured latency and expected-response thresholds passed successfully.

### Additional Validation

The project was also tested for:

- Health endpoint performance: 1,564 requests with 0% HTTP failures in a previous test.
- Controlled event ingestion: 30 out of 30 events accepted.
- Concurrent webhook delivery: 88 successful deliveries in a previous test.
- Idempotency and duplicate event handling.
- Retry and delivery state transitions.
- Rate-limit enforcement.
- HTTPS delivery and SSRF validation.
- Worker recovery and message processing.

*Performance measurements were obtained in a local Docker-based environment. Results depend on hardware, configuration, and workload and should not be interpreted as production capacity guarantees.*

---

## 🚀 Running Locally

### Prerequisites

- Node.js
- Docker Desktop
- Docker Compose
- Git

### 1. Clone the repository

```bash
git clone https://github.com/Harsha125-art/hookflow.git

cd hookflow
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root and configure the required environment variables.

Refer to `.env.example` for the required configuration, if included in the repository.

Ensure database credentials, Redis, RabbitMQ, encryption keys, and other required settings match your Docker Compose configuration.

### 4. Start the application

```bash
docker compose up -d --build
```

This starts the application and its configured infrastructure services.

### 5. Verify application health

```bash
curl http://localhost:8080/health
```

### 6. View container logs

```bash
docker compose logs -f
```

To view worker logs:

```bash
docker compose logs -f worker
```

---

## 🔐 Security Notes

- Never commit `.env` files or secret credentials.
- Keep encryption keys and API keys outside source control.
- Use HTTPS for registered webhook endpoints.
- Rotate any credentials that may have been exposed.
- Receiving applications should verify webhook signatures and deduplicate events.

---

## 🎯 Engineering Goals

HookFlow was built to explore practical backend engineering and distributed systems concepts, including:

- Designing asynchronous event-driven systems.
- Building reliable message-processing pipelines.
- Handling failures and retry mechanisms.
- Implementing tenant isolation and distributed rate limiting.
- Applying security practices to outbound HTTP requests.
- Designing fault recovery mechanisms.
- Monitoring distributed applications.
- Testing APIs under concurrent workloads.

---

## 👩‍💻 Author

**Harsha Vardhani**

GitHub: [Harsha125-art](https://github.com/Harsha125-art)

Project Repository: [HookFlow](https://github.com/Harsha125-art/hookflow)

---

**Built with Node.js, PostgreSQL, Redis, RabbitMQ, and a focus on reliable backend infrastructure and distributed systems.**
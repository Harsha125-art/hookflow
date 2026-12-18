
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const responseStatuses = new Counter("response_statuses");

export const options = {
  stages: [
    { duration: "30s", target: 10 },
    { duration: "1m", target: 25 },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
  http_req_duration: ["p(95)<500"],
  checks: ["rate>0.99"],
},
};

export default function () {
  const url = "http://localhost:8080/api/v1/events";

  const payload = JSON.stringify({
    eventType: "order.created",
    payload: {
      orderId: `order-${__VU}-${__ITER}`,
      amount: 1500,
      source: "k6-load-test",
    },
  });

  const params = {
    headers: {
      "Content-Type": "application/json",
      "x-api-key": __ENV.HOOKFLOW_API_KEY,
    },
  };

  const response = http.post(url, payload, params);
  if (__VU === 1 && __ITER < 8) {
  console.log(`Status: ${response.status}, Body: ${response.body}`);
}
  responseStatuses.add(1, {
  status: String(response.status),
});

 check(response, {
  "request handled correctly": (r) =>
    r.status === 202 || r.status === 429,
});
  sleep(1);
}


import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "10s", target: 2 },
    { duration: "20s", target: 5 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<500"],
  },
};

export default function () {
  const payload = JSON.stringify({
    eventType: "order.created",
    payload: {
      orderId: `concurrent-${__VU}-${__ITER}`,
      amount: 2000,
      source: "k6-concurrent-test",
    },
  });

  const response = http.post(
    "http://localhost:8080/api/v1/events",
    payload,
    {
      headers: {
        "Content-Type": "application/json",
        "x-api-key": __ENV.HOOKFLOW_API_KEY,
      },
    }
  );
  if (response.status !== 202 && __VU === 1) {
  console.log(`Status: ${response.status}, Body: ${response.body}`);
}

  check(response, {
    "event accepted": (r) => r.status === 202,
  });

  sleep(1);
}

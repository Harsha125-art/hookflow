
import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 1,
  iterations: 1,
};

export default function () {
  const payload = JSON.stringify({
    eventType: "retry.test",
    payload: {
      orderId: "retry-count-test-001",
      source: "k6-retry-test",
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

  console.log(`Status: ${response.status}`);
  console.log(`Response: ${response.body}`);

  check(response, {
    "event accepted": (r) => r.status === 202,
  });
}

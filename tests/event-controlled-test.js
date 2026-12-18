
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 1,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
  },
};

export default function () {
  const url = "http://localhost:8080/api/v1/events";

  const payload = JSON.stringify({
    eventType: "order.created",
    payload: {
      orderId: `controlled-${__ITER}`,
      amount: 1500,
      source: "k6-controlled-test",
    },
  });

  const params = {
    headers: {
      "Content-Type": "application/json",
      "x-api-key": __ENV.HOOKFLOW_API_KEY,
    },
  };

  const response = http.post(url, payload, params);

  check(response, {
    "event accepted": (r) => r.status === 202,
  });

  sleep(1);
}

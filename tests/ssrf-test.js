
import { validateWebhookUrl } from "../src/utils/ssrf.js";

const testUrls = [
  "https://example.com",
  "https://localhost",
  "https://127.0.0.1",
  "https://10.0.0.1",
  "https://192.168.1.1",
  "https://169.254.169.254",
  "https://[::1]",
];

for (const url of testUrls) {
  try {
    const addresses = await validateWebhookUrl(url);
    console.log(`ALLOWED: ${url}`, addresses);
  } catch (error) {
    console.log(`BLOCKED: ${url} - ${error.message}`);
  }
}

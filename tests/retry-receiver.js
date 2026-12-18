
import express from "express";

const app = express();
app.use(express.json());

let requestCount = 0;

app.post("/webhook", (req, res) => {
  requestCount++;

  console.log(`Request received: ${requestCount}`);

  if (requestCount === 1) {
    console.log("Returning 500 - intentional failure");
    return res.status(500).json({ message: "Intentional test failure" });
  }

  console.log("Returning 200 - success");
  return res.status(200).json({ message: "Webhook delivered successfully" });
});

app.listen(4000, () => {
  console.log("Retry test receiver running on port 4000");
});

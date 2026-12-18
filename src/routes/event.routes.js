
import express from "express";
import { createEvent } from "../controllers/event.controller.js";
import { authenticateTenant } from "../middleware/auth.middleware.js";
import { rateLimitTenant } from "../middleware/rateLimit.middleware.js";

const router = express.Router();

// Only authenticated tenants can submit events
router.post("/", authenticateTenant, rateLimitTenant,createEvent);

export default router;

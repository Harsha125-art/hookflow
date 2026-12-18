
import express from "express";
import { createEndpoint, updateEndpointStatus } from "../controllers/endpoint.controller.js";
import { authenticateTenant } from "../middleware/auth.middleware.js";


const router = express.Router();

// Every endpoint registration requires tenant authentication
router.post("/", authenticateTenant, createEndpoint);
router.patch("/:endpointId/status", authenticateTenant, updateEndpointStatus);

export default router;

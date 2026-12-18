
import express from "express";
import { createTenant , getMyTenant, } from "../controllers/tenant.controller.js";
import { authenticateTenant } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/", createTenant);
router.get("/me", authenticateTenant, getMyTenant);


export default router;

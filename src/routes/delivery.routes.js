
import express from "express";
import { authenticateTenant } from "../middleware/auth.middleware.js";
import {
  replayDelivery,
  getDeliveryStatus,
} from "../controllers/delivery.controller.js";


const router = express.Router();



router.get("/:deliveryId", authenticateTenant, getDeliveryStatus);
router.post("/:deliveryId/replay", authenticateTenant, replayDelivery);


export default router;

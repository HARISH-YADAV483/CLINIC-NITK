import { Router } from "express";
import {
  login,
  register,
  getDoctorStatus,
  updateDoctorStatus,
} from "../controllers/authController.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

router.post("/login", login);
router.post("/register", register);
router.get("/doctor-status", getDoctorStatus);
router.put("/doctor-status", verifyToken, updateDoctorStatus);

export default router;

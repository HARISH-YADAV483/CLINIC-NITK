import { Router } from "express";
import {
  login,
  register,
  checkContactAndDob,
  getMe,
  updateMe,
  getDoctorStatus,
  updateDoctorStatus,
  removeDoctorUnavailability,
} from "../controllers/authController.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

router.post("/login", login);
router.post("/register", register);
router.post("/check-contact", checkContactAndDob);
router.get("/me", verifyToken, getMe);
router.patch("/me", verifyToken, updateMe);
router.get("/doctor-status", getDoctorStatus);
router.put("/doctor-status", verifyToken, updateDoctorStatus);
router.delete("/doctor-status/unavailability/:id", verifyToken, removeDoctorUnavailability);

export default router;

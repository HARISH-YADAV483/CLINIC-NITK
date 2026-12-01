import { Router } from "express";
import {
  getAllAppointments,
  getMyAppointments,
  createAppointment,
  updateAppointmentStatus,
  markAppointmentArrived,
  deleteAppointment,
} from "../controllers/appointmentController.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

// Public — anyone can view appointments
router.get("/", getAllAppointments);

// Protected — must be logged in to view own history, create, update, or remove
router.get("/my", verifyToken, getMyAppointments);
router.post("/", verifyToken, createAppointment);
router.patch("/:id/arrived", verifyToken, markAppointmentArrived);
router.patch("/:id", verifyToken, updateAppointmentStatus);
router.delete("/:id", verifyToken, deleteAppointment);

export default router;

import { Router } from "express";
import {
  getAllAppointments,
  getMyAppointments,
  getPatientHistory,
  createAppointment,
  updateAppointmentStatus,
  markAppointmentArrived,
  deleteAppointment,
  startEmergency,
  endEmergency,
} from "../controllers/appointmentController.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

// Public — anyone can view appointments
router.get("/", getAllAppointments);

// Protected — must be logged in to view own history, create, update, or remove
router.get("/my", verifyToken, getMyAppointments);
router.get("/history/:patientId", verifyToken, getPatientHistory);
router.post("/", verifyToken, createAppointment);
router.post("/emergency/start", verifyToken, startEmergency);
router.post("/emergency/end", verifyToken, endEmergency);
router.patch("/:id/arrived", verifyToken, markAppointmentArrived);
router.patch("/:id", verifyToken, updateAppointmentStatus);
router.delete("/:id", verifyToken, deleteAppointment);

export default router;

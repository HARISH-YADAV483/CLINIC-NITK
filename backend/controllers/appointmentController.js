import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { appoitmentmodel } from "../models/appoitments.js";
import { patientmodel } from "../models/patientmodel.js";
import { formatDoctorStatus } from "./authController.js";
import { computeEmergencySchedule, getIstDateKey } from "../utils/emergencySchedule.js";
import {
  findDoctorUnavailabilityConflict,
  formatDateKeyDisplay,
  formatTime12h,
} from "../utils/doctorUnavailability.js";

const PATIENT_PUBLIC_FIELDS = "patientname gender contact dob rollnumber";
const MAX_DISEASE_LENGTH = 200;

const getOptionalUserFromReq = (req) => {
  try {
    const header = req.headers?.authorization;
    if (!header || !header.startsWith("Bearer ")) return null;
    const token = header.split(" ")[1];
    if (!token || !process.env.JWT_SECRET) return null;
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
};

const stripDiseaseForBroadcast = (apt) => {
  if (!apt) return apt;
  const obj = typeof apt.toObject === "function" ? apt.toObject() : { ...apt };
  delete obj.disease;
  return obj;
};

const getDoctorEmergencyState = async () =>
  patientmodel
    .findOne({ role: "doctor" })
    .select(
      "emergencyActive emergencyStartedAt emergencyEndedAt doctorStatus doctorUnavailableDate doctorUnavailableFrom doctorUnavailableTo doctorUnavailabilities"
    );

// Auto-expire past appointments that are neither completed nor cancelled
export const expirePastAppointments = async (io = null) => {
  const now = new Date();
  const doctor = await getDoctorEmergencyState();
  const cutoff =
    doctor?.emergencyActive && doctor?.emergencyStartedAt
      ? new Date(Math.min(now.getTime(), new Date(doctor.emergencyStartedAt).getTime()))
      : now;

  const toExpire = await appoitmentmodel
    .find({
      status: { $nin: ["completed", "cancelled", "expired"] },
      appointmentEnd: { $lte: cutoff },
    })
    .select("_id");

  if (toExpire.length === 0) return 0;

  const ids = toExpire.map((a) => a._id);
  await appoitmentmodel.updateMany(
    { _id: { $in: ids } },
    { $set: { status: "expired" } }
  );

  if (io) {
    const updatedList = await appoitmentmodel
      .find({ _id: { $in: ids } })
      .populate("patient", PATIENT_PUBLIC_FIELDS);
    for (const updated of updatedList) {
      io.emit("appointmentUpdated", stripDiseaseForBroadcast(updated));
    }
  }

  return ids.length;
};

// GET all active appointments (public — no auth needed)
export const getAllAppointments = async (req, res) => {
  try {
    await expirePastAppointments(req.app.get("io"));

    const now = new Date();
    const doctor = await getDoctorEmergencyState();
    const minEnd =
      doctor?.emergencyActive && doctor?.emergencyStartedAt
        ? new Date(Math.min(now.getTime(), new Date(doctor.emergencyStartedAt).getTime()))
        : now;

    const appointments = await appoitmentmodel
      .find({
        status: { $nin: ["completed", "cancelled", "expired"] },
        appointmentEnd: { $gt: minEnd },
      })
      .populate("patient", PATIENT_PUBLIC_FIELDS)
      .sort({ appointmentStart: 1 });

    const requester = getOptionalUserFromReq(req);
    const isDoctorRequester = requester?.role === "doctor";
    let requesterPatientIds = null;

    if (!isDoctorRequester && requester?.id) {
      const reqUser = await patientmodel.findById(requester.id).select("contact");
      if (reqUser?.contact !== undefined && reqUser?.contact !== null) {
        const matching = await patientmodel.find({ contact: reqUser.contact }).select("_id");
        requesterPatientIds = new Set(matching.map((p) => String(p._id)));
      } else {
        requesterPatientIds = new Set();
      }
      requesterPatientIds.add(String(requester.id));
    }

    const sanitizedAppointments = appointments.map((apt) => {
      const obj = typeof apt?.toObject === "function" ? apt.toObject() : { ...apt };
      const aptPatientId = String(obj.patient?._id || obj.patient || "");
      const canViewDisease =
        isDoctorRequester || Boolean(requesterPatientIds && requesterPatientIds.has(aptPatientId));
      if (!canViewDisease) {
        delete obj.disease;
      }
      return obj;
    });

    res.json(sanitizedAppointments);
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// GET all appointments (current, completed, cancelled, expired) matching logged-in user's contact number
export const getMyAppointments = async (req, res) => {
  try {
    await expirePastAppointments(req.app.get("io"));

    const user = await patientmodel.findById(req.user.id).select("contact");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const matchingPatients = await patientmodel
      .find({ contact: user.contact })
      .select("_id");
    const patientIds = matchingPatients.map((p) => p._id);
    if (!patientIds.some((id) => id.toString() === req.user.id)) {
      patientIds.push(req.user.id);
    }

    const appointments = await appoitmentmodel
      .find({ patient: { $in: patientIds } })
      .populate("patient", PATIENT_PUBLIC_FIELDS)
      .sort({ appointmentStart: -1 });

    res.json(appointments);
  } catch (error) {
    console.error("Get my appointments error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// GET appointment history (excluding cancelled) for a specific patient (doctor only)
export const getPatientHistory = async (req, res) => {
  try {
    if (req.user.role !== "doctor") {
      return res.status(403).json({ message: "Only doctors can view patient history" });
    }

    const { patientId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      return res.status(400).json({ message: "Invalid patient ID" });
    }

    await expirePastAppointments(req.app.get("io"));

    const patient = await patientmodel
      .findById(patientId)
      .select(PATIENT_PUBLIC_FIELDS);

    if (!patient) {
      return res.status(404).json({ message: "Patient not found" });
    }

    const appointments = (
      await appoitmentmodel
        .find({ patient: patient._id, status: { $ne: "cancelled" } })
        .populate("patient", PATIENT_PUBLIC_FIELDS)
        .sort({ appointmentStart: -1 })
    ).filter((apt) => apt?.status !== "cancelled");

    res.json({
      patient,
      appointments,
    });
  } catch (error) {
    console.error("Get patient history error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

const DEFAULT_APPOINTMENT_DURATION = 10;
const ALLOWED_TREATMENT_DURATIONS = [10, 15, 20, 25, 30, 35, 40, 45];

const formatMinutes12h = (totalMinutes) => {
  const hour24 = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
};

// POST create appointment (auth required)
export const createAppointment = async (req, res) => {
  try {
    await expirePastAppointments(req.app.get("io"));

    const { patientId, appointmentStart, status, isOngoingTreatment, durationMinutes, disease } =
      req.body;

    if (!appointmentStart) {
      return res.status(400).json({ message: "appointmentStart is required" });
    }

    const normalizedDisease = typeof disease === "string" ? disease.trim() : "";
    if (req.user?.role !== "doctor" && !normalizedDisease) {
      return res.status(400).json({ message: "Please select or describe your dental problem" });
    }
    if (normalizedDisease.length > MAX_DISEASE_LENGTH) {
      return res.status(400).json({
        message: `Problem description must be ${MAX_DISEASE_LENGTH} characters or less`,
      });
    }

    const start = new Date(appointmentStart);
    if (Number.isNaN(start.getTime())) {
      return res.status(400).json({ message: "Invalid appointmentStart date" });
    }

    const ongoingTreatment = Boolean(isOngoingTreatment);
    const effectiveDuration = ongoingTreatment
      ? Number(durationMinutes)
      : DEFAULT_APPOINTMENT_DURATION;

    if (
      ongoingTreatment &&
      !ALLOWED_TREATMENT_DURATIONS.includes(effectiveDuration)
    ) {
      return res.status(400).json({
        message: `Please select a valid treatment duration (${ALLOWED_TREATMENT_DURATIONS.join(", ")} minutes).`,
      });
    }

    // Enforce clinic hours: Monday–Saturday, 9:00 AM – 1:00 PM IST
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istStart = new Date(start.getTime() + istOffsetMs);
    const dayOfWeek = istStart.getUTCDay(); // 0 = Sunday, 6 = Saturday
    if (dayOfWeek === 0) {
      return res.status(400).json({
        message: "Bookings are only available Monday to Saturday (closed on Sunday)",
      });
    }

    const startMinutes = istStart.getUTCHours() * 60 + istStart.getUTCMinutes();
    const endMinutes = startMinutes + effectiveDuration;
    if (startMinutes < 9 * 60 || endMinutes > 13 * 60) {
      const latestStart = formatMinutes12h(13 * 60 - effectiveDuration);
      return res.status(400).json({
        message: `Bookings are only allowed between 9:00 AM and 1:00 PM (latest start time ${latestStart} for a ${effectiveDuration}-minute slot)`,
      });
    }

    const end = new Date(start.getTime() + effectiveDuration * 60 * 1000);

    const now = new Date();
    if (end <= now || start.getTime() < now.getTime() - 60 * 1000) {
      return res.status(400).json({
        message: "Cannot book a time slot in the past. Please choose a future date or time.",
      });
    }

    // Prevent double-booking overlapping slots (including projected emergency shifts)
    const overlapping = await appoitmentmodel.findOne({
      status: { $nin: ["cancelled", "completed", "expired"] },
      appointmentStart: { $lt: end },
      appointmentEnd: { $gt: start },
    });
    if (overlapping) {
      return res.status(409).json({ message: "This time slot is already booked" });
    }

    const doctor = await getDoctorEmergencyState();

    const unavailConflict = findDoctorUnavailabilityConflict(
      doctor,
      start,
      effectiveDuration,
      now.getTime()
    );
    if (unavailConflict) {
      return res.status(409).json({
        message: `Doctor is unavailable on ${formatDateKeyDisplay(
          unavailConflict.date
        )} from ${formatTime12h(unavailConflict.from)} to ${formatTime12h(
          unavailConflict.to
        )}. Please choose a different time or date.`,
      });
    }

    if (
      doctor?.emergencyActive &&
      doctor?.emergencyStartedAt &&
      getIstDateKey(start) === getIstDateKey(doctor.emergencyStartedAt)
    ) {
      const emergencyStart = new Date(doctor.emergencyStartedAt);
      if (start.getTime() < now.getTime() && end.getTime() > emergencyStart.getTime()) {
        return res.status(409).json({
          message: "Doctor is currently attending an emergency. Please choose a later slot.",
        });
      }

      const activeOnDay = await appoitmentmodel
        .find({
          status: { $nin: ["cancelled", "completed", "expired"] },
          appointmentEnd: { $gt: emergencyStart },
        })
        .lean();

      const projected = computeEmergencySchedule(activeOnDay, doctor, {
        exactEndMs: now.getTime(),
      });
      const projectedConflict = projected.find((apt) => {
        const aptStart = new Date(apt.appointmentStart);
        const aptEnd = new Date(apt.appointmentEnd);
        return aptStart < end && aptEnd > start;
      });
      if (projectedConflict) {
        return res.status(409).json({
          message: "This time slot overlaps with an appointment shifted by the ongoing emergency",
        });
      }
    }

    const appointmentData = {
      appointmentStart: start,
      appointmentEnd: end,
      durationMinutes: effectiveDuration,
      disease: normalizedDisease,
      isOngoingTreatment: ongoingTreatment,
      status: status || "scheduled",
    };

    // If a patientId is provided (doctor creating for a patient), use it
    // Otherwise use the logged-in user's id
    if (patientId) {
      const patient = await patientmodel.findById(patientId);
      if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
      }
      appointmentData.patient = patientId;
    } else {
      appointmentData.patient = req.user.id;
    }

    const appointment = await appoitmentmodel.create(appointmentData);
    const populated = await appointment.populate(
      "patient",
      PATIENT_PUBLIC_FIELDS
    );

    // Emit socket event for real-time updates
    const io = req.app.get("io");
    if (io) {
      io.emit("newAppointment", stripDiseaseForBroadcast(populated));
    }

    res.status(201).json(populated);
  } catch (error) {
    console.error("Create appointment error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// PATCH update appointment status (doctor or owning patient for completed/cancelled/dismissed-expired)
export const updateAppointmentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, expiredPromptDismissed } = req.body;
    const validStatuses = ["scheduled", "arrived", "completed", "cancelled", "expired"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: "Invalid appointment status" });
    }

    const existing = await appoitmentmodel.findById(id);
    if (!existing) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const isDoctor = req.user.role === "doctor";
    let isOwner = existing.patient?.toString() === req.user.id;
    if (!isDoctor && !isOwner && existing.patient) {
      const [requestingUser, ownerUser] = await Promise.all([
        patientmodel.findById(req.user.id).select("contact"),
        patientmodel.findById(existing.patient).select("contact"),
      ]);
      if (
        requestingUser?.contact !== undefined &&
        ownerUser?.contact !== undefined &&
        String(requestingUser.contact) === String(ownerUser.contact)
      ) {
        isOwner = true;
      }
    }

    const hasEnded =
      existing.status === "expired" ||
      new Date(existing.appointmentEnd).getTime() <= Date.now();
    const patientDismissExpired =
      isOwner &&
      status === "expired" &&
      Boolean(expiredPromptDismissed) &&
      hasEnded;
    const patientAllowed =
      isOwner &&
      (status === "completed" || status === "cancelled" || patientDismissExpired);

    if (!isDoctor && !patientAllowed) {
      return res.status(403).json({ message: "Not authorized to update this appointment status" });
    }

    const updateFields = { status };
    if (
      Boolean(expiredPromptDismissed) ||
      status === "completed" ||
      status === "cancelled"
    ) {
      updateFields.expiredPromptDismissed = true;
    } else if (status === "scheduled" || status === "arrived") {
      updateFields.expiredPromptDismissed = false;
    }

    const updated = await appoitmentmodel
      .findByIdAndUpdate(id, updateFields, { new: true })
      .populate("patient", PATIENT_PUBLIC_FIELDS);

    const io = req.app.get("io");
    if (io) {
      io.emit("appointmentUpdated", stripDiseaseForBroadcast(updated));
    }

    res.json(updated);
  } catch (error) {
    console.error("Update appointment error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// PATCH mark appointment as arrived (owning patient only, from 5 mins before start)
export const markAppointmentArrived = async (req, res) => {
  try {
    const { id } = req.params;
    const appointment = await appoitmentmodel.findById(id);

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    if (appointment.patient?.toString() !== req.user.id) {
      return res.status(403).json({ message: "Not authorized to update this appointment" });
    }

    if (
      appointment.status === "completed" ||
      appointment.status === "cancelled" ||
      appointment.status === "expired"
    ) {
      return res
        .status(400)
        .json({ message: `Cannot mark a ${appointment.status} appointment as arrived` });
    }

    const nowMs = Date.now();
    let effectiveStartMs = new Date(appointment.appointmentStart).getTime();
    let effectiveEndMs = new Date(appointment.appointmentEnd).getTime();

    const doctor = await getDoctorEmergencyState();
    if (doctor?.emergencyActive && doctor?.emergencyStartedAt) {
      const activeToday = await appoitmentmodel
        .find({
          status: { $nin: ["cancelled", "completed", "expired"] },
          appointmentEnd: { $gt: doctor.emergencyStartedAt },
        })
        .lean();
      const projected = computeEmergencySchedule(activeToday, doctor, { nowMs });
      const matched = projected.find((a) => String(a._id) === String(appointment._id));
      if (matched) {
        effectiveStartMs = new Date(matched.appointmentStart).getTime();
        effectiveEndMs = new Date(matched.appointmentEnd).getTime();
      }
    }

    const fiveMinBeforeMs = effectiveStartMs - 5 * 60 * 1000;
    const endMs = effectiveEndMs;

    if (nowMs < fiveMinBeforeMs) {
      return res.status(400).json({
        message: "You can mark as arrived starting 5 minutes before your appointment",
      });
    }

    if (nowMs > endMs) {
      appointment.status = "expired";
      await appointment.save();
      return res.status(400).json({ message: "This appointment has already expired" });
    }

    appointment.status = "arrived";
    await appointment.save();
    const populated = await appointment.populate(
      "patient",
      PATIENT_PUBLIC_FIELDS
    );

    const io = req.app.get("io");
    if (io) {
      io.emit("appointmentUpdated", stripDiseaseForBroadcast(populated));
    }

    res.json(populated);
  } catch (error) {
    console.error("Mark arrived error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// DELETE cancel appointment (soft-updates status to "cancelled" in DB so record is preserved)
export const deleteAppointment = async (req, res) => {
  try {
    const { id } = req.params;
    const appointment = await appoitmentmodel.findById(id);

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const isOwner = appointment.patient?.toString() === req.user.id;
    const isDoctor = req.user.role === "doctor";

    if (!isOwner && !isDoctor) {
      return res.status(403).json({ message: "Not authorized to cancel this appointment" });
    }

    const updated = await appoitmentmodel
      .findByIdAndUpdate(id, { status: "cancelled" }, { new: true })
      .populate("patient", PATIENT_PUBLIC_FIELDS);

    const io = req.app.get("io");
    if (io) {
      io.emit("appointmentUpdated", stripDiseaseForBroadcast(updated));
    }

    res.json({ message: "Appointment cancelled", appointment: updated });
  } catch (error) {
    console.error("Cancel appointment error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// POST start an emergency (doctor only)
export const startEmergency = async (req, res) => {
  try {
    if (req.user.role !== "doctor") {
      return res.status(403).json({ message: "Only doctors can start an emergency" });
    }

    const doctor = await patientmodel.findById(req.user.id);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    if (doctor.emergencyActive) {
      return res.status(400).json({ message: "An emergency is already in progress" });
    }

    const emergencyStart = new Date();
    const emergencyStartMs = emergencyStart.getTime();
    const emergencyDayKey = getIstDateKey(emergencyStartMs);

    const activeAppointments = await appoitmentmodel
      .find({
        status: { $nin: ["completed", "cancelled", "expired"] },
        appointmentEnd: { $gt: emergencyStart },
      })
      .sort({ appointmentStart: 1 });

    const sameDayAppointments = activeAppointments.filter(
      (apt) => getIstDateKey(apt.appointmentStart) === emergencyDayKey
    );

    const updatedAppointments = [];
    let pausedCurrentSlot = false;

    for (const apt of sameDayAppointments) {
      const aptStartMs = new Date(apt.appointmentStart).getTime();
      const aptEndMs = new Date(apt.appointmentEnd).getTime();

      if (!pausedCurrentSlot && aptStartMs < emergencyStartMs && aptEndMs > emergencyStartMs) {
        pausedCurrentSlot = true;
        apt.originalAppointmentStart = apt.originalAppointmentStart || apt.appointmentStart;
        apt.originalAppointmentEnd = apt.originalAppointmentEnd || apt.appointmentEnd;
        apt.appointmentStart = emergencyStart;
        apt.emergencyPausedBaseStart = emergencyStart;
        apt.emergencyPausedBaseEnd = apt.appointmentEnd;
        apt.emergencyAffected = true;
        await apt.save();
        const populated = await apt.populate("patient", PATIENT_PUBLIC_FIELDS);
        updatedAppointments.push(populated);
      } else if (aptStartMs >= emergencyStartMs) {
        apt.emergencyPausedBaseStart = apt.appointmentStart;
        apt.emergencyPausedBaseEnd = apt.appointmentEnd;
        await apt.save();
        const populated = await apt.populate("patient", PATIENT_PUBLIC_FIELDS);
        updatedAppointments.push(populated);
      }
    }

    doctor.emergencyActive = true;
    doctor.emergencyStartedAt = emergencyStart;
    doctor.emergencyEndedAt = null;
    await doctor.save();

    const statusPayload = formatDoctorStatus(doctor);
    const io = req.app.get("io");
    if (io) {
      io.emit("doctorStatusChanged", statusPayload);
      for (const updated of updatedAppointments) {
        io.emit("appointmentUpdated", stripDiseaseForBroadcast(updated));
      }
    }

    res.json({
      doctorStatus: statusPayload,
      updatedAppointments,
    });
  } catch (error) {
    console.error("Start emergency error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// POST end an emergency and persist shifted slots for overlapping appointments (doctor only)
export const endEmergency = async (req, res) => {
  try {
    if (req.user.role !== "doctor") {
      return res.status(403).json({ message: "Only doctors can end an emergency" });
    }

    const doctor = await patientmodel.findById(req.user.id);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    if (!doctor.emergencyActive || !doctor.emergencyStartedAt) {
      return res.status(400).json({ message: "No active emergency to end" });
    }

    const emergencyEnd = new Date();
    const emergencyEndMs = emergencyEnd.getTime();
    const emergencyStart = new Date(doctor.emergencyStartedAt);
    const emergencyDayKey = getIstDateKey(emergencyStart);

    const activeAppointments = await appoitmentmodel
      .find({
        status: { $nin: ["completed", "cancelled", "expired"] },
        $or: [
          { appointmentEnd: { $gt: emergencyStart } },
          { emergencyPausedBaseEnd: { $gt: emergencyStart } },
        ],
      })
      .sort({ appointmentStart: 1 });

    const sameDayAppointments = activeAppointments.filter((apt) => {
      const refStart = apt.emergencyPausedBaseStart || apt.appointmentStart;
      return getIstDateKey(refStart) === emergencyDayKey;
    });

    const plainAppointments = sameDayAppointments.map((apt) => apt.toObject());
    const projectedList = computeEmergencySchedule(
      plainAppointments,
      { emergencyActive: true, emergencyStartedAt: emergencyStart },
      { exactEndMs: emergencyEndMs }
    );

    const projectedById = new Map(projectedList.map((item) => [String(item._id), item]));
    const updatedAppointments = [];

    for (const apt of sameDayAppointments) {
      const proj = projectedById.get(String(apt._id));
      if (!proj) continue;

      apt.appointmentStart = new Date(proj.appointmentStart);
      apt.appointmentEnd = new Date(proj.appointmentEnd);
      apt.originalAppointmentStart = new Date(proj.originalAppointmentStart);
      apt.originalAppointmentEnd = new Date(proj.originalAppointmentEnd);
      apt.emergencyAffected = Boolean(proj.emergencyAffected);
      apt.emergencyShiftMinutes = proj.emergencyShiftMinutes || 0;
      apt.emergencyShiftMs = proj.emergencyShiftMs || 0;
      apt.emergencyPausedBaseStart = null;
      apt.emergencyPausedBaseEnd = null;
      await apt.save();

      const populated = await apt.populate("patient", PATIENT_PUBLIC_FIELDS);
      updatedAppointments.push(populated);
    }

    doctor.emergencyActive = false;
    doctor.emergencyStartedAt = null;
    doctor.emergencyEndedAt = emergencyEnd;
    await doctor.save();

    const statusPayload = formatDoctorStatus(doctor);
    const io = req.app.get("io");
    if (io) {
      io.emit("doctorStatusChanged", statusPayload);
      for (const updated of updatedAppointments) {
        io.emit("appointmentUpdated", stripDiseaseForBroadcast(updated));
      }
    }

    res.json({
      doctorStatus: statusPayload,
      updatedAppointments,
    });
  } catch (error) {
    console.error("End emergency error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

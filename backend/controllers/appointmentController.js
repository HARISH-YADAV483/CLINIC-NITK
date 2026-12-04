import { appoitmentmodel } from "../models/appoitments.js";
import { patientmodel } from "../models/patientmodel.js";

// Auto-expire past appointments that are neither completed nor cancelled
export const expirePastAppointments = async (io = null) => {
  const now = new Date();
  const toExpire = await appoitmentmodel
    .find({
      status: { $nin: ["completed", "cancelled", "expired"] },
      appointmentEnd: { $lte: now },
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
      .populate("patient", "patientname contact dob rollnumber");
    for (const updated of updatedList) {
      io.emit("appointmentUpdated", updated);
    }
  }

  return ids.length;
};

// GET all active appointments (public — no auth needed)
export const getAllAppointments = async (req, res) => {
  try {
    await expirePastAppointments(req.app.get("io"));

    const now = new Date();
    const appointments = await appoitmentmodel
      .find({
        status: { $nin: ["completed", "cancelled", "expired"] },
        appointmentEnd: { $gt: now },
      })
      .populate("patient", "patientname contact dob rollnumber")
      .sort({ appointmentStart: 1 });
    res.json(appointments);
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
      .populate("patient", "patientname contact dob rollnumber")
      .sort({ appointmentStart: -1 });

    res.json(appointments);
  } catch (error) {
    console.error("Get my appointments error:", error);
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

    const { patientId, appointmentStart, status, isOngoingTreatment, durationMinutes } = req.body;

    if (!appointmentStart) {
      return res.status(400).json({ message: "appointmentStart is required" });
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

    // Prevent double-booking overlapping slots
    const overlapping = await appoitmentmodel.findOne({
      status: { $nin: ["cancelled", "completed", "expired"] },
      appointmentStart: { $lt: end },
      appointmentEnd: { $gt: start },
    });
    if (overlapping) {
      return res.status(409).json({ message: "This time slot is already booked" });
    }

    const appointmentData = {
      appointmentStart: start,
      appointmentEnd: end,
      durationMinutes: effectiveDuration,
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
      "patientname contact dob rollnumber"
    );

    // Emit socket event for real-time updates
    const io = req.app.get("io");
    if (io) {
      io.emit("newAppointment", populated);
    }

    res.status(201).json(populated);
  } catch (error) {
    console.error("Create appointment error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

// PATCH update appointment status (doctor or owning patient for completed/cancelled)
export const updateAppointmentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const validStatuses = ["scheduled", "arrived", "completed", "cancelled", "expired"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: "Invalid appointment status" });
    }

    const existing = await appoitmentmodel.findById(id);
    if (!existing) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const isDoctor = req.user.role === "doctor";
    const isOwner = existing.patient?.toString() === req.user.id;
    const patientAllowed = isOwner && (status === "completed" || status === "cancelled");

    if (!isDoctor && !patientAllowed) {
      return res.status(403).json({ message: "Not authorized to update this appointment status" });
    }

    const updated = await appoitmentmodel
      .findByIdAndUpdate(id, { status }, { new: true })
      .populate("patient", "patientname contact dob rollnumber");

    const io = req.app.get("io");
    if (io) {
      io.emit("appointmentUpdated", updated);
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
    const fiveMinBeforeMs = new Date(appointment.appointmentStart).getTime() - 5 * 60 * 1000;
    const endMs = new Date(appointment.appointmentEnd).getTime();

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
      "patientname contact dob rollnumber"
    );

    const io = req.app.get("io");
    if (io) {
      io.emit("appointmentUpdated", populated);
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
      .populate("patient", "patientname contact dob rollnumber");

    const io = req.app.get("io");
    if (io) {
      io.emit("appointmentUpdated", updated);
    }

    res.json({ message: "Appointment cancelled", appointment: updated });
  } catch (error) {
    console.error("Cancel appointment error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

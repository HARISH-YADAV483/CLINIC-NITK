import mongoose from "mongoose";

const appoitmentschema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "patient",
    },
    appointmentStart: {
      type: Date,
      required: true,
    },
    appointmentEnd: {
      type: Date,
      required: true,
    },
    durationMinutes: {
      type: Number,
      default: 10,
    },
    disease: {
      type: String,
      trim: true,
      default: "",
    },
    isOngoingTreatment: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ["scheduled", "arrived", "completed", "cancelled", "expired"],
      default: "scheduled",
      required: true,
    },
    originalAppointmentStart: {
      type: Date,
      default: null,
    },
    originalAppointmentEnd: {
      type: Date,
      default: null,
    },
    emergencyPausedBaseStart: {
      type: Date,
      default: null,
    },
    emergencyPausedBaseEnd: {
      type: Date,
      default: null,
    },
    emergencyAffected: {
      type: Boolean,
      default: false,
    },
    emergencyShiftMinutes: {
      type: Number,
      default: 0,
    },
    emergencyShiftMs: {
      type: Number,
      default: 0,
    },
    expiredPromptDismissed: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export const appoitmentmodel = mongoose.model(
  "appointment",
  appoitmentschema,
  "appointments"
);

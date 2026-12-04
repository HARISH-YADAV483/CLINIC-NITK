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
  },
  { timestamps: true }
);

export const appoitmentmodel = mongoose.model(
  "appointment",
  appoitmentschema,
  "appointments"
);

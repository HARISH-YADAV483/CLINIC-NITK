import mongoose from "mongoose";

const patientschema = new mongoose.Schema({
  patientname: {
    type: String,
    required: true,
  },
  gender: {
    type: String,
    enum: ["male", "female", "other"],
    required: function () {
      return this.role === "patient";
    },
  },
  role: {
    type: String,
    required: true,
    default: "patient",
  },
  contact: {
    type: Number,
    required: true,
    index: true,
  },
  dob: {
    type: String,
    required: function () {
      return this.role === "patient";
    },
  },
  password: {
    type: String,
    required: function () {
      return this.role === "doctor";
    },
  },
  rollnumber: {
    type: Number,
  },
  doctorStatus: {
    type: String,
    enum: ["free", "busy", "unavailable"],
    default: "free",
  },
  doctorBusyMinutes: {
    type: Number,
    default: null,
  },
  doctorBusyUntil: {
    type: Date,
    default: null,
  },
  doctorUnavailableDate: {
    type: String,
    default: null,
  },
  doctorUnavailableFrom: {
    type: String,
    default: null,
  },
  doctorUnavailableTo: {
    type: String,
    default: null,
  },
  doctorUnavailabilities: {
    type: [
      {
        date: {
          type: String,
          required: true,
        },
        from: {
          type: String,
          required: true,
        },
        to: {
          type: String,
          required: true,
        },
      },
    ],
    default: [],
  },
  emergencyActive: {
    type: Boolean,
    default: false,
  },
  emergencyStartedAt: {
    type: Date,
    default: null,
  },
  emergencyEndedAt: {
    type: Date,
    default: null,
  },
});

export const patientmodel = mongoose.model("patient", patientschema);

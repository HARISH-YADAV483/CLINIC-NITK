import mongoose from "mongoose";

const patientschema = new mongoose.Schema({
  patientname: {
    type: String,
    required: true,
    unique: true,
  },
  role: {
    type: String,
    required: true,
    default: "patient",
  },
  contact: {
    type: Number,
    required: true,
  },
  password: {
    type: String,
    required: true,
  },
  rollnumber: {
    type: Number,
  },
  doctorStatus: {
    type: String,
    enum: ["free", "busy", "unavailable"],
    default: "free",
  },
});

export const patientmodel = mongoose.model("patient", patientschema);

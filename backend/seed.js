import mongoose from "mongoose";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { patientmodel } from "./models/patientmodel.js";

dotenv.config();

const seed = async () => {
  await mongoose.connect(process.env.MONGODB_URL);
  console.log("Connected to DB");

  const existing = await patientmodel.findOne({ patientname: "doctor" });
  if (existing) {
    existing.contact = 1234567890;
    existing.dob = "01012000";
    await existing.save();
    console.log("Doctor user updated (contact: 1234567890, dob: 01012000)");
  } else {
    const hashedPassword = await bcrypt.hash("doctor123", 10);
    await patientmodel.create({
      patientname: "doctor",
      password: hashedPassword,
      role: "doctor",
      contact: 1234567890,
      dob: "01012000",
    });
    console.log("Doctor user created (contact: 1234567890, dob: 01012000, username: doctor, password: doctor123)");
  }

  await mongoose.disconnect();
};

seed();

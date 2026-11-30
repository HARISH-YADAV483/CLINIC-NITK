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
    console.log("Doctor user already exists");
  } else {
    const hashedPassword = await bcrypt.hash("doctor123", 10);
    await patientmodel.create({
      patientname: "doctor",
      password: hashedPassword,
      role: "doctor",
      contact: 0,
    });
    console.log("Doctor user created (username: doctor, password: doctor123)");
  }

  await mongoose.disconnect();
};

seed();

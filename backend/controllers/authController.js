import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { patientmodel } from "../models/patientmodel.js";

export const register = async (req, res) => {
  try {
    const { username, password, contact, rollnumber } = req.body;

    if (!username || !password || !contact) {
      return res.status(400).json({ message: "Username, password and contact are required" });
    }

    const existing = await patientmodel.findOne({ patientname: username });
    if (existing) {
      return res.status(409).json({ message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const userData = {
      patientname: username,
      password: hashedPassword,
      role: "patient",
      contact,
    };
    if (rollnumber) userData.rollnumber = rollnumber;

    const user = await patientmodel.create(userData);

    res.status(201).json({ message: "Registered successfully", role: user.role });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: "Username and password are required" });
    }

    const user = await patientmodel.findOne({ patientname: username });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ message: "Wrong password" });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );

    res.json({
      token,
      role: user.role,
      userId: user._id,
      username: user.patientname,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const getDoctorStatus = async (req, res) => {
  try {
    const doctor = await patientmodel.findOne({ role: "doctor" });
    res.json({ status: doctor?.doctorStatus || "free" });
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const updateDoctorStatus = async (req, res) => {
  try {
    if (req.user.role !== "doctor") {
      return res.status(403).json({ message: "Only doctors can update status" });
    }

    const { status } = req.body;
    const validStatuses = ["free", "busy", "unavailable"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid status. Must be free, busy, or unavailable",
      });
    }

    const updated = await patientmodel.findByIdAndUpdate(
      req.user.id,
      { doctorStatus: status },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    const io = req.app.get("io");
    if (io) {
      io.emit("doctorStatusChanged", { status: updated.doctorStatus });
    }

    res.json({ status: updated.doctorStatus });
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { patientmodel } from "../models/patientmodel.js";
import { getIstDateKey } from "../utils/emergencySchedule.js";
import {
  TIME_24H_REGEX,
  addUnavailabilityInterval,
  getIstMinutesOfDay,
  isValidDateKey,
  normalizeAndPruneUnavailabilities,
  toMinutesOfDay,
} from "../utils/doctorUnavailability.js";

/**
 * Parses a date of birth from DDMMYYYY (or DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD)
 * and returns the normalized 8-digit DDMMYYYY string, or null if invalid.
 */
export const normalizeDob = (rawDob) => {
  if (rawDob === undefined || rawDob === null) return null;
  const trimmed = String(rawDob).trim();
  if (!trimmed) return null;

  let ddStr, mmStr, yyyyStr;
  if (/^\d{8}$/.test(trimmed)) {
    ddStr = trimmed.slice(0, 2);
    mmStr = trimmed.slice(2, 4);
    yyyyStr = trimmed.slice(4, 8);
  } else if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(trimmed)) {
    ddStr = trimmed.slice(0, 2);
    mmStr = trimmed.slice(3, 5);
    yyyyStr = trimmed.slice(6, 10);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    yyyyStr = trimmed.slice(0, 4);
    mmStr = trimmed.slice(5, 7);
    ddStr = trimmed.slice(8, 10);
  } else {
    return null;
  }

  const day = Number(ddStr);
  const month = Number(mmStr);
  const year = Number(yyyyStr);
  const currentYear = new Date().getFullYear();

  if (year < 1900 || year > currentYear || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day ||
    parsed > new Date()
  ) {
    return null;
  }

  return `${ddStr}${mmStr}${yyyyStr}`;
};

const parseNumericContact = (contact) => {
  if (contact === undefined || contact === null) return null;
  const trimmed = String(contact).trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isSafeInteger(num) ? num : null;
};

const ALLOWED_GENDERS = ["male", "female", "other"];

export const normalizeGender = (rawGender) => {
  if (rawGender === undefined || rawGender === null) return null;
  const normalized = String(rawGender).trim().toLowerCase();
  return ALLOWED_GENDERS.includes(normalized) ? normalized : null;
};

const formatAuthUser = (user) => ({
  userId: user._id,
  username: user.patientname,
  gender: user.gender || null,
  role: user.role,
  contact: user.contact,
  dob: user.dob,
  rollnumber: user.rollnumber,
});

const signAuthToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: "1d",
  });

export const register = async (req, res) => {
  try {
    const { username, password, contact, dob, rollnumber, gender } = req.body;

    if (!username || contact === undefined || contact === null || String(contact).trim() === "" || !dob || !gender) {
      return res.status(400).json({ message: "Username, gender, contact number and DOB (DDMMYYYY) are required" });
    }

    const trimmedUsername = String(username).trim();
    if (!trimmedUsername) {
      return res.status(400).json({ message: "Username is required" });
    }

    const normalizedGender = normalizeGender(gender);
    if (!normalizedGender) {
      return res.status(400).json({ message: "Invalid gender. Must be male, female, or other" });
    }

    const numericContact = parseNumericContact(contact);
    if (numericContact === null) {
      return res.status(400).json({ message: "Contact number must contain digits only" });
    }

    const normalizedDob = normalizeDob(dob);
    if (!normalizedDob) {
      return res.status(400).json({ message: "Invalid DOB. Please use DDMMYYYY format" });
    }

    let numericRoll;
    if (rollnumber !== undefined && rollnumber !== null && String(rollnumber).trim() !== "") {
      numericRoll = Number(rollnumber);
      if (Number.isNaN(numericRoll)) {
        return res.status(400).json({ message: "Roll number must be numeric" });
      }
    }

    const existingByContact = await patientmodel.findOne({ contact: numericContact });
    if (existingByContact) {
      return res.status(409).json({
        message: "An account with this contact number already exists. Please enter your correct DOB to login.",
      });
    }

    const userData = {
      patientname: trimmedUsername,
      gender: normalizedGender,
      role: "patient",
      contact: numericContact,
      dob: normalizedDob,
    };
    if (password && String(password).trim() !== "") {
      userData.password = await bcrypt.hash(String(password), 10);
    }
    if (numericRoll !== undefined) userData.rollnumber = numericRoll;

    const user = await patientmodel.create(userData);

    const token = signAuthToken(user);

    res.status(201).json({
      message: "Registered successfully",
      token,
      ...formatAuthUser(user),
    });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const login = async (req, res) => {
  try {
    const { contact, dob, username, password } = req.body;

    // Patient login via contact number + DOB (DDMMYYYY)
    if (contact !== undefined || dob !== undefined) {
      const numericContact = parseNumericContact(contact);
      if (numericContact === null) {
        return res.status(400).json({ message: "Valid numeric contact number is required" });
      }

      const normalizedDob = normalizeDob(dob);
      if (!normalizedDob) {
        return res.status(400).json({ message: "DOB is required in DDMMYYYY format" });
      }

      const usersWithContact = await patientmodel.find({ contact: numericContact });
      if (usersWithContact.length === 0) {
        return res.status(404).json({ message: "User not found with this contact number" });
      }

      const user = usersWithContact.find((u) => u.dob === normalizedDob);
      if (!user) {
        return res.status(401).json({ message: "Incorrect DOB" });
      }

      const token = signAuthToken(user);

      return res.json({
        token,
        ...formatAuthUser(user),
      });
    }

    // Doctor (or password-based) login via username + password
    if (!username || !password) {
      return res.status(400).json({ message: "Contact number and DOB (DDMMYYYY) are required" });
    }

    const user = await patientmodel.findOne({ patientname: String(username).trim() });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!user.password) {
      return res.status(401).json({ message: "Please login using contact number and DOB (DDMMYYYY)" });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ message: "Wrong password" });
    }

    const token = signAuthToken(user);

    res.json({
      token,
      ...formatAuthUser(user),
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

/**
 * Checks whether a contact number already exists and, if so, whether the
 * provided DOB matches. Issues a login token when both match.
 */
export const checkContactAndDob = async (req, res) => {
  try {
    const { contact, dob } = req.body;

    const numericContact = parseNumericContact(contact);
    if (numericContact === null) {
      return res.status(400).json({ message: "Contact number must contain digits only" });
    }

    const normalizedDob = normalizeDob(dob);
    if (!normalizedDob) {
      return res.status(400).json({ message: "Invalid DOB. Please use DDMMYYYY format" });
    }

    const usersWithContact = await patientmodel.find({ contact: numericContact });
    if (usersWithContact.length === 0) {
      return res.json({ exists: false, dobMatched: false });
    }

    const matchedUser = usersWithContact.find((u) => u.dob === normalizedDob);
    if (!matchedUser) {
      return res.json({
        exists: true,
        dobMatched: false,
        message:
          "An account with this contact number already exists. Please enter your correct DOB to login.",
      });
    }

    const token = signAuthToken(matchedUser);
    return res.json({
      exists: true,
      dobMatched: true,
      token,
      ...formatAuthUser(matchedUser),
    });
  } catch (error) {
    console.error("Check contact error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const getMe = async (req, res) => {
  try {
    const user = await patientmodel.findById(req.user.id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json(formatAuthUser(user));
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const updateMe = async (req, res) => {
  try {
    const { username, contact, dob, rollnumber, gender } = req.body;

    const trimmedUsername = username !== undefined ? String(username).trim() : "";
    if (!trimmedUsername) {
      return res.status(400).json({ message: "Username is required" });
    }

    const numericContact = parseNumericContact(contact);
    if (numericContact === null) {
      return res.status(400).json({ message: "Contact number must contain digits only" });
    }

    let normalizedDob;
    if (dob !== undefined) {
      normalizedDob = normalizeDob(dob);
      if (!normalizedDob) {
        return res.status(400).json({ message: "Invalid DOB. Please use DDMMYYYY format" });
      }
    }

    let normalizedGender;
    let clearGender = false;
    if (gender !== undefined) {
      if (gender === null || String(gender).trim() === "") {
        if (req.user.role === "patient") {
          return res.status(400).json({ message: "Gender is required (male, female, or other)" });
        }
        clearGender = true;
      } else {
        normalizedGender = normalizeGender(gender);
        if (!normalizedGender) {
          return res.status(400).json({ message: "Invalid gender. Must be male, female, or other" });
        }
      }
    }

    const duplicateContact = await patientmodel.findOne({
      contact: numericContact,
      _id: { $ne: req.user.id },
    });
    if (duplicateContact) {
      return res.status(409).json({
        message: "Another user already has this contact number",
      });
    }

    const setFields = {
      patientname: trimmedUsername,
      contact: numericContact,
    };
    if (normalizedDob) {
      setFields.dob = normalizedDob;
    }
    if (normalizedGender) {
      setFields.gender = normalizedGender;
    }
    const updateQuery = { $set: setFields };
    const unsetFields = {};
    if (clearGender) {
      unsetFields.gender = 1;
    }

    if (rollnumber !== undefined && rollnumber !== null && String(rollnumber).trim() !== "") {
      const numericRoll = Number(rollnumber);
      if (Number.isNaN(numericRoll)) {
        return res.status(400).json({ message: "Roll number must be numeric" });
      }
      setFields.rollnumber = numericRoll;
    } else {
      unsetFields.rollnumber = 1;
    }

    if (Object.keys(unsetFields).length > 0) {
      updateQuery.$unset = unsetFields;
    }

    const updated = await patientmodel
      .findByIdAndUpdate(req.user.id, updateQuery, { new: true })
      .select("-password");

    if (!updated) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(formatAuthUser(updated));
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
};

const ALLOWED_BUSY_MINUTES = [40, 35, 30, 25, 20, 15, 10];

const isTodayStatusUnavailableValid = (doctor, nowMs = Date.now()) => {
  if (doctor?.doctorStatus !== "unavailable") return false;
  const todayKey = getIstDateKey(nowMs);
  if (doctor.doctorUnavailableDate) {
    if (doctor.doctorUnavailableDate !== todayKey) return false;
    const toMin = toMinutesOfDay(doctor.doctorUnavailableTo);
    if (toMin !== null && toMin <= getIstMinutesOfDay(nowMs)) return false;
  }
  return true;
};

export const formatDoctorStatus = (doctor, nowMs = Date.now()) => {
  const rawStatus = doctor?.doctorStatus || "free";
  const effectiveRawStatus =
    rawStatus === "unavailable" && !isTodayStatusUnavailableValid(doctor, nowMs)
      ? "free"
      : rawStatus;

  return {
    status: effectiveRawStatus,
    busyMinutes:
      effectiveRawStatus === "busy" ? doctor?.doctorBusyMinutes ?? null : null,
    busyUntil:
      effectiveRawStatus === "busy" && doctor?.doctorBusyUntil
        ? doctor.doctorBusyUntil.toISOString()
        : null,
    unavailableDate:
      effectiveRawStatus === "unavailable"
        ? doctor?.doctorUnavailableDate ?? null
        : null,
    unavailableFrom:
      effectiveRawStatus === "unavailable"
        ? doctor?.doctorUnavailableFrom ?? null
        : null,
    unavailableTo:
      effectiveRawStatus === "unavailable"
        ? doctor?.doctorUnavailableTo ?? null
        : null,
    unavailabilities: normalizeAndPruneUnavailabilities(
      doctor?.doctorUnavailabilities || [],
      nowMs
    ),
    emergencyActive: Boolean(doctor?.emergencyActive),
    emergencyStartedAt:
      doctor?.emergencyActive && doctor?.emergencyStartedAt
        ? doctor.emergencyStartedAt.toISOString()
        : null,
    emergencyEndedAt: doctor?.emergencyEndedAt
      ? doctor.emergencyEndedAt.toISOString()
      : null,
  };
};

export const getDoctorStatus = async (req, res) => {
  try {
    const doctor = await patientmodel.findOne({ role: "doctor" });
    res.json(formatDoctorStatus(doctor));
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const updateDoctorStatus = async (req, res) => {
  try {
    if (req.user.role !== "doctor") {
      return res.status(403).json({ message: "Only doctors can update status" });
    }

    const { status, busyMinutes, unavailableDate, unavailableFrom, unavailableTo } = req.body;
    const validStatuses = ["free", "busy", "unavailable"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid status. Must be free, busy, or unavailable",
      });
    }

    const currentDoctor = await patientmodel.findById(req.user.id);
    if (!currentDoctor) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    const nowMs = Date.now();
    const todayKey = getIstDateKey(nowMs);
    const nowMin = getIstMinutesOfDay(nowMs);
    const currentPrunedUnavailabilities = normalizeAndPruneUnavailabilities(
      currentDoctor.doctorUnavailabilities || [],
      nowMs
    );

    const updateFields = {};

    if (status === "free") {
      const legacyDate = currentDoctor.doctorUnavailableDate || todayKey;
      const filteredUnavailabilities = currentPrunedUnavailabilities.filter((item) => {
        if (
          currentDoctor.doctorStatus === "unavailable" &&
          item.date === legacyDate &&
          item.from === currentDoctor.doctorUnavailableFrom &&
          item.to === currentDoctor.doctorUnavailableTo
        ) {
          return false;
        }
        if (item.date === todayKey) {
          const fromMin = toMinutesOfDay(item.from);
          const toMin = toMinutesOfDay(item.to);
          if (fromMin !== null && toMin !== null && fromMin <= nowMin && nowMin < toMin) {
            return false;
          }
        }
        return true;
      });

      updateFields.doctorStatus = "free";
      updateFields.doctorBusyMinutes = null;
      updateFields.doctorBusyUntil = null;
      updateFields.doctorUnavailableDate = null;
      updateFields.doctorUnavailableFrom = null;
      updateFields.doctorUnavailableTo = null;
      updateFields.doctorUnavailabilities = filteredUnavailabilities;
    }

    if (status === "busy") {
      const parsedMinutes = Number(busyMinutes);
      if (!ALLOWED_BUSY_MINUTES.includes(parsedMinutes)) {
        return res.status(400).json({
          message: "Please select a busy duration between 10 and 40 minutes (in 5-minute intervals)",
        });
      }
      const filteredUnavailabilities = currentPrunedUnavailabilities.filter((item) => {
        if (item.date === todayKey) {
          const fromMin = toMinutesOfDay(item.from);
          const toMin = toMinutesOfDay(item.to);
          if (fromMin !== null && toMin !== null && fromMin <= nowMin && nowMin < toMin) {
            return false;
          }
        }
        return true;
      });
      updateFields.doctorStatus = "busy";
      updateFields.doctorBusyMinutes = parsedMinutes;
      updateFields.doctorBusyUntil = new Date(nowMs + parsedMinutes * 60 * 1000);
      updateFields.doctorUnavailableDate = null;
      updateFields.doctorUnavailableFrom = null;
      updateFields.doctorUnavailableTo = null;
      updateFields.doctorUnavailabilities = filteredUnavailabilities;
    }

    if (status === "unavailable") {
      const targetDate =
        typeof unavailableDate === "string" && unavailableDate.trim()
          ? unavailableDate.trim()
          : todayKey;

      if (!isValidDateKey(targetDate)) {
        return res.status(400).json({
          message: "Please select a valid unavailability date",
        });
      }
      if (targetDate < todayKey) {
        return res.status(400).json({
          message: "Unavailability date cannot be in the past",
        });
      }

      const fromStr = typeof unavailableFrom === "string" ? unavailableFrom.trim() : "";
      const toStr = typeof unavailableTo === "string" ? unavailableTo.trim() : "";
      if (!TIME_24H_REGEX.test(fromStr) || !TIME_24H_REGEX.test(toStr)) {
        return res.status(400).json({
          message: "Please select a valid unavailability start and end time",
        });
      }
      if (toMinutesOfDay(toStr) <= toMinutesOfDay(fromStr)) {
        return res.status(400).json({
          message: "Unavailability end time must be after start time",
        });
      }
      if (targetDate === todayKey && toMinutesOfDay(toStr) <= nowMin) {
        return res.status(400).json({
          message:
            "Unavailability end time for today has already passed. Please choose a future time or an upcoming date.",
        });
      }

      const nextUnavailabilities = addUnavailabilityInterval(
        currentPrunedUnavailabilities,
        { date: targetDate, from: fromStr, to: toStr },
        nowMs
      );
      updateFields.doctorUnavailabilities = nextUnavailabilities;

      if (targetDate === todayKey) {
        updateFields.doctorStatus = "unavailable";
        updateFields.doctorBusyMinutes = null;
        updateFields.doctorBusyUntil = null;
        updateFields.doctorUnavailableDate = targetDate;
        updateFields.doctorUnavailableFrom = fromStr;
        updateFields.doctorUnavailableTo = toStr;
      } else if (
        currentDoctor.doctorStatus === "unavailable" &&
        !isTodayStatusUnavailableValid(currentDoctor, nowMs)
      ) {
        updateFields.doctorStatus = "free";
        updateFields.doctorUnavailableDate = null;
        updateFields.doctorUnavailableFrom = null;
        updateFields.doctorUnavailableTo = null;
      }
    }

    const updated = await patientmodel.findByIdAndUpdate(
      req.user.id,
      updateFields,
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    const statusPayload = formatDoctorStatus(updated, nowMs);
    const io = req.app.get("io");
    if (io) {
      io.emit("doctorStatusChanged", statusPayload);
    }

    res.json(statusPayload);
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

export const removeDoctorUnavailability = async (req, res) => {
  try {
    if (req.user.role !== "doctor") {
      return res.status(403).json({ message: "Only doctors can update status" });
    }

    const { id } = req.params;
    const doctor = await patientmodel.findById(req.user.id);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    const list = Array.isArray(doctor.doctorUnavailabilities)
      ? doctor.doctorUnavailabilities
      : [];
    const target = list.find((entry) => String(entry._id) === String(id));
    if (!target) {
      return res.status(404).json({ message: "Scheduled unavailability not found" });
    }

    const nowMs = Date.now();
    const todayKey = getIstDateKey(nowMs);
    const remaining = normalizeAndPruneUnavailabilities(
      list.filter((entry) => String(entry._id) !== String(id)),
      nowMs
    );

    const updateFields = {
      doctorUnavailabilities: remaining,
    };

    const activeDate = doctor.doctorUnavailableDate || todayKey;
    if (
      doctor.doctorStatus === "unavailable" &&
      activeDate === target.date &&
      doctor.doctorUnavailableFrom === target.from &&
      doctor.doctorUnavailableTo === target.to
    ) {
      updateFields.doctorStatus = "free";
      updateFields.doctorUnavailableDate = null;
      updateFields.doctorUnavailableFrom = null;
      updateFields.doctorUnavailableTo = null;
    }

    const updated = await patientmodel.findByIdAndUpdate(
      req.user.id,
      updateFields,
      { new: true }
    );

    const statusPayload = formatDoctorStatus(updated, nowMs);
    const io = req.app.get("io");
    if (io) {
      io.emit("doctorStatusChanged", statusPayload);
    }

    res.json(statusPayload);
  } catch (error) {
    res.status(500).json({ message: error.message || "Server error" });
  }
};

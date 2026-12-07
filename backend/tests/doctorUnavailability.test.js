import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { patientmodel } from "../models/patientmodel.js";
import { appoitmentmodel } from "../models/appoitments.js";
import {
  formatDoctorStatus,
  removeDoctorUnavailability,
  updateDoctorStatus,
} from "../controllers/authController.js";
import { createAppointment } from "../controllers/appointmentController.js";
import {
  addUnavailabilityInterval,
  findDoctorUnavailabilityConflict,
  normalizeAndPruneUnavailabilities,
} from "../utils/doctorUnavailability.js";
import { getIstDateKey } from "../utils/emergencySchedule.js";
import {
  findOverlappingUnavailability,
  formatDoctorStatusBannerText,
  getEffectiveDoctorStatus,
  getUnavailabilitiesForDate,
  getUpcomingUnavailabilities,
  isDateFullyUnavailable,
} from "../../frontend/src/utils/doctorStatus.js";

const createRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

const getFutureWeekdayDateKey = (daysAhead = 3) => {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  while (new Date(`${getIstDateKey(dt)}T12:00:00+05:30`).getUTCDay() === 0) {
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return getIstDateKey(dt);
};

test("addUnavailabilityInterval merges overlapping/adjacent intervals and prunes past entries", () => {
  const nowMs = new Date("2026-12-06T10:30:00+05:30").getTime();
  const existing = [
    { _id: "old", date: "2026-12-05", from: "10:00", to: "11:00" }, // past day
    { _id: "elapsed-today", date: "2026-12-06", from: "09:00", to: "10:15" }, // elapsed today
    { _id: "d1", date: "2026-12-08", from: "10:00", to: "11:00" },
    { _id: "d2", date: "2026-12-08", from: "12:00", to: "13:00" },
  ];

  const pruned = normalizeAndPruneUnavailabilities(existing, nowMs);
  assert.equal(pruned.length, 2);
  assert.deepEqual(
    pruned.map((e) => ({ date: e.date, from: e.from, to: e.to })),
    [
      { date: "2026-12-08", from: "10:00", to: "11:00" },
      { date: "2026-12-08", from: "12:00", to: "13:00" },
    ]
  );

  const merged = addUnavailabilityInterval(
    existing,
    { date: "2026-12-08", from: "10:45", to: "12:00" },
    nowMs
  );
  assert.deepEqual(merged, [
    { date: "2026-12-08", from: "10:00", to: "13:00" },
  ]);
});

test("updateDoctorStatus schedules upcoming date without marking doctor unavailable today and preserves it when switching to free", async (t) => {
  const origFindById = patientmodel.findById;
  const origFindByIdAndUpdate = patientmodel.findByIdAndUpdate;
  t.after(() => {
    patientmodel.findById = origFindById;
    patientmodel.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  const doctorId = new mongoose.Types.ObjectId();
  const futureDate = getFutureWeekdayDateKey(4);
  const emitted = [];
  const ioMock = { emit: (event, payload) => emitted.push({ event, payload }) };

  let storedDoctor = {
    _id: doctorId,
    role: "doctor",
    doctorStatus: "free",
    doctorBusyMinutes: null,
    doctorBusyUntil: null,
    doctorUnavailableDate: null,
    doctorUnavailableFrom: null,
    doctorUnavailableTo: null,
    doctorUnavailabilities: [],
    emergencyActive: false,
    emergencyStartedAt: null,
    emergencyEndedAt: null,
  };

  patientmodel.findById = async () => storedDoctor;
  patientmodel.findByIdAndUpdate = async (_id, updateFields) => {
    storedDoctor = {
      ...storedDoctor,
      ...updateFields,
      doctorUnavailabilities: (updateFields.doctorUnavailabilities || storedDoctor.doctorUnavailabilities).map(
        (item) => ({
          _id: item._id || new mongoose.Types.ObjectId(),
          ...item,
        })
      ),
    };
    return storedDoctor;
  };

  // Schedule unavailability for an upcoming date while doctor is free today
  const scheduleRes = createRes();
  await updateDoctorStatus(
    {
      user: { id: String(doctorId), role: "doctor" },
      body: {
        status: "unavailable",
        unavailableDate: futureDate,
        unavailableFrom: "10:00",
        unavailableTo: "12:00",
      },
      app: { get: (k) => (k === "io" ? ioMock : null) },
    },
    scheduleRes
  );

  assert.equal(scheduleRes.statusCode, 200);
  assert.equal(scheduleRes.body.status, "free");
  assert.equal(scheduleRes.body.unavailabilities.length, 1);
  assert.equal(scheduleRes.body.unavailabilities[0].date, futureDate);
  assert.equal(scheduleRes.body.unavailabilities[0].from, "10:00");
  assert.equal(scheduleRes.body.unavailabilities[0].to, "12:00");
  assert.equal(emitted.length, 1);

  // Reject past date
  const pastRes = createRes();
  await updateDoctorStatus(
    {
      user: { id: String(doctorId), role: "doctor" },
      body: {
        status: "unavailable",
        unavailableDate: "2020-01-01",
        unavailableFrom: "10:00",
        unavailableTo: "11:00",
      },
      app: { get: () => null },
    },
    pastRes
  );
  assert.equal(pastRes.statusCode, 400);

  // Switching live status to free preserves upcoming-date unavailability
  const freeRes = createRes();
  await updateDoctorStatus(
    {
      user: { id: String(doctorId), role: "doctor" },
      body: { status: "free" },
      app: { get: () => null },
    },
    freeRes
  );
  assert.equal(freeRes.statusCode, 200);
  assert.equal(freeRes.body.unavailabilities.length, 1);
  assert.equal(freeRes.body.unavailabilities[0].date, futureDate);

  // Remove scheduled unavailability by ID
  const unavailId = freeRes.body.unavailabilities[0]._id;
  const removeRes = createRes();
  await removeDoctorUnavailability(
    {
      user: { id: String(doctorId), role: "doctor" },
      params: { id: unavailId },
      app: { get: (k) => (k === "io" ? ioMock : null) },
    },
    removeRes
  );
  assert.equal(removeRes.statusCode, 200);
  assert.equal(removeRes.body.unavailabilities.length, 0);
});

test("createAppointment blocks patient from booking during doctor unavailability on upcoming dates and allows non-overlapping slots", async (t) => {
  const origFindOneApt = appoitmentmodel.findOne;
  const origFindApt = appoitmentmodel.find;
  const origCreateApt = appoitmentmodel.create;
  const origFindOnePatient = patientmodel.findOne;

  t.after(() => {
    appoitmentmodel.findOne = origFindOneApt;
    appoitmentmodel.find = origFindApt;
    appoitmentmodel.create = origCreateApt;
    patientmodel.findOne = origFindOnePatient;
  });

  const unavailableDate = getFutureWeekdayDateKey(5);
  const doctorState = {
    doctorStatus: "free",
    doctorUnavailableDate: null,
    doctorUnavailableFrom: null,
    doctorUnavailableTo: null,
    doctorUnavailabilities: [
      { date: unavailableDate, from: "10:00", to: "11:30" },
    ],
    emergencyActive: false,
    emergencyStartedAt: null,
    emergencyEndedAt: null,
  };

  patientmodel.findOne = () => ({ select: async () => doctorState });
  appoitmentmodel.find = () => ({ select: async () => [] });
  appoitmentmodel.findOne = async () => null;
  appoitmentmodel.create = async (data) => ({
    _id: new mongoose.Types.ObjectId(),
    ...data,
    populate: async () => ({
      _id: new mongoose.Types.ObjectId(),
      ...data,
      patient: { _id: new mongoose.Types.ObjectId(), patientname: "Asha", contact: 9876543210 },
    }),
  });

  const patientId = new mongoose.Types.ObjectId().toString();

  // Exact start inside unavailability (10:00 - 10:10) -> blocked (409)
  const blockedRes1 = createRes();
  await createAppointment(
    {
      user: { id: patientId, role: "patient" },
      body: {
        appointmentStart: new Date(`${unavailableDate}T10:00:00+05:30`).toISOString(),
        disease: "Tooth Pain",
      },
      app: { get: () => null },
    },
    blockedRes1
  );
  assert.equal(blockedRes1.statusCode, 409);
  assert.match(blockedRes1.body.message, /unavailable/i);

  // Partial overlap before start (09:55 - 10:05) -> blocked (409)
  const blockedRes2 = createRes();
  await createAppointment(
    {
      user: { id: patientId, role: "patient" },
      body: {
        appointmentStart: new Date(`${unavailableDate}T09:55:00+05:30`).toISOString(),
        disease: "Tooth Pain",
      },
      app: { get: () => null },
    },
    blockedRes2
  );
  assert.equal(blockedRes2.statusCode, 409);

  // Partial overlap at end (11:25 - 11:35) -> blocked (409)
  const blockedRes3 = createRes();
  await createAppointment(
    {
      user: { id: patientId, role: "patient" },
      body: {
        appointmentStart: new Date(`${unavailableDate}T11:25:00+05:30`).toISOString(),
        disease: "Tooth Pain",
      },
      app: { get: () => null },
    },
    blockedRes3
  );
  assert.equal(blockedRes3.statusCode, 409);

  // Boundary slot ending right at 10:00 (09:50 - 10:00) -> allowed (201)
  const allowedBefore = createRes();
  await createAppointment(
    {
      user: { id: patientId, role: "patient" },
      body: {
        appointmentStart: new Date(`${unavailableDate}T09:50:00+05:30`).toISOString(),
        disease: "Tooth Pain",
      },
      app: { get: () => null },
    },
    allowedBefore
  );
  assert.equal(allowedBefore.statusCode, 201);

  // Boundary slot starting right at 11:30 (11:30 - 11:40) -> allowed (201)
  const allowedAfter = createRes();
  await createAppointment(
    {
      user: { id: patientId, role: "patient" },
      body: {
        appointmentStart: new Date(`${unavailableDate}T11:30:00+05:30`).toISOString(),
        disease: "Tooth Pain",
      },
      app: { get: () => null },
    },
    allowedAfter
  );
  assert.equal(allowedAfter.statusCode, 201);
});

test("findDoctorUnavailabilityConflict and frontend doctorStatus helpers handle full-day & multi-date unavailability", () => {
  const nowMs = new Date("2026-12-07T09:30:00+05:30").getTime(); // Monday
  const statusInfo = {
    status: "free",
    unavailabilities: [
      { _id: "1", date: "2026-12-07", from: "11:00", to: "12:00" },
      { _id: "2", date: "2026-12-09", from: "09:00", to: "13:00" },
    ],
  };

  // At 9:30 AM on Dec 7, doctor is free right now, but 11:00-12:00 is blocked
  assert.equal(getEffectiveDoctorStatus(statusInfo, nowMs), "free");
  assert.equal(formatDoctorStatusBannerText(statusInfo, nowMs), "Free — Available right now");

  // At 11:15 AM on Dec 7, doctor is effectively unavailable
  const duringMs = new Date("2026-12-07T11:15:00+05:30").getTime();
  assert.equal(getEffectiveDoctorStatus(statusInfo, duringMs), "unavailable");
  assert.equal(
    formatDoctorStatusBannerText(statusInfo, duringMs),
    "Unavailable — Not available from 11:00 AM to 12:00 PM"
  );

  // Upcoming list includes both Dec 7 and Dec 9 at 9:30 AM
  assert.equal(getUpcomingUnavailabilities(statusInfo, nowMs).length, 2);

  // Dec 7 partial day is NOT fully unavailable, Dec 9 (09:00-13:00) IS fully unavailable
  assert.equal(isDateFullyUnavailable(statusInfo, "2026-12-07", 10, nowMs), false);
  assert.equal(isDateFullyUnavailable(statusInfo, "2026-12-09", 10, nowMs), true);

  // Overlap checks
  assert.ok(findOverlappingUnavailability(statusInfo, "2026-12-07", 11 * 60, 11 * 60 + 10, nowMs));
  assert.equal(findOverlappingUnavailability(statusInfo, "2026-12-07", 10 * 60, 10 * 60 + 10, nowMs), null);
  assert.equal(getUnavailabilitiesForDate(statusInfo, "2026-12-09", nowMs).length, 1);

  // Backend conflict helper also respects legacy today status
  const legacyConflict = findDoctorUnavailabilityConflict(
    {
      doctorStatus: "unavailable",
      doctorUnavailableFrom: "10:00",
      doctorUnavailableTo: "11:00",
    },
    "2026-12-07T10:10:00+05:30",
    10,
    nowMs
  );
  assert.ok(legacyConflict);

  // formatDoctorStatus hides stale previous-day unavailable status
  const formattedStale = formatDoctorStatus(
    {
      doctorStatus: "unavailable",
      doctorUnavailableDate: "2026-12-05",
      doctorUnavailableFrom: "10:00",
      doctorUnavailableTo: "12:00",
      doctorUnavailabilities: [{ date: "2026-12-09", from: "09:00", to: "13:00" }],
    },
    nowMs
  );
  assert.equal(formattedStale.status, "free");
  assert.equal(formattedStale.unavailabilities.length, 1);
});

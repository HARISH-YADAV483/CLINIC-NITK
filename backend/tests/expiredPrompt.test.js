import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { appoitmentmodel } from "../models/appoitments.js";
import { patientmodel } from "../models/patientmodel.js";
import { updateAppointmentStatus } from "../controllers/appointmentController.js";
import { getLatestExpiredPromptAppointment } from "../../frontend/src/utils/expiredAppointment.js";

const createRes = () => ({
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
});

test("appointment schema defaults expiredPromptDismissed to false", () => {
  const apt = new appoitmentmodel({
    patient: new mongoose.Types.ObjectId(),
    appointmentStart: new Date("2026-12-05T04:30:00.000Z"),
    appointmentEnd: new Date("2026-12-05T04:40:00.000Z"),
  });
  assert.equal(apt.expiredPromptDismissed, false);
});

test("updateAppointmentStatus lets owning patient dismiss an expired appointment while keeping status expired", async (t) => {
  const patientId = new mongoose.Types.ObjectId();
  const aptId = new mongoose.Types.ObjectId();

  const origFindById = appoitmentmodel.findById;
  const origFindByIdAndUpdate = appoitmentmodel.findByIdAndUpdate;

  t.after(() => {
    appoitmentmodel.findById = origFindById;
    appoitmentmodel.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  appoitmentmodel.findById = async () => ({
    _id: aptId,
    patient: patientId,
    status: "expired",
    appointmentStart: new Date("2026-12-05T04:00:00.000Z"),
    appointmentEnd: new Date("2026-12-05T04:10:00.000Z"),
    expiredPromptDismissed: false,
  });

  let capturedUpdate = null;
  const emitted = [];
  appoitmentmodel.findByIdAndUpdate = (_id, update) => {
    capturedUpdate = update;
    return {
      populate: async () => ({
        _id: aptId,
        patient: { _id: patientId, patientname: "Riya" },
        status: update.status,
        expiredPromptDismissed: update.expiredPromptDismissed,
      }),
    };
  };

  const req = {
    params: { id: String(aptId) },
    body: { status: "expired", expiredPromptDismissed: true },
    user: { id: String(patientId), role: "patient" },
    app: {
      get: (key) =>
        key === "io"
          ? { emit: (event, payload) => emitted.push({ event, payload }) }
          : null,
    },
  };
  const res = createRes();

  await updateAppointmentStatus(req, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(capturedUpdate, {
    status: "expired",
    expiredPromptDismissed: true,
  });
  assert.equal(res.body.status, "expired");
  assert.equal(res.body.expiredPromptDismissed, true);
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].event, "appointmentUpdated");
});

test("updateAppointmentStatus marks expiredPromptDismissed true when patient completes an expired appointment", async (t) => {
  const patientId = new mongoose.Types.ObjectId();
  const aptId = new mongoose.Types.ObjectId();

  const origFindById = appoitmentmodel.findById;
  const origFindByIdAndUpdate = appoitmentmodel.findByIdAndUpdate;

  t.after(() => {
    appoitmentmodel.findById = origFindById;
    appoitmentmodel.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  appoitmentmodel.findById = async () => ({
    _id: aptId,
    patient: patientId,
    status: "expired",
    appointmentStart: new Date("2026-12-05T04:00:00.000Z"),
    appointmentEnd: new Date("2026-12-05T04:10:00.000Z"),
    expiredPromptDismissed: false,
  });

  let capturedUpdate = null;
  appoitmentmodel.findByIdAndUpdate = (_id, update) => {
    capturedUpdate = update;
    return {
      populate: async () => ({
        _id: aptId,
        patient: { _id: patientId },
        ...update,
      }),
    };
  };

  const req = {
    params: { id: String(aptId) },
    body: { status: "completed" },
    user: { id: String(patientId), role: "patient" },
    app: { get: () => null },
  };
  const res = createRes();

  await updateAppointmentStatus(req, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(capturedUpdate, {
    status: "completed",
    expiredPromptDismissed: true,
  });
});

test("updateAppointmentStatus rejects patient trying to set future appointment to expired", async (t) => {
  const patientId = new mongoose.Types.ObjectId();
  const aptId = new mongoose.Types.ObjectId();

  const origFindById = appoitmentmodel.findById;
  t.after(() => {
    appoitmentmodel.findById = origFindById;
  });

  appoitmentmodel.findById = async () => ({
    _id: aptId,
    patient: patientId,
    status: "scheduled",
    appointmentStart: new Date(Date.now() + 60 * 60 * 1000),
    appointmentEnd: new Date(Date.now() + 70 * 60 * 1000),
  });

  const req = {
    params: { id: String(aptId) },
    body: { status: "expired", expiredPromptDismissed: true },
    user: { id: String(patientId), role: "patient" },
    app: { get: () => null },
  };
  const res = createRes();

  await updateAppointmentStatus(req, res);

  assert.equal(res.statusCode, 403);
});

test("updateAppointmentStatus rejects non-owner patient with different contact", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const aptId = new mongoose.Types.ObjectId();

  const origFindById = appoitmentmodel.findById;
  const origPatientFindById = patientmodel.findById;
  t.after(() => {
    appoitmentmodel.findById = origFindById;
    patientmodel.findById = origPatientFindById;
  });

  appoitmentmodel.findById = async () => ({
    _id: aptId,
    patient: ownerId,
    status: "expired",
    appointmentStart: new Date("2026-12-05T04:00:00.000Z"),
    appointmentEnd: new Date("2026-12-05T04:10:00.000Z"),
  });

  patientmodel.findById = (id) => ({
    select: async () => ({
      _id: id,
      contact: String(id) === String(ownerId) ? 9999999999 : 8888888888,
    }),
  });

  const req = {
    params: { id: String(aptId) },
    body: { status: "expired", expiredPromptDismissed: true },
    user: { id: String(otherId), role: "patient" },
    app: { get: () => null },
  };
  const res = createRes();

  await updateAppointmentStatus(req, res);

  assert.equal(res.statusCode, 403);
});

test("getLatestExpiredPromptAppointment selects only latest expired and suppresses once dismissed", () => {
  const nowMs = new Date("2026-12-05T12:00:00+05:30").getTime();

  const olderExpired = {
    _id: "apt-old",
    status: "expired",
    appointmentStart: "2026-12-04T09:00:00+05:30",
    appointmentEnd: "2026-12-04T09:10:00+05:30",
    expiredPromptDismissed: false,
  };
  const latestExpired = {
    _id: "apt-latest",
    status: "expired",
    appointmentStart: "2026-12-05T10:00:00+05:30",
    appointmentEnd: "2026-12-05T10:10:00+05:30",
    expiredPromptDismissed: false,
  };
  const upcoming = {
    _id: "apt-future",
    status: "scheduled",
    appointmentStart: "2026-12-05T12:30:00+05:30",
    appointmentEnd: "2026-12-05T12:40:00+05:30",
    expiredPromptDismissed: false,
  };

  const picked = getLatestExpiredPromptAppointment(
    [olderExpired, upcoming, latestExpired],
    null,
    nowMs
  );
  assert.equal(picked?._id, "apt-latest");

  // Once dismissed ("Unable to Visit"), returns null and does NOT fall back to olderExpired
  const afterDismiss = getLatestExpiredPromptAppointment(
    [olderExpired, upcoming, { ...latestExpired, expiredPromptDismissed: true }],
    null,
    nowMs
  );
  assert.equal(afterDismiss, null);

  // When a newer appointment later expires, prompt appears for that new appointment
  const laterMs = new Date("2026-12-05T12:45:00+05:30").getTime();
  const pickedNew = getLatestExpiredPromptAppointment(
    [olderExpired, upcoming, { ...latestExpired, expiredPromptDismissed: true }],
    null,
    laterMs
  );
  assert.equal(pickedNew?._id, "apt-future");
});

test("getLatestExpiredPromptAppointment does not expire slots paused by an active emergency", () => {
  const emergency = {
    emergencyActive: true,
    emergencyStartedAt: "2026-12-05T10:05:00+05:30",
  };
  const pausedApt = {
    _id: "apt-paused",
    status: "scheduled",
    appointmentStart: "2026-12-05T10:05:00+05:30",
    appointmentEnd: "2026-12-05T10:15:00+05:30",
    emergencyPausedBaseStart: "2026-12-05T10:05:00+05:30",
    emergencyPausedBaseEnd: "2026-12-05T10:15:00+05:30",
    expiredPromptDismissed: false,
  };

  const result = getLatestExpiredPromptAppointment(
    [pausedApt],
    emergency,
    new Date("2026-12-05T10:20:00+05:30").getTime()
  );
  assert.equal(result, null);
});

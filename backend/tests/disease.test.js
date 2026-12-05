import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { appoitmentmodel } from "../models/appoitments.js";
import { patientmodel } from "../models/patientmodel.js";
import {
  createAppointment,
  getAllAppointments,
} from "../controllers/appointmentController.js";
import {
  DISEASE_OPTIONS,
  resolveDiseaseValue,
} from "../../frontend/src/utils/disease.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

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

const getNextWeekday10AmIstIso = () => {
  const now = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  while (now.getUTCDay() === 0) {
    now.setUTCDate(now.getUTCDate() + 1);
  }
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}T10:00:00+05:30`;
};

test("appointment schema supports trimmed disease field and defaults to empty string", () => {
  const withoutDisease = new appoitmentmodel({
    patient: new mongoose.Types.ObjectId(),
    appointmentStart: new Date("2026-12-07T04:30:00.000Z"),
    appointmentEnd: new Date("2026-12-07T04:40:00.000Z"),
  });
  assert.equal(withoutDisease.disease, "");

  const withDisease = new appoitmentmodel({
    patient: new mongoose.Types.ObjectId(),
    appointmentStart: new Date("2026-12-07T04:30:00.000Z"),
    appointmentEnd: new Date("2026-12-07T04:40:00.000Z"),
    disease: "  Tooth Pain  ",
  });
  assert.equal(withDisease.disease, "Tooth Pain");
});

test("resolveDiseaseValue resolves preset options and custom other text", () => {
  assert.equal(DISEASE_OPTIONS.length, 7);
  assert.equal(resolveDiseaseValue("Tooth Pain", ""), "Tooth Pain");
  assert.equal(resolveDiseaseValue("other", "  Swollen molar  "), "Swollen molar");
  assert.equal(resolveDiseaseValue("other", "   "), "");
  assert.equal(resolveDiseaseValue("", "ignored"), "");
});

test("createAppointment rejects empty disease for patient and stores trimmed disease while stripping it from public socket broadcast", async (t) => {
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

  patientmodel.findOne = () => ({ select: async () => null });
  appoitmentmodel.find = () => ({ select: async () => [] });

  const startIso = getNextWeekday10AmIstIso();

  const missingRes = createRes();
  await createAppointment(
    {
      user: { id: new mongoose.Types.ObjectId().toString(), role: "patient" },
      body: { appointmentStart: startIso, disease: "   " },
      app: { get: () => null },
    },
    missingRes
  );
  assert.equal(missingRes.statusCode, 400);

  let createdPayload = null;
  const emitted = [];
  const patientId = new mongoose.Types.ObjectId();

  appoitmentmodel.findOne = async () => null;
  appoitmentmodel.create = async (data) => {
    createdPayload = data;
    return {
      _id: new mongoose.Types.ObjectId(),
      ...data,
      populate: async () => ({
        _id: new mongoose.Types.ObjectId(),
        ...data,
        patient: { _id: patientId, patientname: "Riya", contact: 9876543210 },
      }),
    };
  };

  const validRes = createRes();
  await createAppointment(
    {
      user: { id: String(patientId), role: "patient" },
      body: { appointmentStart: startIso, disease: "  Bleeding Gums  " },
      app: {
        get: (key) =>
          key === "io"
            ? { emit: (event, payload) => emitted.push({ event, payload }) }
            : null,
      },
    },
    validRes
  );

  assert.equal(validRes.statusCode, 201);
  assert.equal(createdPayload.disease, "Bleeding Gums");
  assert.equal(validRes.body.disease, "Bleeding Gums");
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].event, "newAppointment");
  assert.equal(Object.hasOwn(emitted[0].payload, "disease"), false);
});

test("getAllAppointments hides disease on public requests, shows own disease to patient, and shows all to doctor", async (t) => {
  const origFindOnePatient = patientmodel.findOne;
  const origFindByIdPatient = patientmodel.findById;
  const origFindPatient = patientmodel.find;
  const origFindApt = appoitmentmodel.find;

  t.after(() => {
    patientmodel.findOne = origFindOnePatient;
    patientmodel.findById = origFindByIdPatient;
    patientmodel.find = origFindPatient;
    appoitmentmodel.find = origFindApt;
  });

  const patientA = new mongoose.Types.ObjectId();
  const patientB = new mongoose.Types.ObjectId();
  const sampleAppointments = [
    {
      _id: new mongoose.Types.ObjectId(),
      patient: { _id: patientA, patientname: "Aarav", contact: 9999999999 },
      disease: "Tooth Pain",
      status: "scheduled",
      appointmentStart: new Date("2026-12-07T04:30:00.000Z"),
      appointmentEnd: new Date("2026-12-07T04:40:00.000Z"),
    },
    {
      _id: new mongoose.Types.ObjectId(),
      patient: { _id: patientB, patientname: "Meera", contact: 8888888888 },
      disease: "Cavity",
      status: "scheduled",
      appointmentStart: new Date("2026-12-07T04:45:00.000Z"),
      appointmentEnd: new Date("2026-12-07T04:55:00.000Z"),
    },
  ];

  patientmodel.findOne = () => ({ select: async () => null });
  patientmodel.findById = (id) => ({
    select: async () => ({
      _id: id,
      contact: String(id) === String(patientA) ? 9999999999 : 8888888888,
    }),
  });
  patientmodel.find = () => ({
    select: async () => [{ _id: patientA }],
  });

  const setupAptFind = () => {
    let call = 0;
    appoitmentmodel.find = () => {
      call += 1;
      if (call === 1) {
        return { select: async () => [] };
      }
      return {
        populate: () => ({
          sort: async () => sampleAppointments.map((a) => ({ ...a })),
        }),
      };
    };
  };

  // 1. Public request (no token)
  setupAptFind();
  const publicRes = createRes();
  await getAllAppointments({ headers: {}, app: { get: () => null } }, publicRes);
  assert.equal(publicRes.statusCode, 200);
  assert.equal(Object.hasOwn(publicRes.body[0], "disease"), false);
  assert.equal(Object.hasOwn(publicRes.body[1], "disease"), false);

  // 2. Patient A request (sees own disease only)
  setupAptFind();
  const patientToken = jwt.sign(
    { id: String(patientA), role: "patient" },
    process.env.JWT_SECRET
  );
  const patientRes = createRes();
  await getAllAppointments(
    {
      headers: { authorization: `Bearer ${patientToken}` },
      app: { get: () => null },
    },
    patientRes
  );
  assert.equal(patientRes.statusCode, 200);
  assert.equal(patientRes.body[0].disease, "Tooth Pain");
  assert.equal(Object.hasOwn(patientRes.body[1], "disease"), false);

  // 3. Doctor request (sees all diseases)
  setupAptFind();
  const doctorToken = jwt.sign(
    { id: new mongoose.Types.ObjectId().toString(), role: "doctor" },
    process.env.JWT_SECRET
  );
  const doctorRes = createRes();
  await getAllAppointments(
    {
      headers: { authorization: `Bearer ${doctorToken}` },
      app: { get: () => null },
    },
    doctorRes
  );
  assert.equal(doctorRes.statusCode, 200);
  assert.equal(doctorRes.body[0].disease, "Tooth Pain");
  assert.equal(doctorRes.body[1].disease, "Cavity");
});

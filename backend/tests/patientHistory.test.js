import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { getPatientHistory } from "../controllers/appointmentController.js";
import { appoitmentmodel } from "../models/appoitments.js";
import { patientmodel } from "../models/patientmodel.js";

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

const createReq = ({
  role = "doctor",
  patientId = new mongoose.Types.ObjectId().toString(),
} = {}) => ({
  user: { id: "doc-1", role },
  params: { patientId },
  app: { get: () => null },
});

test("getPatientHistory rejects non-doctor users with 403", async () => {
  const req = createReq({ role: "patient" });
  const res = createRes();

  await getPatientHistory(req, res);

  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { message: "Only doctors can view patient history" });
});

test("getPatientHistory rejects invalid patientId with 400", async () => {
  const req = createReq({ role: "doctor", patientId: "not-a-valid-id" });
  const res = createRes();

  await getPatientHistory(req, res);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { message: "Invalid patient ID" });
});

test("getPatientHistory returns 404 when patient is not found", async (t) => {
  const origFindOnePatient = patientmodel.findOne;
  const origFindByIdPatient = patientmodel.findById;
  const origFindAppointment = appoitmentmodel.find;

  t.after(() => {
    patientmodel.findOne = origFindOnePatient;
    patientmodel.findById = origFindByIdPatient;
    appoitmentmodel.find = origFindAppointment;
  });

  patientmodel.findOne = () => ({ select: async () => null });
  patientmodel.findById = () => ({ select: async () => null });
  appoitmentmodel.find = () => ({ select: async () => [] });

  const req = createReq({ role: "doctor" });
  const res = createRes();

  await getPatientHistory(req, res);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { message: "Patient not found" });
});

test("getPatientHistory fetches non-cancelled appointments by direct patientId", async (t) => {
  const patientId = new mongoose.Types.ObjectId();
  const samplePatient = {
    _id: patientId,
    patientname: "Aarav Sharma",
    gender: "male",
    contact: 9876543210,
    dob: "15082002",
    rollnumber: 12113045,
  };
  const completedAppointment = {
    _id: new mongoose.Types.ObjectId(),
    patient: samplePatient,
    status: "completed",
    appointmentStart: "2026-11-20T04:30:00.000Z",
    appointmentEnd: "2026-11-20T04:40:00.000Z",
  };
  const cancelledAppointment = {
    _id: new mongoose.Types.ObjectId(),
    patient: samplePatient,
    status: "cancelled",
    appointmentStart: "2026-11-10T05:00:00.000Z",
    appointmentEnd: "2026-11-10T05:10:00.000Z",
  };
  const sampleHistory = [completedAppointment, cancelledAppointment];

  const origFindOnePatient = patientmodel.findOne;
  const origFindByIdPatient = patientmodel.findById;
  const origFindAppointment = appoitmentmodel.find;

  t.after(() => {
    patientmodel.findOne = origFindOnePatient;
    patientmodel.findById = origFindByIdPatient;
    appoitmentmodel.find = origFindAppointment;
  });

  patientmodel.findOne = () => ({ select: async () => null });
  patientmodel.findById = (id) => ({
    select: async () => (String(id) === String(patientId) ? samplePatient : null),
  });

  let findCall = 0;
  appoitmentmodel.find = (query) => {
    findCall += 1;
    if (findCall === 1) {
      return { select: async () => [] };
    }
    assert.equal(String(query.patient), String(patientId));
    assert.deepEqual(query.status, { $ne: "cancelled" });
    return {
      populate: () => ({
        sort: async (sortObj) => {
          assert.deepEqual(sortObj, { appointmentStart: -1 });
          return sampleHistory;
        },
      }),
    };
  };

  const req = createReq({ role: "doctor", patientId: String(patientId) });
  const res = createRes();

  await getPatientHistory(req, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.patient, samplePatient);
  assert.deepEqual(res.body.appointments, [completedAppointment]);
});

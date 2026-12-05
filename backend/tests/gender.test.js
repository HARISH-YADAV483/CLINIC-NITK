import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { patientmodel } from "../models/patientmodel.js";
import { appoitmentmodel } from "../models/appoitments.js";
import { register, updateMe, normalizeGender } from "../controllers/authController.js";
import { getAllAppointments } from "../controllers/appointmentController.js";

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

test("normalizeGender accepts male/female/other case-insensitively and rejects invalid", () => {
  assert.equal(normalizeGender("Male"), "male");
  assert.equal(normalizeGender(" FEMALE "), "female");
  assert.equal(normalizeGender("other"), "other");
  assert.equal(normalizeGender("unknown"), null);
  assert.equal(normalizeGender(""), null);
});

test("patientmodel requires gender for patients but not for doctors", () => {
  const missingPatient = new patientmodel({
    patientname: "Riya",
    role: "patient",
    contact: 9876543210,
    dob: "01012000",
  });
  const missingErr = missingPatient.validateSync();
  assert.ok(missingErr?.errors?.gender);

  const validPatient = new patientmodel({
    patientname: "Riya",
    gender: "female",
    role: "patient",
    contact: 9876543210,
    dob: "01012000",
  });
  assert.equal(validPatient.validateSync(), undefined);

  const validDoctor = new patientmodel({
    patientname: "doctor",
    role: "doctor",
    contact: 1234567890,
    password: "hashed-password",
  });
  assert.equal(validDoctor.validateSync(), undefined);
});

test("register rejects missing or invalid gender and stores normalized gender", async (t) => {
  const origFindOne = patientmodel.findOne;
  const origCreate = patientmodel.create;

  t.after(() => {
    patientmodel.findOne = origFindOne;
    patientmodel.create = origCreate;
  });

  const resMissing = createRes();
  await register(
    {
      body: {
        username: "Neha",
        contact: 9876543211,
        dob: "12/05/2001",
      },
    },
    resMissing
  );
  assert.equal(resMissing.statusCode, 400);

  const resInvalid = createRes();
  await register(
    {
      body: {
        username: "Neha",
        gender: "invalid",
        contact: 9876543211,
        dob: "12/05/2001",
      },
    },
    resInvalid
  );
  assert.equal(resInvalid.statusCode, 400);

  let createdPayload = null;
  patientmodel.findOne = async () => null;
  patientmodel.create = async (data) => {
    createdPayload = data;
    return {
      _id: new mongoose.Types.ObjectId(),
      ...data,
    };
  };

  const resValid = createRes();
  await register(
    {
      body: {
        username: "Neha",
        gender: "Female",
        contact: 9876543211,
        dob: "12/05/2001",
      },
    },
    resValid
  );
  assert.equal(resValid.statusCode, 201);
  assert.equal(createdPayload.gender, "female");
  assert.equal(resValid.body.gender, "female");
});

test("updateMe validates and updates patient gender", async (t) => {
  const origFindOne = patientmodel.findOne;
  const origFindByIdAndUpdate = patientmodel.findByIdAndUpdate;

  t.after(() => {
    patientmodel.findOne = origFindOne;
    patientmodel.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  const resInvalid = createRes();
  await updateMe(
    {
      user: { id: "u1", role: "patient" },
      body: { username: "Neha", contact: 9876543211, gender: "" },
    },
    resInvalid
  );
  assert.equal(resInvalid.statusCode, 400);

  let updateQueryCaptured = null;
  patientmodel.findOne = async () => null;
  patientmodel.findByIdAndUpdate = (_id, updateQuery) => {
    updateQueryCaptured = updateQuery;
    return {
      select: async () => ({
        _id: "u1",
        patientname: "Neha",
        gender: "other",
        role: "patient",
        contact: 9876543211,
        dob: "12052001",
      }),
    };
  };

  const resValid = createRes();
  await updateMe(
    {
      user: { id: "u1", role: "patient" },
      body: { username: "Neha", contact: 9876543211, gender: "Other" },
    },
    resValid
  );
  assert.equal(resValid.statusCode, 200);
  assert.equal(updateQueryCaptured.$set.gender, "other");
  assert.equal(resValid.body.gender, "other");
});

test("getAllAppointments populates gender on patient", async (t) => {
  const origFindPatient = patientmodel.findOne;
  const origFindApt = appoitmentmodel.find;

  t.after(() => {
    patientmodel.findOne = origFindPatient;
    appoitmentmodel.find = origFindApt;
  });

  patientmodel.findOne = () => ({ select: async () => null });

  let capturedPopulateFields = "";
  let aptCall = 0;
  appoitmentmodel.find = () => {
    aptCall += 1;
    if (aptCall === 1) {
      return { select: async () => [] };
    }
    return {
      populate: (_path, fields) => {
        capturedPopulateFields = fields;
        return {
          sort: async () => [],
        };
      },
    };
  };

  const res = createRes();
  await getAllAppointments({ app: { get: () => null } }, res);
  assert.equal(res.statusCode, 200);
  assert.ok(capturedPopulateFields.includes("gender"));
});

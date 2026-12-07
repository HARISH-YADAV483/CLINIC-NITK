import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToDateKey,
  getTomorrowIstDateKey,
  groupAppointmentsByDateSections,
} from "../../frontend/src/utils/appointmentDates.js";

const istTime = (dateKey, hhmm) =>
  new Date(`${dateKey}T${hhmm}:00+05:30`).toISOString();

test("addDaysToDateKey and getTomorrowIstDateKey handle month and year boundaries in IST", () => {
  assert.equal(addDaysToDateKey("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToDateKey("2026-02-28", 1), "2026-03-01");

  // 2026-12-07 23:30 IST is still 2026-12-07 in IST (even though UTC is already Dec 7 18:00)
  const lateNightIstMs = new Date("2026-12-07T23:30:00+05:30").getTime();
  assert.equal(getTomorrowIstDateKey(lateNightIstMs), "2026-12-08");
});

test("groupAppointmentsByDateSections separates today, tomorrow, and other dates chronologically", () => {
  const nowMs = new Date("2026-12-07T09:15:00+05:30").getTime();
  const appointments = [
    { _id: "later-2", appointmentStart: istTime("2026-12-10", "10:00") },
    { _id: "tmrw-2", appointmentStart: istTime("2026-12-08", "11:00") },
    { _id: "today-2", appointmentStart: istTime("2026-12-07", "10:30") },
    { _id: "later-1", appointmentStart: istTime("2026-12-09", "09:30") },
    { _id: "today-1", appointmentStart: istTime("2026-12-07", "09:30") },
    { _id: "tmrw-1", appointmentStart: istTime("2026-12-08", "09:00") },
    { _id: "later-3", appointmentStart: istTime("2026-12-10", "09:15") },
  ];

  const result = groupAppointmentsByDateSections(appointments, nowMs);

  assert.equal(result.todayKey, "2026-12-07");
  assert.equal(result.tomorrowKey, "2026-12-08");

  assert.deepEqual(
    result.todayAppointments.map((a) => a._id),
    ["today-1", "today-2"]
  );
  assert.deepEqual(
    result.tomorrowAppointments.map((a) => a._id),
    ["tmrw-1", "tmrw-2"]
  );
  assert.deepEqual(
    result.otherDateAppointments.map((a) => a._id),
    ["later-1", "later-3", "later-2"]
  );

  assert.equal(result.otherDateGroups.length, 2);
  assert.equal(result.otherDateGroups[0].dateKey, "2026-12-09");
  assert.deepEqual(
    result.otherDateGroups[0].appointments.map((a) => a._id),
    ["later-1"]
  );
  assert.equal(result.otherDateGroups[1].dateKey, "2026-12-10");
  assert.deepEqual(
    result.otherDateGroups[1].appointments.map((a) => a._id),
    ["later-3", "later-2"]
  );
  assert.deepEqual(
    result.byDateMap.get("2026-12-07").map((a) => a._id),
    ["today-1", "today-2"]
  );
});

test("groupAppointmentsByDateSections returns empty arrays when there are no appointments", () => {
  const nowMs = new Date("2026-12-07T09:15:00+05:30").getTime();
  const result = groupAppointmentsByDateSections([], nowMs);

  assert.deepEqual(result.todayAppointments, []);
  assert.deepEqual(result.tomorrowAppointments, []);
  assert.deepEqual(result.otherDateAppointments, []);
  assert.deepEqual(result.otherDateGroups, []);
});

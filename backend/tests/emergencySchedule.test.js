import test from "node:test";
import assert from "node:assert/strict";
import {
  computeEmergencySchedule as computeBackend,
  formatShiftDuration,
  getSteppedEmergencyElapsedMs,
} from "../utils/emergencySchedule.js";
import { computeEmergencySchedule as computeFrontend } from "../../frontend/src/utils/emergencySchedule.js";
import {
  formatDoctorStatusBannerText,
  getEffectiveDoctorStatus,
  getEstimatedBusyTimeText,
} from "../../frontend/src/utils/doctorStatus.js";

const t = (hhmm, day = "2026-12-04") =>
  new Date(`${day}T${hhmm}:00+05:30`).toISOString();

const makeScenarioApts = () => [
  {
    _id: "apt-1",
    appointmentStart: t("10:20"), // paused from 10:15-10:30 when emergency started at 10:20
    appointmentEnd: t("10:30"),
    originalAppointmentStart: t("10:15"),
    originalAppointmentEnd: t("10:30"),
    emergencyPausedBaseStart: t("10:20"),
    emergencyPausedBaseEnd: t("10:30"),
    emergencyAffected: true,
    status: "scheduled",
  },
  {
    _id: "apt-2",
    appointmentStart: t("10:30"),
    appointmentEnd: t("10:40"),
    emergencyPausedBaseStart: t("10:30"),
    emergencyPausedBaseEnd: t("10:40"),
    emergencyAffected: false,
    status: "scheduled",
  },
  {
    _id: "apt-3",
    appointmentStart: t("10:50"),
    appointmentEnd: t("11:00"),
    emergencyPausedBaseStart: t("10:50"),
    emergencyPausedBaseEnd: t("11:00"),
    emergencyAffected: false,
    status: "scheduled",
  },
];

test("2-minute stepped progression during emergency and 5-minute resolution at Emergency Over", () => {
  const emergency = {
    emergencyActive: true,
    emergencyStartedAt: t("10:20"),
  };
  const apts = makeScenarioApts();

  // At 10:20 (0 min elapsed): Apt 1 paused at 10:20-10:30; Apt 2 & 3 unaffected
  const atStart = computeBackend(apts, emergency, {
    nowMs: new Date(t("10:20")).getTime(),
  });
  assert.equal(atStart[0].appointmentStart, t("10:20"));
  assert.equal(atStart[0].appointmentEnd, t("10:30"));
  assert.equal(atStart[0].emergencyAffected, true);
  assert.equal(atStart[1].appointmentStart, t("10:30"));
  assert.equal(atStart[1].emergencyAffected, false);
  assert.equal(atStart[2].appointmentStart, t("10:50"));
  assert.equal(atStart[2].emergencyAffected, false);

  // At 10:21:30 (< 2 min): still stepped at 0 min
  const at1m30 = computeBackend(apts, emergency, {
    nowMs: new Date("2026-12-04T10:21:30+05:30").getTime(),
  });
  assert.equal(at1m30[0].appointmentStart, t("10:20"));
  assert.equal(at1m30[1].emergencyAffected, false);

  // At 10:22 (2 min interval): Apt 1 -> 10:22-10:32, Apt 2 -> 10:32-10:42, Apt 3 unaffected
  const at2m = computeBackend(apts, emergency, {
    nowMs: new Date(t("10:22")).getTime(),
  });
  assert.equal(at2m[0].appointmentStart, t("10:22"));
  assert.equal(at2m[0].appointmentEnd, t("10:32"));
  assert.equal(at2m[0].emergencyShiftMinutes, 2);
  assert.equal(at2m[1].appointmentStart, t("10:32"));
  assert.equal(at2m[1].appointmentEnd, t("10:42"));
  assert.equal(at2m[1].emergencyAffected, true);
  assert.equal(at2m[1].emergencyShiftMinutes, 2);
  assert.equal(at2m[2].appointmentStart, t("10:50"));
  assert.equal(at2m[2].emergencyAffected, false);

  // At 10:24 (4 min interval): Apt 1 -> 10:24-10:34, Apt 2 -> 10:34-10:44, Apt 3 unaffected
  const at4m = computeBackend(apts, emergency, {
    nowMs: new Date(t("10:24")).getTime(),
  });
  assert.equal(at4m[0].appointmentStart, t("10:24"));
  assert.equal(at4m[0].appointmentEnd, t("10:34"));
  assert.equal(at4m[1].appointmentStart, t("10:34"));
  assert.equal(at4m[1].appointmentEnd, t("10:44"));
  assert.equal(at4m[1].emergencyShiftMinutes, 4);
  assert.equal(at4m[2].emergencyAffected, false);

  // At 10:25 (Emergency Over clicked after 5 min):
  // Apt 1 -> 10:25-10:35 (+5m), Apt 2 -> 10:35-10:45 (+5m), Apt 3 -> 10:50-11:00 (unchanged)
  const atOver = computeBackend(apts, emergency, {
    exactEndMs: new Date(t("10:25")).getTime(),
  });
  assert.equal(atOver[0].appointmentStart, t("10:25"));
  assert.equal(atOver[0].appointmentEnd, t("10:35"));
  assert.equal(atOver[0].emergencyAffected, true);
  assert.equal(atOver[0].emergencyShiftMinutes, 5);
  assert.equal(atOver[1].appointmentStart, t("10:35"));
  assert.equal(atOver[1].appointmentEnd, t("10:45"));
  assert.equal(atOver[1].emergencyAffected, true);
  assert.equal(atOver[1].emergencyShiftMinutes, 5);
  assert.equal(atOver[2].appointmentStart, t("10:50"));
  assert.equal(atOver[2].appointmentEnd, t("11:00"));
  assert.equal(atOver[2].emergencyAffected, false);
  assert.equal(atOver[2].emergencyShiftMinutes, 0);

  // Frontend helper produces identical schedule
  const frontendOver = computeFrontend(apts, emergency, {
    exactEndMs: new Date(t("10:25")).getTime(),
  });
  assert.deepEqual(frontendOver, atOver);
});

test("partial overlap shifts next appointment only by the overlap amount", () => {
  const emergency = {
    emergencyActive: true,
    emergencyStartedAt: t("10:20"),
  };
  const apts = [
    {
      _id: "apt-1",
      appointmentStart: t("10:20"),
      appointmentEnd: t("10:30"),
      originalAppointmentStart: t("10:15"),
      originalAppointmentEnd: t("10:30"),
      emergencyPausedBaseStart: t("10:20"),
      emergencyPausedBaseEnd: t("10:30"),
      emergencyAffected: true,
      status: "scheduled",
    },
    {
      _id: "apt-2",
      appointmentStart: t("10:33"),
      appointmentEnd: t("10:43"),
      emergencyPausedBaseStart: t("10:33"),
      emergencyPausedBaseEnd: t("10:43"),
      emergencyAffected: false,
      status: "scheduled",
    },
  ];

  // Emergency over at 10:25 -> apt-1 ends at 10:35, overlaps apt-2 (10:33) by 2 minutes
  const result = computeBackend(apts, emergency, {
    exactEndMs: new Date(t("10:25")).getTime(),
  });
  assert.equal(result[0].appointmentStart, t("10:25"));
  assert.equal(result[0].appointmentEnd, t("10:35"));
  assert.equal(result[1].appointmentStart, t("10:35"));
  assert.equal(result[1].appointmentEnd, t("10:45"));
  assert.equal(result[1].emergencyShiftMinutes, 2);
});

test("long emergency cascades into third appointment and ignores different days & cancelled slots", () => {
  const emergency = {
    emergencyActive: true,
    emergencyStartedAt: t("10:20"),
  };
  const apts = [
    ...makeScenarioApts(),
    {
      _id: "apt-cancelled",
      appointmentStart: t("10:40"),
      appointmentEnd: t("10:50"),
      status: "cancelled",
      emergencyAffected: false,
    },
    {
      _id: "apt-tomorrow",
      appointmentStart: t("10:15", "2026-12-05"),
      appointmentEnd: t("10:30", "2026-12-05"),
      status: "scheduled",
      emergencyAffected: false,
    },
  ];

  // 18-minute emergency: 10:20 -> 10:38
  // apt-1: 10:38-10:48 (+18m)
  // apt-2: 10:48-10:58 (+18m)
  // apt-3 (10:50-11:00): overlaps by 8m -> 10:58-11:08 (+8m)
  const result = computeBackend(apts, emergency, {
    exactEndMs: new Date(t("10:38")).getTime(),
  });

  assert.equal(result[0].appointmentStart, t("10:38"));
  assert.equal(result[0].appointmentEnd, t("10:48"));
  assert.equal(result[1].appointmentStart, t("10:48"));
  assert.equal(result[1].appointmentEnd, t("10:58"));
  assert.equal(result[2].appointmentStart, t("10:58"));
  assert.equal(result[2].appointmentEnd, t("11:08"));
  assert.equal(result[2].emergencyAffected, true);
  assert.equal(result[2].emergencyShiftMinutes, 8);
  assert.equal(result[3].appointmentStart, t("10:40"));
  assert.equal(result[3].emergencyAffected, false);
  assert.equal(result[4].appointmentStart, t("10:15", "2026-12-05"));
  assert.equal(result[4].emergencyAffected, false);
});

test("second emergency accumulates shift from original slot", () => {
  // After Emergency #1 (10:20-10:25), apt-2 moved from 10:30-10:40 to 10:35-10:45 (+5m)
  const aptsAfterFirst = [
    {
      _id: "apt-2",
      appointmentStart: t("10:37"), // paused at 10:37 when Emergency #2 started
      appointmentEnd: t("10:45"),
      originalAppointmentStart: t("10:30"),
      originalAppointmentEnd: t("10:40"),
      emergencyPausedBaseStart: t("10:37"),
      emergencyPausedBaseEnd: t("10:45"),
      emergencyAffected: true,
      emergencyShiftMinutes: 5,
      emergencyShiftMs: 5 * 60 * 1000,
      status: "scheduled",
    },
  ];

  // Emergency #2 runs 10:37 -> 10:41 (4 min)
  const result = computeBackend(
    aptsAfterFirst,
    { emergencyActive: true, emergencyStartedAt: t("10:37") },
    { exactEndMs: new Date(t("10:41")).getTime() }
  );

  assert.equal(result[0].appointmentStart, t("10:41"));
  assert.equal(result[0].appointmentEnd, t("10:49"));
  assert.equal(result[0].emergencyAffected, true);
  assert.equal(result[0].emergencyShiftMinutes, 9);
});

test("utility formatting and stepped interval helpers", () => {
  assert.equal(
    getSteppedEmergencyElapsedMs(t("10:20"), new Date("2026-12-04T10:23:59+05:30").getTime()),
    2 * 60 * 1000
  );
  assert.equal(formatShiftDuration(5 * 60 * 1000), "5 minutes");
  assert.equal(formatShiftDuration(60 * 1000), "1 minute");
  assert.equal(formatShiftDuration(30 * 1000), "30 seconds");
});

test("doctor status shows Busy while emergency is active and retains prior status when over", () => {
  // Friday Dec 4 2026 at 10:20 AM IST (clinic open 9 AM - 1 PM)
  const openNowMs = new Date("2026-12-04T10:20:00+05:30").getTime();

  for (const prior of [
    { status: "free" },
    {
      status: "busy",
      busyMinutes: 20,
      busyUntil: "2026-12-04T10:35:00+05:30",
    },
    {
      status: "unavailable",
      unavailableFrom: "11:00",
      unavailableTo: "12:00",
    },
  ]) {
    const duringEmergency = {
      ...prior,
      emergencyActive: true,
      emergencyStartedAt: t("10:20"),
    };
    assert.equal(getEffectiveDoctorStatus(duringEmergency, openNowMs), "busy");
    assert.equal(
      formatDoctorStatusBannerText(duringEmergency, openNowMs),
      "Busy — Currently in a consultation"
    );
    assert.equal(getEstimatedBusyTimeText(duringEmergency, openNowMs), null);

    const afterEmergency = {
      ...prior,
      emergencyActive: false,
      emergencyStartedAt: null,
    };
    assert.equal(getEffectiveDoctorStatus(afterEmergency, openNowMs), prior.status);
  }
});

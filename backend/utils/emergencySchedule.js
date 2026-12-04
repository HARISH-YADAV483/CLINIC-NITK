export const EMERGENCY_INTERVAL_MINUTES = 2;
export const EMERGENCY_INTERVAL_MS = EMERGENCY_INTERVAL_MINUTES * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns a YYYY-MM-DD key in IST (+05:30) for a given Date/timestamp.
 */
export const getIstDateKey = (dateInput) => {
  const ms = new Date(dateInput).getTime();
  if (Number.isNaN(ms)) return "";
  const ist = new Date(ms + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(
    ist.getUTCDate()
  ).padStart(2, "0")}`;
};

/**
 * Returns elapsed emergency time floored to 2-minute intervals (0, 2, 4, 6, ... min).
 */
export const getSteppedEmergencyElapsedMs = (emergencyStartedAt, nowMs = Date.now()) => {
  if (!emergencyStartedAt) return 0;
  const startMs = new Date(emergencyStartedAt).getTime();
  if (Number.isNaN(startMs)) return 0;
  const rawElapsedMs = Math.max(0, nowMs - startMs);
  return Math.floor(rawElapsedMs / EMERGENCY_INTERVAL_MS) * EMERGENCY_INTERVAL_MS;
};

/**
 * Formats a shift duration in milliseconds into human-readable text.
 */
export const formatShiftDuration = (shiftMs) => {
  if (!shiftMs || shiftMs <= 0) return "0 minutes";
  if (shiftMs < 60 * 1000) {
    const secs = Math.max(1, Math.round(shiftMs / 1000));
    return `${secs} ${secs === 1 ? "second" : "seconds"}`;
  }
  const mins = Math.round(shiftMs / 60000);
  return `${mins} ${mins === 1 ? "minute" : "minutes"}`;
};

const isActiveAppointment = (apt) =>
  apt &&
  apt.status !== "completed" &&
  apt.status !== "cancelled" &&
  apt.status !== "expired";

/**
 * Computes effective appointment timings and emergency shift metadata.
 * - When `exactEndMs` is provided (ending an emergency), uses `exactEndMs` as the emergency cursor.
 * - Otherwise when `emergencyInfo.emergencyActive` is true, steps the cursor in 2-minute intervals.
 * - When no emergency is active and `exactEndMs` is null, reflects persisted DB shift metadata.
 */
export const computeEmergencySchedule = (appointments = [], emergencyInfo = {}, options = {}) => {
  const { nowMs = Date.now(), exactEndMs = null } = options;
  const emergencyActive = Boolean(emergencyInfo?.emergencyActive);
  const emergencyStartedAt = emergencyInfo?.emergencyStartedAt || null;
  const startMs = emergencyStartedAt ? new Date(emergencyStartedAt).getTime() : NaN;
  const hasValidEmergencyStart = !Number.isNaN(startMs);

  const shouldProject =
    hasValidEmergencyStart && (exactEndMs !== null || emergencyActive);

  const cursorMs = shouldProject
    ? exactEndMs !== null
      ? Math.max(startMs, exactEndMs)
      : startMs + getSteppedEmergencyElapsedMs(emergencyStartedAt, nowMs)
    : null;

  const emergencyDayKey = hasValidEmergencyStart ? getIstDateKey(startMs) : "";

  const projectedById = new Map();

  if (shouldProject && cursorMs !== null) {
    const sameDayCandidates = appointments
      .filter((apt) => {
        if (!isActiveAppointment(apt)) return false;
        const baseEnd = new Date(apt.emergencyPausedBaseEnd || apt.appointmentEnd).getTime();
        if (Number.isNaN(baseEnd) || baseEnd <= startMs) return false;
        const baseStart = new Date(apt.emergencyPausedBaseStart || apt.appointmentStart).getTime();
        return getIstDateKey(baseStart) === emergencyDayKey;
      })
      .sort((a, b) => {
        const aStart = new Date(a.emergencyPausedBaseStart || a.appointmentStart).getTime();
        const bStart = new Date(b.emergencyPausedBaseStart || b.appointmentStart).getTime();
        return aStart - bStart;
      });

    let prevEndMs = cursorMs;

    for (const apt of sameDayCandidates) {
      const id = String(apt._id);
      const baseStartMs = new Date(apt.emergencyPausedBaseStart || apt.appointmentStart).getTime();
      const baseEndMs = new Date(apt.emergencyPausedBaseEnd || apt.appointmentEnd).getTime();
      const origStartMs = new Date(apt.originalAppointmentStart || apt.appointmentStart).getTime();
      const origEndMs = new Date(apt.originalAppointmentEnd || apt.appointmentEnd).getTime();

      let overlapMs = 0;
      let newStartMs = baseStartMs;
      let newEndMs = baseEndMs;
      let isShiftedNow = false;

      if (prevEndMs > baseStartMs) {
        overlapMs = prevEndMs - baseStartMs;
        newStartMs = baseStartMs + overlapMs;
        newEndMs = baseEndMs + overlapMs;
        isShiftedNow = true;
      }

      prevEndMs = newEndMs;

      const totalShiftMs = Math.max(0, newEndMs - origEndMs);
      const wasPausedStart = newStartMs > origStartMs;
      const isPausedAtBoundary =
        emergencyActive && exactEndMs === null && baseStartMs <= cursorMs && !isShiftedNow;

      const emergencyAffected = Boolean(
        apt.emergencyAffected ||
          isShiftedNow ||
          totalShiftMs > 0 ||
          wasPausedStart ||
          isPausedAtBoundary
      );

      const shiftMinutes =
        totalShiftMs > 0
          ? totalShiftMs >= 60000
            ? Math.round(totalShiftMs / 60000)
            : 0
          : apt.emergencyShiftMinutes || 0;

      projectedById.set(id, {
        appointmentStart: new Date(newStartMs).toISOString(),
        appointmentEnd: new Date(newEndMs).toISOString(),
        originalAppointmentStart: new Date(origStartMs).toISOString(),
        originalAppointmentEnd: new Date(origEndMs).toISOString(),
        emergencyAffected,
        emergencyShiftMs: totalShiftMs,
        emergencyShiftMinutes: shiftMinutes,
        isEmergencyPausedNow: emergencyActive && exactEndMs === null && emergencyAffected,
        shiftedByThisEmergencyMs: overlapMs,
      });
    }
  }

  return appointments.map((apt) => {
    const id = String(apt._id);
    const projected = projectedById.get(id);
    if (projected) {
      return {
        ...apt,
        ...projected,
      };
    }

    const storedEndMs = new Date(apt.appointmentEnd).getTime();
    const origEndMs = apt.originalAppointmentEnd
      ? new Date(apt.originalAppointmentEnd).getTime()
      : storedEndMs;
    const storedShiftMs = Math.max(
      0,
      apt.emergencyShiftMs ?? (storedEndMs - origEndMs),
      (apt.emergencyShiftMinutes || 0) * 60000
    );

    return {
      ...apt,
      originalAppointmentStart: apt.originalAppointmentStart || apt.appointmentStart,
      originalAppointmentEnd: apt.originalAppointmentEnd || apt.appointmentEnd,
      emergencyAffected: Boolean(apt.emergencyAffected),
      emergencyShiftMs: storedShiftMs,
      emergencyShiftMinutes:
        apt.emergencyShiftMinutes ?? (storedShiftMs >= 60000 ? Math.round(storedShiftMs / 60000) : 0),
      isEmergencyPausedNow: false,
      shiftedByThisEmergencyMs: 0,
    };
  });
};

import { computeEmergencySchedule } from "./emergencySchedule.js";

/**
 * Returns true if the appointment is expired at `nowMs`.
 * Completed and cancelled appointments are never treated as expired.
 * While an emergency is active, slots ending after `emergencyStartedAt` are paused/shifted
 * rather than expired, matching backend `expirePastAppointments`.
 */
export const isAppointmentExpired = (apt, doctorStatusInfo = null, nowMs = Date.now()) => {
  if (!apt) return false;
  if (apt.status === "completed" || apt.status === "cancelled") return false;
  if (apt.status === "expired") return true;

  const endMs = new Date(apt.appointmentEnd).getTime();
  if (Number.isNaN(endMs)) return false;

  if (doctorStatusInfo?.emergencyActive && doctorStatusInfo?.emergencyStartedAt) {
    const emergencyStartMs = new Date(doctorStatusInfo.emergencyStartedAt).getTime();
    const rawEndMs = new Date(apt.emergencyPausedBaseEnd || apt.appointmentEnd).getTime();
    if (!Number.isNaN(emergencyStartMs) && !Number.isNaN(rawEndMs) && rawEndMs > emergencyStartMs) {
      return false;
    }
  }

  return endMs <= nowMs;
};

/**
 * Returns the latest expired appointment for the user if its prompt has not been
 * dismissed yet; otherwise returns null.
 */
export const getLatestExpiredPromptAppointment = (
  appointments = [],
  doctorStatusInfo = null,
  nowMs = Date.now()
) => {
  if (!Array.isArray(appointments) || appointments.length === 0) return null;

  const scheduledList = computeEmergencySchedule(appointments, doctorStatusInfo || {}, {
    nowMs,
  });

  const expired = scheduledList
    .filter((apt) => isAppointmentExpired(apt, doctorStatusInfo, nowMs))
    .sort((a, b) => {
      const endDiff = new Date(b.appointmentEnd).getTime() - new Date(a.appointmentEnd).getTime();
      if (endDiff !== 0) return endDiff;
      return new Date(b.appointmentStart).getTime() - new Date(a.appointmentStart).getTime();
    });

  const latestExpired = expired[0] || null;
  if (!latestExpired || latestExpired.expiredPromptDismissed) {
    return null;
  }

  return latestExpired;
};

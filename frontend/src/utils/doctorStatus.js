export const BUSY_DURATION_OPTIONS = [40, 35, 30, 25, 20, 15, 10];
export const CLINIC_OPEN_HOUR = 9;
export const CLINIC_CLOSE_HOUR = 13;

export const DEFAULT_DOCTOR_STATUS_INFO = {
  status: "free",
  busyMinutes: null,
  busyUntil: null,
  unavailableFrom: null,
  unavailableTo: null,
  emergencyActive: false,
  emergencyStartedAt: null,
  emergencyEndedAt: null,
};

/**
 * Normalizes a doctor status payload from the REST API or Socket.IO event.
 */
export const normalizeDoctorStatusInfo = (payload) => {
  if (!payload) return { ...DEFAULT_DOCTOR_STATUS_INFO };
  if (typeof payload === "string") {
    return { ...DEFAULT_DOCTOR_STATUS_INFO, status: payload };
  }
  return {
    status: payload.status || "free",
    busyMinutes: payload.busyMinutes ?? null,
    busyUntil: payload.busyUntil ?? null,
    unavailableFrom: payload.unavailableFrom ?? null,
    unavailableTo: payload.unavailableTo ?? null,
    emergencyActive: Boolean(payload.emergencyActive),
    emergencyStartedAt: payload.emergencyStartedAt ?? null,
    emergencyEndedAt: payload.emergencyEndedAt ?? null,
  };
};

/**
 * Formats a 24-hour "HH:MM" string into 12-hour "h:mm AM/PM".
 */
export const formatTime12h = (hhmm) => {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return hhmm || "";
  const [hours, minutes] = hhmm.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${period}`;
};

/**
 * Returns remaining whole minutes (rounded up) until busyUntil, 0 when elapsed, or null if unset.
 */
export const getRemainingBusyMinutes = (busyUntil, nowMs = Date.now()) => {
  if (!busyUntil) return null;
  const targetMs = new Date(busyUntil).getTime();
  if (Number.isNaN(targetMs)) return null;
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 60000);
};

/**
 * Returns true when the given timestamp falls within clinic hours:
 * Monday to Saturday, 9:00 AM (inclusive) to 1:00 PM (exclusive).
 */
export const isClinicOpen = (nowMs = Date.now()) => {
  const now = new Date(nowMs);
  const day = now.getDay();
  if (day === 0) return false;
  const minutesOfDay = now.getHours() * 60 + now.getMinutes();
  return minutesOfDay >= CLINIC_OPEN_HOUR * 60 && minutesOfDay < CLINIC_CLOSE_HOUR * 60;
};

/**
 * Returns the effective banner status key ("closed" outside clinic hours).
 */
export const getEffectiveDoctorStatus = (statusInfo, nowMs = Date.now()) => {
  const info = normalizeDoctorStatusInfo(statusInfo);
  if (info.emergencyActive) return "busy";
  if (!isClinicOpen(nowMs)) return "closed";
  return info.status;
};

/**
 * Returns the live estimated busy time string in 5-minute steps (minimum 10 min)
 * for the patient portal, or null if not busy or clinic is closed.
 */
export const getEstimatedBusyTimeText = (statusInfo, nowMs = Date.now()) => {
  const info = normalizeDoctorStatusInfo(statusInfo);
  if (info.emergencyActive) return null;
  if (!isClinicOpen(nowMs)) return null;
  if (info.status !== "busy") return null;

  const rawRemainingMin = getRemainingBusyMinutes(info.busyUntil, nowMs);
  if (rawRemainingMin === null) return null;

  const bucketedMin = Math.ceil(rawRemainingMin / 5) * 5;
  const cappedMin = info.busyMinutes
    ? Math.min(info.busyMinutes, bucketedMin)
    : bucketedMin;
  const displayMin = Math.max(10, cappedMin);

  return `Less than ${displayMin} min`;
};

/**
 * Builds the live doctor status display message for the patient portal.
 */
export const formatDoctorStatusBannerText = (statusInfo, nowMs = Date.now()) => {
  const info = normalizeDoctorStatusInfo(statusInfo);

  if (info.emergencyActive) {
    return "Busy — Currently in a consultation";
  }

  if (!isClinicOpen(nowMs)) {
    return "Clinic is closed — Open Monday to Saturday, 9:00 AM to 1:00 PM";
  }

  if (info.status === "free") {
    return "Free — Available right now";
  }

  if (info.status === "busy") {
    const estimated = getEstimatedBusyTimeText(info, nowMs);
    if (estimated) {
      return `Busy — Currently in a consultation (${estimated})`;
    }
    return "Busy — Currently in a consultation";
  }

  if (info.status === "unavailable") {
    if (info.unavailableFrom && info.unavailableTo) {
      return `Unavailable — Not available from ${formatTime12h(info.unavailableFrom)} to ${formatTime12h(info.unavailableTo)}`;
    }
    return "Unavailable — Not available right now";
  }

  return info.status;
};

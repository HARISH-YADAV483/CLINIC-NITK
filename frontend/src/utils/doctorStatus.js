import { getIstDateKey } from "./emergencySchedule.js";

export const BUSY_DURATION_OPTIONS = [40, 35, 30, 25, 20, 15, 10];
export const CLINIC_OPEN_HOUR = 9;
export const CLINIC_CLOSE_HOUR = 13;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_DOCTOR_STATUS_INFO = {
  status: "free",
  busyMinutes: null,
  busyUntil: null,
  unavailableDate: null,
  unavailableFrom: null,
  unavailableTo: null,
  unavailabilities: [],
  emergencyActive: false,
  emergencyStartedAt: null,
  emergencyEndedAt: null,
};

export const time24ToMinutes = (hhmm) => {
  if (typeof hhmm !== "string" || !TIME_24H_REGEX.test(hhmm.trim())) {
    return null;
  }
  const [h, m] = hhmm.trim().split(":").map(Number);
  return h * 60 + m;
};

const minutesToTime24 = (totalMinutes) => {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

export const getIstMinutesOfDay = (nowMs = Date.now()) => {
  const ist = new Date(nowMs + IST_OFFSET_MS);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
};

export const getTodayIstDateKey = (nowMs = Date.now()) => getIstDateKey(nowMs);

export const formatDateKeyDisplay = (dateKey) => {
  if (typeof dateKey !== "string" || !DATE_KEY_REGEX.test(dateKey.trim())) {
    return dateKey || "";
  }
  const dt = new Date(`${dateKey.trim()}T12:00:00+05:30`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return dt.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const normalizeUnavailabilitiesList = (entries) => {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((item) => {
      if (!item || typeof item.date !== "string" || !DATE_KEY_REGEX.test(item.date.trim())) {
        return false;
      }
      const fromMin = time24ToMinutes(item.from);
      const toMin = time24ToMinutes(item.to);
      return fromMin !== null && toMin !== null && toMin > fromMin;
    })
    .map((item) => ({
      ...(item._id ? { _id: String(item._id) } : {}),
      date: item.date.trim(),
      from: item.from.trim(),
      to: item.to.trim(),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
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
    unavailableDate: payload.unavailableDate ?? null,
    unavailableFrom: payload.unavailableFrom ?? null,
    unavailableTo: payload.unavailableTo ?? null,
    unavailabilities: normalizeUnavailabilitiesList(payload.unavailabilities),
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

const mergeSameDayIntervals = (intervals) => {
  if (!intervals || intervals.length === 0) return [];
  const sorted = intervals
    .map((item) => ({
      fromMin: time24ToMinutes(item.from),
      toMin: time24ToMinutes(item.to),
      date: item.date,
    }))
    .filter((item) => item.fromMin !== null && item.toMin !== null && item.toMin > item.fromMin)
    .sort((a, b) => a.fromMin - b.fromMin || a.toMin - b.toMin);

  const merged = [];
  for (const seg of sorted) {
    const last = merged[merged.length - 1];
    if (last && seg.fromMin <= last.toMin) {
      last.toMin = Math.max(last.toMin, seg.toMin);
    } else {
      merged.push({ ...seg });
    }
  }

  return merged.map((seg) => ({
    date: seg.date,
    from: minutesToTime24(seg.fromMin),
    to: minutesToTime24(seg.toMin),
  }));
};

/**
 * Returns merged unavailability intervals applicable to a specific YYYY-MM-DD date.
 */
export const getUnavailabilitiesForDate = (statusInfo, dateKey, nowMs = Date.now()) => {
  if (!dateKey) return [];
  const info = normalizeDoctorStatusInfo(statusInfo);
  const todayKey = getIstDateKey(nowMs);
  const list = [];

  for (const item of info.unavailabilities) {
    if (item.date === dateKey) {
      list.push(item);
    }
  }

  if (info.status === "unavailable" && info.unavailableFrom && info.unavailableTo) {
    const statusDate = info.unavailableDate || todayKey;
    if (statusDate === dateKey) {
      list.push({
        date: statusDate,
        from: info.unavailableFrom,
        to: info.unavailableTo,
      });
    }
  }

  return mergeSameDayIntervals(list);
};

/**
 * Returns upcoming (today non-elapsed and future-date) unavailability entries sorted chronologically.
 */
export const getUpcomingUnavailabilities = (statusInfo, nowMs = Date.now()) => {
  const info = normalizeDoctorStatusInfo(statusInfo);
  const todayKey = getIstDateKey(nowMs);
  const nowMin = getIstMinutesOfDay(nowMs);

  const combined = [...info.unavailabilities];

  if (info.status === "unavailable" && info.unavailableFrom && info.unavailableTo) {
    const statusDate = info.unavailableDate || todayKey;
    const alreadyCovered = combined.some(
      (item) =>
        item.date === statusDate &&
        time24ToMinutes(item.from) <= time24ToMinutes(info.unavailableFrom) &&
        time24ToMinutes(item.to) >= time24ToMinutes(info.unavailableTo)
    );
    if (!alreadyCovered) {
      combined.push({
        date: statusDate,
        from: info.unavailableFrom,
        to: info.unavailableTo,
      });
    }
  }

  return combined
    .filter((item) => {
      if (item.date < todayKey) return false;
      const toMin = time24ToMinutes(item.to);
      if (toMin === null) return false;
      if (item.date === todayKey && toMin <= nowMin) return false;
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
};

/**
 * Returns the unavailability interval overlapping [startMinutes, endMinutes) on dateKey, or null.
 */
export const findOverlappingUnavailability = (
  statusInfo,
  dateKey,
  startMinutes,
  endMinutes,
  nowMs = Date.now()
) => {
  const intervals = getUnavailabilitiesForDate(statusInfo, dateKey, nowMs);
  for (const item of intervals) {
    const fromMin = time24ToMinutes(item.from);
    const toMin = time24ToMinutes(item.to);
    if (fromMin === null || toMin === null) continue;
    if (startMinutes < toMin && endMinutes > fromMin) {
      return item;
    }
  }
  return null;
};

/**
 * Returns true if unavailability intervals on dateKey block every possible appointment slot
 * of `durationMinutes` within remaining OPD hours (9:00 AM - 1:00 PM).
 */
export const isDateFullyUnavailable = (
  statusInfo,
  dateKey,
  durationMinutes = 10,
  nowMs = Date.now()
) => {
  const intervals = getUnavailabilitiesForDate(statusInfo, dateKey, nowMs);
  if (intervals.length === 0) return false;

  const todayKey = getIstDateKey(nowMs);
  const nowMin = getIstMinutesOfDay(nowMs);
  const earliestStart =
    dateKey === todayKey ? Math.max(CLINIC_OPEN_HOUR * 60, nowMin) : CLINIC_OPEN_HOUR * 60;
  const latestStart = CLINIC_CLOSE_HOUR * 60 - durationMinutes;

  if (earliestStart > latestStart) return false;

  for (let startMin = earliestStart; startMin <= latestStart; startMin += 1) {
    const endMin = startMin + durationMinutes;
    const blocked = intervals.some((item) => {
      const fromMin = time24ToMinutes(item.from);
      const toMin = time24ToMinutes(item.to);
      return startMin < toMin && endMin > fromMin;
    });
    if (!blocked) return false;
  }

  return true;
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

const getActiveUnavailabilityNow = (info, nowMs = Date.now()) => {
  const todayKey = getIstDateKey(nowMs);
  const nowMin = getIstMinutesOfDay(nowMs);
  return (
    info.unavailabilities.find((item) => {
      if (item.date !== todayKey) return false;
      const fromMin = time24ToMinutes(item.from);
      const toMin = time24ToMinutes(item.to);
      return fromMin !== null && toMin !== null && fromMin <= nowMin && nowMin < toMin;
    }) || null
  );
};

/**
 * Returns the effective banner status key ("closed" outside clinic hours).
 */
export const getEffectiveDoctorStatus = (statusInfo, nowMs = Date.now()) => {
  const info = normalizeDoctorStatusInfo(statusInfo);
  if (info.emergencyActive) return "busy";
  if (!isClinicOpen(nowMs)) return "closed";
  if (getActiveUnavailabilityNow(info, nowMs)) return "unavailable";
  if (info.status === "unavailable") {
    if (info.unavailableDate) {
      const todayKey = getIstDateKey(nowMs);
      if (info.unavailableDate !== todayKey) return "free";
      const toMin = time24ToMinutes(info.unavailableTo);
      if (toMin !== null && getIstMinutesOfDay(nowMs) >= toMin) return "free";
    }
    return "unavailable";
  }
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
  if (getEffectiveDoctorStatus(info, nowMs) !== "busy") return null;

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

  const activeNow = getActiveUnavailabilityNow(info, nowMs);
  if (activeNow) {
    return `Unavailable — Not available from ${formatTime12h(activeNow.from)} to ${formatTime12h(
      activeNow.to
    )}`;
  }

  const effectiveStatus = getEffectiveDoctorStatus(info, nowMs);

  if (effectiveStatus === "free") {
    return "Free — Available right now";
  }

  if (effectiveStatus === "busy") {
    const estimated = getEstimatedBusyTimeText(info, nowMs);
    if (estimated) {
      return `Busy — Currently in a consultation (${estimated})`;
    }
    return "Busy — Currently in a consultation";
  }

  if (effectiveStatus === "unavailable") {
    if (info.unavailableFrom && info.unavailableTo) {
      return `Unavailable — Not available from ${formatTime12h(info.unavailableFrom)} to ${formatTime12h(
        info.unavailableTo
      )}`;
    }
    return "Unavailable — Not available right now";
  }

  return effectiveStatus;
};

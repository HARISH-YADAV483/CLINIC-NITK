import { getIstDateKey } from "./emergencySchedule.js";

export const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const toMinutesOfDay = (hhmm) => {
  if (typeof hhmm !== "string" || !TIME_24H_REGEX.test(hhmm.trim())) {
    return null;
  }
  const [h, m] = hhmm.trim().split(":").map(Number);
  return h * 60 + m;
};

export const minutesToTime24 = (totalMinutes) => {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

export const getIstMinutesOfDay = (nowMs = Date.now()) => {
  const ist = new Date(nowMs + IST_OFFSET_MS);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
};

export const isValidDateKey = (dateStr) => {
  if (typeof dateStr !== "string" || !DATE_KEY_REGEX.test(dateStr.trim())) {
    return false;
  }
  const [y, m, d] = dateStr.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

export const formatTime12h = (hhmm) => {
  if (!hhmm || !TIME_24H_REGEX.test(hhmm)) return hhmm || "";
  const [hours, minutes] = hhmm.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${period}`;
};

export const formatDateKeyDisplay = (dateKey) => {
  if (!isValidDateKey(dateKey)) return dateKey || "";
  const dt = new Date(`${dateKey}T12:00:00+05:30`);
  return dt.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

/**
 * Filters out past unavailabilities (before today, or today whose end time already passed),
 * sorts by date and start time, and preserves subdocument _id when present.
 */
export const normalizeAndPruneUnavailabilities = (entries = [], nowMs = Date.now()) => {
  if (!Array.isArray(entries)) return [];
  const todayKey = getIstDateKey(nowMs);
  const nowMinutes = getIstMinutesOfDay(nowMs);

  return entries
    .filter((entry) => {
      if (!entry || !isValidDateKey(entry.date)) return false;
      const fromMin = toMinutesOfDay(entry.from);
      const toMin = toMinutesOfDay(entry.to);
      if (fromMin === null || toMin === null || toMin <= fromMin) return false;
      if (entry.date < todayKey) return false;
      if (entry.date === todayKey && toMin <= nowMinutes) return false;
      return true;
    })
    .map((entry) => ({
      ...(entry._id ? { _id: String(entry._id) } : {}),
      date: entry.date.trim(),
      from: entry.from.trim(),
      to: entry.to.trim(),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
};

/**
 * Adds a new unavailability interval and merges any overlapping or adjacent intervals
 * on the same date, pruning past entries.
 */
export const addUnavailabilityInterval = (
  existingEntries = [],
  newEntry,
  nowMs = Date.now()
) => {
  const pruned = normalizeAndPruneUnavailabilities(existingEntries, nowMs);
  const targetDate = newEntry.date.trim();
  const newFromMin = toMinutesOfDay(newEntry.from);
  const newToMin = toMinutesOfDay(newEntry.to);

  const otherDates = pruned.filter((item) => item.date !== targetDate);
  const sameDate = pruned
    .filter((item) => item.date === targetDate)
    .map((item) => ({
      fromMin: toMinutesOfDay(item.from),
      toMin: toMinutesOfDay(item.to),
    }));

  sameDate.push({ fromMin: newFromMin, toMin: newToMin });
  sameDate.sort((a, b) => a.fromMin - b.fromMin || a.toMin - b.toMin);

  const mergedSameDate = [];
  for (const seg of sameDate) {
    const last = mergedSameDate[mergedSameDate.length - 1];
    if (last && seg.fromMin <= last.toMin) {
      last.toMin = Math.max(last.toMin, seg.toMin);
    } else {
      mergedSameDate.push({ ...seg });
    }
  }

  const formattedSameDate = mergedSameDate.map((seg) => ({
    date: targetDate,
    from: minutesToTime24(seg.fromMin),
    to: minutesToTime24(seg.toMin),
  }));

  return [...otherDates, ...formattedSameDate].sort(
    (a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from)
  );
};

/**
 * Checks whether an appointment starting at `appointmentStart` with `durationMinutes`
 * overlaps any doctor unavailability (scheduled upcoming/today dates or legacy today status).
 */
export const findDoctorUnavailabilityConflict = (
  doctor,
  appointmentStart,
  durationMinutes,
  nowMs = Date.now()
) => {
  if (!doctor) return null;
  const start = new Date(appointmentStart);
  if (Number.isNaN(start.getTime())) return null;

  const istStart = new Date(start.getTime() + IST_OFFSET_MS);
  const bookingDateKey = getIstDateKey(start);
  const startMinutes = istStart.getUTCHours() * 60 + istStart.getUTCMinutes();
  const endMinutes = startMinutes + Number(durationMinutes || 0);
  const todayKey = getIstDateKey(nowMs);

  const candidates = [];

  if (Array.isArray(doctor.doctorUnavailabilities)) {
    for (const item of doctor.doctorUnavailabilities) {
      if (item?.date === bookingDateKey) {
        candidates.push({
          date: item.date,
          from: item.from,
          to: item.to,
        });
      }
    }
  }

  if (
    doctor.doctorStatus === "unavailable" &&
    doctor.doctorUnavailableFrom &&
    doctor.doctorUnavailableTo
  ) {
    const statusDate = doctor.doctorUnavailableDate || todayKey;
    if (statusDate === bookingDateKey) {
      candidates.push({
        date: statusDate,
        from: doctor.doctorUnavailableFrom,
        to: doctor.doctorUnavailableTo,
      });
    }
  }

  for (const item of candidates) {
    const fromMin = toMinutesOfDay(item.from);
    const toMin = toMinutesOfDay(item.to);
    if (fromMin === null || toMin === null || toMin <= fromMin) continue;
    if (startMinutes < toMin && endMinutes > fromMin) {
      return item;
    }
  }

  return null;
};

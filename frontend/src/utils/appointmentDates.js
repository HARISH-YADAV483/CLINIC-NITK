import { getIstDateKey } from "./emergencySchedule.js";
import { formatDateKeyDisplay } from "./doctorStatus.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Adds `days` calendar days to an IST YYYY-MM-DD date key.
 */
export const addDaysToDateKey = (dateKey, days) => {
  if (!dateKey) return "";
  const baseMs = new Date(`${dateKey}T12:00:00+05:30`).getTime();
  if (Number.isNaN(baseMs)) return "";
  return getIstDateKey(baseMs + days * DAY_MS);
};

/**
 * Returns tomorrow's YYYY-MM-DD date key in IST (+05:30).
 */
export const getTomorrowIstDateKey = (nowMs = Date.now()) => {
  const todayKey = getIstDateKey(nowMs);
  return addDaysToDateKey(todayKey, 1);
};

/**
 * Groups sorted/unsorted appointments into:
 * - todayAppointments: appointments on today's IST date
 * - tomorrowAppointments: appointments on tomorrow's IST date
 * - otherDateGroups: remaining appointments grouped chronologically by IST date key
 * - byDateKey: Map of dateKey -> sorted appointments[] across all dates
 */
export const groupAppointmentsByDateSections = (appointments = [], nowMs = Date.now()) => {
  const todayKey = getIstDateKey(nowMs);
  const tomorrowKey = getTomorrowIstDateKey(nowMs);

  const sorted = [...appointments].sort(
    (a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart)
  );

  const todayAppointments = [];
  const tomorrowAppointments = [];
  const otherDateAppointments = [];
  const byDateMap = new Map();
  const otherDateMap = new Map();

  for (const apt of sorted) {
    const dateKey = getIstDateKey(apt?.appointmentStart);
    if (!dateKey) continue;

    if (!byDateMap.has(dateKey)) {
      byDateMap.set(dateKey, []);
    }
    byDateMap.get(dateKey).push(apt);

    if (dateKey === todayKey) {
      todayAppointments.push(apt);
    } else if (dateKey === tomorrowKey) {
      tomorrowAppointments.push(apt);
    } else {
      otherDateAppointments.push(apt);
      if (!otherDateMap.has(dateKey)) {
        otherDateMap.set(dateKey, []);
      }
      otherDateMap.get(dateKey).push(apt);
    }
  }

  const otherDateGroups = Array.from(otherDateMap.entries())
    .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
    .map(([dateKey, items]) => ({
      dateKey,
      label: formatDateKeyDisplay(dateKey),
      appointments: items,
    }));

  return {
    todayKey,
    tomorrowKey,
    todayLabel: formatDateKeyDisplay(todayKey),
    tomorrowLabel: formatDateKeyDisplay(tomorrowKey),
    todayAppointments,
    tomorrowAppointments,
    otherDateAppointments,
    otherDateGroups,
    byDateMap,
  };
};

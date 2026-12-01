import { useState } from "react";
import { formatTime12h } from "../utils/doctorStatus";

const ALL_HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const ALL_MINUTES = Array.from({ length: 60 }, (_, idx) => idx);

function parseTime24(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [hourStr, minuteStr] = hhmm.split(":");
  const hour24 = Number(hourStr);
  const minute = Number(minuteStr);
  if (
    Number.isNaN(hour24) ||
    Number.isNaN(minute) ||
    hour24 < 0 ||
    hour24 > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return {
    hour24,
    minute,
    totalMinutes: hour24 * 60 + minute,
  };
}

function to12h(hour24) {
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour12, period };
}

function to24h(hour12, period) {
  if (period === "AM") {
    return hour12 === 12 ? 0 : hour12;
  }
  return hour12 === 12 ? 12 : hour12 + 12;
}

function format24h(hour24, minute) {
  return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export default function SimpleTimePicker({
  value = "",
  onChange,
  min = "",
  max = "",
  disabled = false,
  quickTimes = null,
  ariaLabel = "Select time",
  idPrefix = "simple-time",
}) {
  const parsedMin = parseTime24(min);
  const parsedMax = parseTime24(max);
  const minMinutes = parsedMin ? parsedMin.totalMinutes : 0;
  const maxMinutes = parsedMax ? parsedMax.totalMinutes : 23 * 60 + 59;

  const isMinuteValidForHour = (hour24, minute) => {
    const total = hour24 * 60 + minute;
    return total >= minMinutes && total <= maxMinutes;
  };

  const getValidMinutesForHour = (hour24) =>
    ALL_MINUTES.filter((m) => isMinuteValidForHour(hour24, m));

  const isHourPeriodValid = (hour12, period) => {
    const hour24 = to24h(hour12, period);
    return getValidMinutesForHour(hour24).length > 0;
  };

  const hasAnyValidInPeriod = (period) =>
    ALL_HOURS_12.some((h) => isHourPeriodValid(h, period));

  const defaultInitialPeriod = hasAnyValidInPeriod("AM") ? "AM" : "PM";
  const [draftPeriod, setDraftPeriod] = useState(defaultInitialPeriod);

  const parsedValue = parseTime24(value);
  const current12 = parsedValue ? to12h(parsedValue.hour24) : null;
  const activePeriod = current12 ? current12.period : draftPeriod;

  const validHours12 = ALL_HOURS_12.filter(
    (h) => isHourPeriodValid(h, "AM") || isHourPeriodValid(h, "PM")
  );

  const availableMinutes = parsedValue
    ? getValidMinutesForHour(parsedValue.hour24)
    : ALL_MINUTES.filter((m) =>
        validHours12.some(
          (h) =>
            (isHourPeriodValid(h, "AM") &&
              isMinuteValidForHour(to24h(h, "AM"), m)) ||
            (isHourPeriodValid(h, "PM") &&
              isMinuteValidForHour(to24h(h, "PM"), m))
        )
      );

  const canSelectAM = current12
    ? isHourPeriodValid(current12.hour12, "AM")
    : hasAnyValidInPeriod("AM");
  const canSelectPM = current12
    ? isHourPeriodValid(current12.hour12, "PM")
    : hasAnyValidInPeriod("PM");

  const emitTime = (hour24, minute) => {
    if (!onChange) return;
    onChange(format24h(hour24, minute));
  };

  const handleHourChange = (e) => {
    const raw = e.target.value;
    if (!raw) {
      if (onChange) onChange("");
      return;
    }
    const nextHour12 = Number(raw);
    const targetPeriod = isHourPeriodValid(nextHour12, activePeriod)
      ? activePeriod
      : activePeriod === "AM"
      ? "PM"
      : "AM";

    if (!isHourPeriodValid(nextHour12, targetPeriod)) return;
    setDraftPeriod(targetPeriod);

    const nextHour24 = to24h(nextHour12, targetPeriod);
    const validMins = getValidMinutesForHour(nextHour24);
    if (validMins.length === 0) return;

    let nextMinute;
    if (parsedValue) {
      if (validMins.includes(parsedValue.minute)) {
        nextMinute = parsedValue.minute;
      } else {
        // Clamp to the nearest valid minute within bounds
        nextMinute =
          parsedValue.minute < validMins[0]
            ? validMins[0]
            : validMins[validMins.length - 1];
      }
    } else {
      nextMinute = validMins[0];
    }

    emitTime(nextHour24, nextMinute);
  };

  const handleMinuteChange = (e) => {
    const raw = e.target.value;
    if (!raw) {
      if (onChange) onChange("");
      return;
    }
    const nextMinute = Number(raw);

    if (parsedValue) {
      if (isMinuteValidForHour(parsedValue.hour24, nextMinute)) {
        emitTime(parsedValue.hour24, nextMinute);
      }
      return;
    }

    // No hour chosen yet: pick the first valid hour supporting this minute
    const preferredPeriods =
      activePeriod === "AM" ? ["AM", "PM"] : ["PM", "AM"];
    for (const period of preferredPeriods) {
      for (const h12 of validHours12) {
        const h24 = to24h(h12, period);
        if (isMinuteValidForHour(h24, nextMinute)) {
          setDraftPeriod(period);
          emitTime(h24, nextMinute);
          return;
        }
      }
    }
  };

  const handlePeriodClick = (nextPeriod) => {
    if (disabled) return;
    if (nextPeriod === "AM" && !canSelectAM) return;
    if (nextPeriod === "PM" && !canSelectPM) return;

    setDraftPeriod(nextPeriod);
    if (!parsedValue || !current12) return;

    const nextHour24 = to24h(current12.hour12, nextPeriod);
    const validMins = getValidMinutesForHour(nextHour24);
    if (validMins.length === 0) return;

    const nextMinute = validMins.includes(parsedValue.minute)
      ? parsedValue.minute
      : parsedValue.minute < validMins[0]
      ? validMins[0]
      : validMins[validMins.length - 1];

    emitTime(nextHour24, nextMinute);
  };

  const handleQuickTimeClick = (hhmm) => {
    if (disabled || !onChange) return;
    const parsed = parseTime24(hhmm);
    if (!parsed) return;
    setDraftPeriod(to12h(parsed.hour24).period);
    onChange(hhmm);
  };

  return (
    <div className="simple-clock-wrapper">
      <div
        className={`simple-clock-picker${disabled ? " is-disabled" : ""}`}
        role="group"
        aria-label={ariaLabel}
      >
        <span className="simple-clock-icon" aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15.5 14" />
          </svg>
        </span>

        <div className="simple-clock-digits">
          <select
            id={`${idPrefix}-hour`}
            className="simple-clock-select"
            aria-label={`${ariaLabel} hour`}
            value={current12 ? String(current12.hour12) : ""}
            onChange={handleHourChange}
            disabled={disabled}
          >
            <option value="">HH</option>
            {validHours12.map((h) => (
              <option key={h} value={String(h)}>
                {String(h).padStart(2, "0")}
              </option>
            ))}
          </select>

          <span className="simple-clock-colon" aria-hidden="true">
            :
          </span>

          <select
            id={`${idPrefix}-minute`}
            className="simple-clock-select"
            aria-label={`${ariaLabel} minute`}
            value={parsedValue ? String(parsedValue.minute) : ""}
            onChange={handleMinuteChange}
            disabled={disabled}
          >
            <option value="">MM</option>
            {availableMinutes.map((m) => (
              <option key={m} value={String(m)}>
                {String(m).padStart(2, "0")}
              </option>
            ))}
          </select>
        </div>

        <div className="simple-clock-period" role="group" aria-label="AM or PM">
          <button
            type="button"
            className={`simple-clock-period-btn${
              activePeriod === "AM" ? " active" : ""
            }`}
            onClick={() => handlePeriodClick("AM")}
            disabled={disabled || !canSelectAM}
            aria-pressed={activePeriod === "AM"}
          >
            AM
          </button>
          <button
            type="button"
            className={`simple-clock-period-btn${
              activePeriod === "PM" ? " active" : ""
            }`}
            onClick={() => handlePeriodClick("PM")}
            disabled={disabled || !canSelectPM}
            aria-pressed={activePeriod === "PM"}
          >
            PM
          </button>
        </div>
      </div>

      {Array.isArray(quickTimes) && quickTimes.length > 0 && (
        <div className="simple-clock-quick-list" role="group" aria-label="Quick time slots">
          {quickTimes.map((item) => {
            const slotValue = typeof item === "string" ? item : item.value;
            const slotDisabled =
              disabled || (typeof item === "object" && Boolean(item.disabled));
            const isSelected = value === slotValue;
            return (
              <button
                key={slotValue}
                type="button"
                className={`simple-clock-quick-btn${isSelected ? " active" : ""}`}
                onClick={() => handleQuickTimeClick(slotValue)}
                disabled={slotDisabled}
                aria-pressed={isSelected}
              >
                {formatTime12h(slotValue)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

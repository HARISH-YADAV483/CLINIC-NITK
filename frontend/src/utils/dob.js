/**
 * Auto-formats a date-of-birth input string with `/` as DD/MM/YYYY.
 * Allows only digits and inserts `/` after DD and MM while typing.
 */
export const formatDobInput = (rawValue, prevValue = "") => {
  const nextText = String(rawValue ?? "");
  const prevText = String(prevValue ?? "");
  const digits = nextText.replace(/\D/g, "").slice(0, 8);
  const isDeleting = nextText.length < prevText.length;

  if (digits.length === 0) return "";
  if (digits.length < 2) return digits;
  if (digits.length === 2) {
    return isDeleting ? digits : `${digits}/`;
  }
  if (digits.length < 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  if (digits.length === 4) {
    return isDeleting
      ? `${digits.slice(0, 2)}/${digits.slice(2)}`
      : `${digits.slice(0, 2)}/${digits.slice(2)}/`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
};

/**
 * Validates a DD/MM/YYYY (or 8-digit DDMMYYYY) date-of-birth string against real calendar dates.
 */
export const isValidDobDdmmyyyy = (rawDob) => {
  const value = String(rawDob || "").trim();
  let ddStr;
  let mmStr;
  let yyyyStr;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    ddStr = value.slice(0, 2);
    mmStr = value.slice(3, 5);
    yyyyStr = value.slice(6, 10);
  } else if (/^\d{8}$/.test(value)) {
    ddStr = value.slice(0, 2);
    mmStr = value.slice(2, 4);
    yyyyStr = value.slice(4, 8);
  } else {
    return false;
  }

  const day = Number(ddStr);
  const month = Number(mmStr);
  const year = Number(yyyyStr);
  const currentYear = new Date().getFullYear();

  if (year < 1900 || year > currentYear || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day &&
    parsed <= new Date()
  );
};

/**
 * Formats an 8-digit DDMMYYYY (or DD/MM/YYYY) string as DD/MM/YYYY for display.
 */
export const formatDobDisplay = (dob) => {
  const value = String(dob || "").trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value;
  if (!/^\d{8}$/.test(value)) return value;
  return `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4, 8)}`;
};


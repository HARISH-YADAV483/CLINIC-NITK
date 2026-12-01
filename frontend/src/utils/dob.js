/**
 * Validates a DDMMYYYY date-of-birth string against real calendar dates.
 */
export const isValidDobDdmmyyyy = (rawDob) => {
  const value = String(rawDob || "").trim();
  if (!/^\d{8}$/.test(value)) return false;

  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const year = Number(value.slice(4, 8));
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
 * Formats an 8-digit DDMMYYYY string as DD/MM/YYYY for display.
 */
export const formatDobDisplay = (dob) => {
  const value = String(dob || "").trim();
  if (!/^\d{8}$/.test(value)) return value;
  return `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4, 8)}`;
};

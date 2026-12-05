export const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

/**
 * Formats a stored gender value ("male", "female", "other") for display.
 */
export const formatGenderDisplay = (gender) => {
  const normalized = String(gender || "").trim().toLowerCase();
  const match = GENDER_OPTIONS.find((opt) => opt.value === normalized);
  return match ? match.label : "";
};

export const DISEASE_OPTIONS = [
  { value: "Tooth Pain", label: "Tooth Pain" },
  { value: "Sensitivity", label: "Sensitivity" },
  { value: "Cavity", label: "Cavity" },
  { value: "Bleeding Gums", label: "Bleeding Gums" },
  { value: "Broken Tooth", label: "Broken Tooth" },
  { value: "Yellow Teeth", label: "Yellow Teeth" },
  { value: "other", label: "Other" },
];

export const resolveDiseaseValue = (selectedProblem, customProblem = "") => {
  if (!selectedProblem) return "";
  if (selectedProblem === "other") {
    return String(customProblem || "").trim();
  }
  return String(selectedProblem).trim();
};

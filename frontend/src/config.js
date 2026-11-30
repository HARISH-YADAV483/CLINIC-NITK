export const BACKEND_URL = (
  import.meta.env.VITE_BACKEND_URL || "http://localhost:5004"
).replace(/\/+$/, "");

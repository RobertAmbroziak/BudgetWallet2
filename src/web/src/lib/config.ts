// Values come from VITE_* environment variables set at build time (see .env.example).
// Empty API base = same origin (dev proxy or reverse proxy in production).
const raw = import.meta.env.VITE_API_BASE_URL ?? "";

export const API_BASE = raw.replace(/\/+$/, "");

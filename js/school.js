// Shared helpers for the selected school, kept in localStorage between pages.
const KEY = "pushpak.school";

export function normalizeCode(code) {
  return String(code || "").trim().toUpperCase();
}

export function normalizeName(name) {
  return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function saveSchool(school) {
  localStorage.setItem(KEY, JSON.stringify(school));
}

export function getSchool() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function clearSchool() {
  localStorage.removeItem(KEY);
}

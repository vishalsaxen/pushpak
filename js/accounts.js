// How each role's login maps onto Firebase Authentication (email + password).
//
// Admins sign in with their real email address.
// Captains (Captain ID + 4-digit PIN) and parents (mobile number + password) don't have
// an email, so we build one from their ID and the school code. The domain belongs to this
// Firebase project, so these addresses never reach anyone's real inbox.
const LOGIN_DOMAIN = "pushpak-a24d8.firebaseapp.com";

export const ROLE_LABELS = { admin: "Admin", captain: "Captain", parent: "Parent" };

export function normalizeMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeCaptainId(value) {
  return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

// Checks the login ID for a role. Returns an error message, or "" if it's fine.
export function checkLoginId(role, id) {
  if (role === "parent" && !/^\d{10}$/.test(normalizeMobile(id))) return "Enter a 10-digit mobile number.";
  if (role === "captain" && !normalizeCaptainId(id)) return "Enter a Captain ID using letters, numbers or -.";
  if (role === "admin" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(id || "").trim())) return "Enter a valid email address.";
  return "";
}

// Checks the secret for a role. Returns an error message, or "" if it's fine.
export function checkSecret(role, secret) {
  if (role === "captain" && !/^\d{4}$/.test(secret)) return "The PIN must be exactly 4 digits.";
  if (role !== "captain" && String(secret || "").length < 6) return "The password must be at least 6 characters.";
  return "";
}

// The ID shown to people (and stored as loginId on the user's record).
export function displayLoginId(role, id) {
  if (role === "parent") return normalizeMobile(id);
  if (role === "captain") return normalizeCaptainId(id);
  return String(id || "").trim().toLowerCase();
}

export function loginEmail(role, id, schoolCode) {
  if (role === "admin") return String(id || "").trim().toLowerCase();
  const code = String(schoolCode || "").toLowerCase();
  return `${role}.${displayLoginId(role, id).toLowerCase()}.${code}@${LOGIN_DOMAIN}`;
}

// Firebase needs passwords of 6+ characters, so a 4-digit PIN is padded with a fixed prefix.
export function loginPassword(role, secret) {
  return role === "captain" ? `pushpak-pin-${secret}` : String(secret || "");
}

export const HOME_PAGE = { admin: "admin.html", captain: "captain.html", parent: "parent.html" };

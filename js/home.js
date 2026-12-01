import { requireRole, logout } from "./session.js";

// Shared setup for the signed-in pages: checks the role, fills the header, wires Log out.
export async function initHome(role) {
  const { profile, school } = await requireRole(role);
  document.getElementById("top-school").textContent = `${school.name} (${school.code})`;
  const name = document.getElementById("person-name");
  if (name) name.textContent = profile.name || "there";
  const login = document.getElementById("person-login");
  if (login) login.textContent = profile.loginId || "";
  document.getElementById("logout").addEventListener("click", logout);
  document.querySelector(".screen").hidden = false;
  return { profile, school };
}

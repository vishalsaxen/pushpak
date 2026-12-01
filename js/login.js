import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase.js";
import { getSchool, clearSchool } from "./school.js";
import { loadProfile } from "./session.js";
import {
  checkLoginId,
  checkSecret,
  loginEmail,
  loginPassword,
  HOME_PAGE,
  ROLE_LABELS,
} from "./accounts.js";

const school = getSchool();
if (!school) {
  // No school selected yet: send the user back to the first page.
  window.location.replace("index.html");
} else {
  document.getElementById("school-name").textContent = school.name;
  document.getElementById("school-code").textContent = school.code;
}

document.getElementById("change-school").addEventListener("click", () => {
  clearSchool();
  window.location.href = "index.html";
});

const ROLES = {
  parent: {
    title: "Welcome, parent",
    sub: "Track your child's bus live",
    cta: "Login as Parent",
    help: "Forgot password?",
    fields: [
      { label: "Mobile number", type: "tel", placeholder: "98765 43210", autocomplete: "tel", inputmode: "numeric" },
      { label: "Password", type: "password", placeholder: "Enter password", autocomplete: "current-password" },
    ],
  },
  captain: {
    title: "Captain login",
    sub: "Start and manage your route",
    cta: "Login as Captain",
    help: "Forgot PIN? Contact admin",
    fields: [
      { label: "Captain ID", type: "text", placeholder: "e.g. CAP-0007", autocomplete: "username" },
      { label: "PIN", type: "password", placeholder: "4-digit PIN", autocomplete: "current-password", inputmode: "numeric", maxlength: 4 },
    ],
  },
  admin: {
    title: "Admin console",
    sub: "Manage buses, routes and students",
    cta: "Login as Admin",
    help: "Forgot password?",
    fields: [
      { label: "Email", type: "email", placeholder: "name@school.edu", autocomplete: "username" },
      { label: "Password", type: "password", placeholder: "Enter password", autocomplete: "current-password" },
    ],
  },
};

const tabs = [...document.querySelectorAll(".tabs [data-role]")];
const message = document.getElementById("login-message");
let current = "parent";

function showMessage(text, type = "error") {
  message.textContent = text;
  message.className = `message ${type}`;
}

function render() {
  const role = ROLES[current];
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.role === current)));
  document.getElementById("login-title").textContent = role.title;
  document.getElementById("login-sub").textContent = role.sub;
  document.getElementById("login-btn").textContent = role.cta;
  document.getElementById("login-help").textContent = role.help;
  role.fields.forEach((f, i) => {
    document.getElementById(`label-${i + 1}`).textContent = f.label;
    const input = document.getElementById(`field-${i + 1}`);
    input.value = "";
    input.type = f.type;
    input.placeholder = f.placeholder;
    input.autocomplete = f.autocomplete;
    if (f.inputmode) input.inputMode = f.inputmode; else input.removeAttribute("inputmode");
    if (f.maxlength) input.maxLength = f.maxlength; else input.removeAttribute("maxlength");
  });
  showMessage("", "");
}

tabs.forEach((t) => t.addEventListener("click", () => { current = t.dataset.role; render(); }));
render();

const loginBtn = document.getElementById("login-btn");

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("field-1").value.trim();
  const secret = document.getElementById("field-2").value.trim();
  const [f1, f2] = ROLES[current].fields;
  if (!id || !secret) {
    showMessage(`Please enter your ${f1.label.toLowerCase()} and ${f2.label.toLowerCase()}.`);
    return;
  }
  const problem = checkLoginId(current, id) || checkSecret(current, secret);
  if (problem) {
    showMessage(problem);
    return;
  }

  const role = current;
  loginBtn.disabled = true;
  loginBtn.textContent = "Signing in…";
  showMessage("", "");
  try {
    const cred = await signInWithEmailAndPassword(auth, loginEmail(role, id, school.code), loginPassword(role, secret));
    const profile = await loadProfile(cred.user.uid);
    let refusal = "";
    if (!profile) refusal = "This account isn't set up yet. Please contact your school admin.";
    else if (profile.schoolCode !== school.code) refusal = `This account doesn't belong to ${school.name}.`;
    else if (profile.role !== role) refusal = `This is a ${ROLE_LABELS[profile.role] || profile.role} account. Please use the ${ROLE_LABELS[profile.role] || profile.role} tab.`;
    else if (profile.active === false) refusal = "This account has been turned off. Please contact your school admin.";
    if (refusal) {
      await signOut(auth);
      showMessage(refusal);
      return;
    }
    window.location.href = HOME_PAGE[role];
  } catch (err) {
    console.error(err);
    const code = err && err.code;
    if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email"].includes(code)) {
      showMessage(`Wrong ${f1.label.toLowerCase()} or ${f2.label.toLowerCase()}. Please try again.`);
    } else if (code === "auth/too-many-requests") {
      showMessage("Too many attempts. Please wait a few minutes and try again.");
    } else if (code === "auth/network-request-failed") {
      showMessage("No internet connection. Please check and try again.");
    } else {
      showMessage("Something went wrong while signing in. Please try again.");
    }
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = ROLES[current].cta;
  }
});

document.getElementById("login-help").addEventListener("click", async (e) => {
  e.preventDefault();
  if (current === "captain") {
    showMessage("Please ask your school admin to reset your PIN.", "info");
  } else if (current === "parent") {
    showMessage("Forgot your password? Please ask your school admin to reset it. OTP login is coming soon.", "info");
  } else {
    const email = document.getElementById("field-1").value.trim();
    if (checkLoginId("admin", email)) {
      showMessage("Type your email above, then tap \"Forgot password?\" again.", "info");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      console.error(err);
    }
    // Same message either way, so this can't be used to check which emails have accounts.
    showMessage("If that email has an admin account, a reset link is on its way.", "info");
  }
});

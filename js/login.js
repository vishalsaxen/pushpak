import { getSchool, clearSchool } from "./school.js";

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
    help: "Get OTP instead",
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

document.getElementById("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const a = document.getElementById("field-1").value.trim();
  const b = document.getElementById("field-2").value.trim();
  const [f1, f2] = ROLES[current].fields;
  if (!a || !b) {
    showMessage(`Please enter your ${f1.label.toLowerCase()} and ${f2.label.toLowerCase()}.`);
    return;
  }
  // Sign-in is not connected to Firebase yet; that comes in the next step.
  showMessage("Login isn't connected yet. This screen is a preview.", "info");
});

document.getElementById("login-help").addEventListener("click", (e) => {
  e.preventDefault();
  showMessage("This option is coming soon.", "info");
});

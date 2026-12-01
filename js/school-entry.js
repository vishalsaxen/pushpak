import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";
import { normalizeCode, normalizeName, saveSchool, getSchool } from "./school.js";

const form = document.getElementById("school-form");
const nameInput = document.getElementById("school-name");
const codeInput = document.getElementById("school-code");
const submitBtn = document.getElementById("submit-btn");
const message = document.getElementById("message");

// ---- School name suggestions -------------------------------------------
// Names come from one public document, directory/schools, field "names" (array).
// Codes live only in schools/{CODE}, which the app can read one at a time but never list.
const list = document.getElementById("school-suggestions");
let schoolNames = [];
let activeIndex = -1;

getDoc(doc(db, "directory", "schools"))
  .then((snap) => {
    const names = snap.exists() ? snap.data().names : [];
    schoolNames = (Array.isArray(names) ? names : [])
      .filter((n) => typeof n === "string" && n.trim())
      .map((n) => n.trim())
      .sort((a, b) => a.localeCompare(b));
  })
  .catch((err) => console.warn("Could not load school names", err));

function closeSuggestions() {
  list.hidden = true;
  list.innerHTML = "";
  activeIndex = -1;
  nameInput.setAttribute("aria-expanded", "false");
  nameInput.removeAttribute("aria-activedescendant");
}

function pick(name) {
  nameInput.value = name;
  closeSuggestions();
  codeInput.focus();
}

function renderSuggestions() {
  const typed = normalizeName(nameInput.value);
  if (!typed) return closeSuggestions();
  const matches = schoolNames.filter((n) => normalizeName(n).startsWith(typed)).slice(0, 8);
  if (!matches.length) return closeSuggestions();
  list.innerHTML = "";
  matches.forEach((name, i) => {
    const li = document.createElement("li");
    li.id = `school-option-${i}`;
    li.setAttribute("role", "option");
    const strong = document.createElement("strong");
    strong.textContent = name.slice(0, typed.length);
    li.append(strong, name.slice(typed.length));
    // mousedown fires before the input loses focus
    li.addEventListener("mousedown", (e) => { e.preventDefault(); pick(name); });
    list.appendChild(li);
  });
  activeIndex = -1;
  list.hidden = false;
  nameInput.setAttribute("aria-expanded", "true");
}

function highlight(i) {
  const items = [...list.children];
  if (!items.length) return;
  activeIndex = (i + items.length) % items.length;
  items.forEach((li, j) => li.setAttribute("aria-selected", String(j === activeIndex)));
  nameInput.setAttribute("aria-activedescendant", items[activeIndex].id);
}

nameInput.addEventListener("input", renderSuggestions);
nameInput.addEventListener("blur", closeSuggestions);
nameInput.addEventListener("keydown", (e) => {
  if (list.hidden) return;
  if (e.key === "ArrowDown") { e.preventDefault(); highlight(activeIndex + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); highlight(activeIndex - 1); }
  else if (e.key === "Enter" && activeIndex >= 0) { e.preventDefault(); pick(list.children[activeIndex].textContent); }
  else if (e.key === "Escape") { closeSuggestions(); }
});

// Prefill from the last school used on this device.
const saved = getSchool();
if (saved) {
  nameInput.value = saved.name || "";
  codeInput.value = saved.code || "";
}

function showMessage(text, type = "error") {
  message.textContent = text;
  message.className = `message ${type}`;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  const code = normalizeCode(codeInput.value);

  if (!name || !code) {
    showMessage("Please enter both the School Name and the School Code.");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Checking…";
  showMessage("", "");

  try {
    // Each school is a document in the "schools" collection whose ID is the code.
    const snap = await getDoc(doc(db, "schools", code));
    if (!snap.exists()) {
      showMessage("We couldn't find a school with that code. Please check and try again.");
      return;
    }
    const school = snap.data();
    if (school.active === false) {
      showMessage("This school's access is currently disabled. Please contact your administrator.");
      return;
    }
    if (normalizeName(school.name) !== normalizeName(name)) {
      showMessage("The School Name doesn't match this code. Please check and try again.");
      return;
    }

    saveSchool({ code, name: school.name });
    showMessage(`Welcome, ${school.name}! Taking you to login…`, "success");
    window.location.href = "login.html";
  } catch (err) {
    console.error(err);
    showMessage("Something went wrong while checking the code. Please try again.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Continue";
  }
});

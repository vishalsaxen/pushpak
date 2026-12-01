import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";
import { normalizeCode, normalizeName, saveSchool, getSchool } from "./school.js";

const form = document.getElementById("school-form");
const nameInput = document.getElementById("school-name");
const codeInput = document.getElementById("school-code");
const submitBtn = document.getElementById("submit-btn");
const message = document.getElementById("message");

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

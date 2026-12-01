import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";
import { firebaseConfig } from "./firebase-config.js";
import { initHome } from "./home.js";
import {
  checkLoginId,
  checkSecret,
  displayLoginId,
  loginEmail,
  loginPassword,
  ROLE_LABELS,
} from "./accounts.js";

const FORM = {
  captain: {
    idLabel: "Captain ID",
    idPlaceholder: "e.g. CAP-0007",
    idMode: "text",
    secretLabel: "4-digit PIN",
    secretPlaceholder: "e.g. 4821",
    secretMode: "numeric",
    secretMax: 4,
    hint: "Give the captain their Captain ID and PIN. They can't change the PIN themselves yet.",
  },
  parent: {
    idLabel: "Mobile number",
    idPlaceholder: "98765 43210",
    idMode: "tel",
    secretLabel: "Starting password",
    secretPlaceholder: "At least 6 characters",
    secretMode: "text",
    secretMax: null,
    hint: "Share the mobile number and this password with the parent.",
  },
};

const { profile: admin, school } = await initHome("admin");

const tabs = [...document.querySelectorAll(".tabs [data-role]")];
const form = document.getElementById("add-form");
const nameInput = document.getElementById("add-name");
const idInput = document.getElementById("add-id");
const secretInput = document.getElementById("add-secret");
const addBtn = document.getElementById("add-btn");
const message = document.getElementById("add-message");
let role = "captain";

function showMessage(text, type = "error") {
  message.textContent = text;
  message.className = `message ${type}`;
}

function renderForm() {
  const f = FORM[role];
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.role === role)));
  document.getElementById("add-id-label").textContent = f.idLabel;
  document.getElementById("add-secret-label").textContent = f.secretLabel;
  document.getElementById("add-secret-hint").textContent = f.hint;
  idInput.placeholder = f.idPlaceholder;
  idInput.type = f.idMode === "tel" ? "tel" : "text";
  secretInput.placeholder = f.secretPlaceholder;
  secretInput.inputMode = f.secretMode;
  if (f.secretMax) secretInput.maxLength = f.secretMax; else secretInput.removeAttribute("maxlength");
  addBtn.textContent = `Add ${ROLE_LABELS[role]}`;
  showMessage("", "");
}

tabs.forEach((t) => t.addEventListener("click", () => { role = t.dataset.role; renderForm(); }));
renderForm();

// Creating a login with the normal Firebase app would sign the admin out and the new
// person in. A short-lived second app instance creates the login without touching
// the admin's own session.
async function createLogin(email, password) {
  const temp = initializeApp(firebaseConfig, `create-${Date.now()}`);
  try {
    const tempAuth = getAuth(temp);
    const cred = await createUserWithEmailAndPassword(tempAuth, email, password);
    await signOut(tempAuth);
    return cred.user.uid;
  } finally {
    await deleteApp(temp);
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = nameInput.value.trim().replace(/\s+/g, " ");
  const id = idInput.value.trim();
  const secret = secretInput.value.trim();
  if (!name || !id || !secret) {
    showMessage("Please fill in all three fields.");
    return;
  }
  const problem = checkLoginId(role, id) || checkSecret(role, secret);
  if (problem) {
    showMessage(problem);
    return;
  }

  addBtn.disabled = true;
  addBtn.textContent = "Adding…";
  showMessage("", "");
  const loginId = displayLoginId(role, id);
  try {
    const uid = await createLogin(loginEmail(role, id, school.code), loginPassword(role, secret));
    await setDoc(doc(db, "users", uid), {
      role,
      name,
      loginId,
      schoolCode: school.code,
      active: true,
      createdBy: admin.uid,
      createdAt: serverTimestamp(),
    });
    showMessage(`${ROLE_LABELS[role]} ${name} added. They log in with ${loginId}.`, "success");
    form.reset();
    await loadPeople();
  } catch (err) {
    console.error(err);
    if (err && err.code === "auth/email-already-in-use") {
      showMessage(`A ${ROLE_LABELS[role].toLowerCase()} with ${loginId} already exists at this school.`);
    } else if (err && err.code === "auth/operation-not-allowed") {
      showMessage("Email/Password sign-in is turned off in Firebase Authentication.");
    } else if (err && err.code === "permission-denied") {
      showMessage("The login was created, but saving the person was refused. Check the Firestore rules are published.");
    } else {
      showMessage("Couldn't add this person. Please try again.");
    }
  } finally {
    addBtn.disabled = false;
    addBtn.textContent = `Add ${ROLE_LABELS[role]}`;
  }
});

// ---- People list ---------------------------------------------------------
const list = document.getElementById("people");
const empty = document.getElementById("people-empty");

async function loadPeople() {
  const snap = await getDocs(query(collection(db, "users"), where("schoolCode", "==", school.code)));
  const people = snap.docs
    .map((d) => ({ uid: d.id, ...d.data() }))
    .filter((p) => p.role === "captain" || p.role === "parent")
    .sort((a, b) => a.role.localeCompare(b.role) || String(a.name).localeCompare(String(b.name)));
  list.innerHTML = "";
  empty.hidden = people.length > 0;
  for (const p of people) {
    const li = document.createElement("li");
    li.className = p.active === false ? "off" : "";
    const info = document.createElement("div");
    info.className = "person";
    const n = document.createElement("strong");
    n.textContent = p.name || "(no name)";
    const meta = document.createElement("span");
    meta.textContent = `${ROLE_LABELS[p.role]} · ${p.loginId || ""}${p.active === false ? " · Off" : ""}`;
    info.append(n, meta);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "small-btn";
    btn.textContent = p.active === false ? "Turn on" : "Turn off";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await updateDoc(doc(db, "users", p.uid), { active: p.active === false });
        await loadPeople();
      } catch (err) {
        console.error(err);
        btn.disabled = false;
      }
    });
    li.append(info, btn);
    list.appendChild(li);
  }
}

loadPeople().catch((err) => {
  console.error(err);
  empty.hidden = false;
  empty.textContent = "Couldn't load the list. Check that the Firestore rules are published.";
});

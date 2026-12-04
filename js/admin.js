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
  deleteField,
  deleteDoc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  ref as dbRef,
  get as dbGet,
  set as dbSet,
  remove as dbRemove,
  onValue,
  off,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { db, rtdb } from "./firebase.js";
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
import {
  ago,
  busIcon,
  busState,
  clockTime,
  createMap,
  kmh,
  schoolPath,
  stateLabel,
  stopIcon,
  trailPoints,
} from "./live.js";
import { setupAlertsControl, tripAlert } from "./alerts.js";
import {
  absenceItem,
  addDays,
  byKind,
  coversDay,
  dayKey,
  legSummary,
  noticeLine,
  noticeTitle,
  prettyDay,
  seenStore,
  watchAbsences,
} from "./absences.js";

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
const busInput = document.getElementById("add-bus");
const linkSelect = document.getElementById("add-link");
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
  document.getElementById("bus-field").hidden = role !== "captain";
  document.getElementById("link-field").hidden = role !== "parent";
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
  if (role === "parent" && !linkSelect.value && captains.length) {
    showMessage("Choose the bus this parent's child travels on.");
    return;
  }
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
    const record = {
      role,
      name,
      loginId,
      schoolCode: school.code,
      active: true,
      createdBy: admin.uid,
      createdAt: serverTimestamp(),
    };
    if (role === "captain") record.busNo = busInput.value.trim().slice(0, 40);
    const link = role === "parent" ? captains.find((c) => c.uid === linkSelect.value) : null;
    if (link) {
      record.captainUid = link.uid;
      record.captainName = link.name || "";
    }
    await setDoc(doc(db, "users", uid), record);
    await syncAccess({ uid, ...record }).catch((err) => console.error(err));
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

// ---- Live tracking access ------------------------------------------------
// Realtime Database rules can't read Firestore, so the console mirrors who may do what:
//   schools/{CODE}/captains/{uid} = true          -> this captain may share location
//   schools/{CODE}/parents/{uid}  = captainUid    -> this parent may see that captain's bus
const accessPath = (kind, uid) => dbRef(rtdb, schoolPath(school.code, kind, uid));

function liveWarning(text) {
  const w = document.getElementById("live-warning");
  w.textContent = text;
  w.hidden = !text;
}

function noLiveAccess(err) {
  console.error(err);
  liveWarning(
    "Live tracking isn't switched on for your admin account yet. The Pushpak owner needs to add you under schools > " +
      `${school.code} > admins in Firebase Realtime Database (see the setup guide).`,
  );
}

// Brings one person's tracking access in line with their Firestore record.
async function syncAccess(p) {
  if (p.role === "captain") {
    await dbSet(accessPath("captains", p.uid), p.active !== false);
  } else if (p.role === "parent") {
    if (p.active !== false && p.captainUid) await dbSet(accessPath("parents", p.uid), p.captainUid);
    else await dbRemove(accessPath("parents", p.uid));
  }
}

// Fixes every difference in one go (also covers people added before live tracking existed).
async function syncAll(people) {
  let current;
  try {
    const [c, pa] = await Promise.all([
      dbGet(dbRef(rtdb, schoolPath(school.code, "captains"))),
      dbGet(dbRef(rtdb, schoolPath(school.code, "parents"))),
    ]);
    current = { captain: c.val() || {}, parent: pa.val() || {} };
  } catch (err) {
    noLiveAccess(err);
    return;
  }
  liveWarning("");
  const jobs = [];
  for (const p of people) {
    const have = current[p.role] ? current[p.role][p.uid] : undefined;
    const want =
      p.role === "captain" ? p.active !== false : p.active !== false && p.captainUid ? p.captainUid : undefined;
    if (have !== want) jobs.push(syncAccess(p));
  }
  await Promise.all(jobs).catch((err) => console.error(err));
}

// ---- People list ---------------------------------------------------------
const list = document.getElementById("people");
const empty = document.getElementById("people-empty");
let captains = [];

function fillLinkSelect() {
  const keep = linkSelect.value;
  linkSelect.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = captains.length ? "Choose a captain…" : "Add a captain first";
  linkSelect.appendChild(none);
  for (const c of captains) {
    const o = document.createElement("option");
    o.value = c.uid;
    o.textContent = captainLabel(c);
    linkSelect.appendChild(o);
  }
  linkSelect.value = captains.some((c) => c.uid === keep) ? keep : "";
}

function captainLabel(c) {
  return `${c.name || "(no name)"}${c.busNo ? ` · Bus ${c.busNo}` : ""}${c.active === false ? " (off)" : ""}`;
}

// A small dropdown on each parent row to change which bus they follow.
function parentLinkControl(p) {
  const sel = document.createElement("select");
  sel.className = "row-select";
  sel.setAttribute("aria-label", `Bus for ${p.name || "parent"}`);
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "No bus linked";
  sel.appendChild(none);
  for (const c of captains) {
    const o = document.createElement("option");
    o.value = c.uid;
    o.textContent = captainLabel(c);
    sel.appendChild(o);
  }
  sel.value = p.captainUid || "";
  sel.addEventListener("change", async () => {
    sel.disabled = true;
    const c = captains.find((x) => x.uid === sel.value);
    const patch = { captainUid: c ? c.uid : "", captainName: c ? c.name || "" : "" };
    try {
      await updateDoc(doc(db, "users", p.uid), patch);
      await syncAccess({ ...p, ...patch });
      await loadPeople();
    } catch (err) {
      console.error(err);
      sel.disabled = false;
      sel.value = p.captainUid || "";
    }
  });
  return sel;
}

// "Stop: set / not set" on each parent row, with a small map to set or change it.
function parentStopControl(p) {
  const wrap = document.createElement("div");
  wrap.className = "row-stop";
  const hasStop = p.stop && typeof p.stop.lat === "number";
  const label = document.createElement("span");
  label.textContent = hasStop ? `Stop set${p.stop.setBy === "parent" ? " by parent" : ""}` : "Stop not set";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "link-btn";
  btn.textContent = hasStop ? "Change stop" : "Set stop";
  wrap.append(label, btn);
  btn.addEventListener("click", () => openStopPicker(wrap, p));
  return wrap;
}

let openPicker = null;
function openStopPicker(wrap, p) {
  if (openPicker) openPicker.close();
  const box = document.createElement("div");
  box.className = "stop-picker";
  const mapDiv = document.createElement("div");
  mapDiv.className = "map map-picker";
  mapDiv.id = `pick-${p.uid}`;
  const hint = document.createElement("small");
  hint.className = "hint";
  hint.textContent = "Tap the map at the child's pick-up point, or drag the 🏠.";
  const actions = document.createElement("div");
  actions.className = "stop-actions";
  const save = document.createElement("button");
  save.type = "button";
  save.className = "small-btn";
  save.textContent = "Save stop";
  save.disabled = true;
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "link-btn";
  cancel.textContent = "Cancel";
  actions.append(save, cancel);
  const hasStop = p.stop && typeof p.stop.lat === "number";
  if (hasStop) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "link-btn";
    clear.textContent = "Remove stop";
    clear.addEventListener("click", () => store(deleteField()));
    actions.appendChild(clear);
  }
  box.append(mapDiv, hint, actions);
  // Full width under the person's row, so the map has room on phones.
  wrap.closest("li").appendChild(box);

  const pickMap = createMap(mapDiv.id);
  let pos = hasStop ? { lat: p.stop.lat, lng: p.stop.lng } : null;
  let pin = null;
  function place(ll) {
    pos = { lat: ll.lat, lng: ll.lng };
    if (!pin) {
      pin = L.marker(ll, { icon: stopIcon(), draggable: true }).addTo(pickMap);
      pin.on("dragend", () => place(pin.getLatLng()));
    } else pin.setLatLng(ll);
    save.disabled = false;
  }
  if (pos) {
    place(pos);
    save.disabled = true;
    pickMap.setView([pos.lat, pos.lng], 16);
  } else {
    // Start near this parent's bus if it is on the map.
    const live = p.captainUid && liveAll[p.captainUid];
    if (live && typeof live.lat === "number") pickMap.setView([live.lat, live.lng], 14);
  }
  pickMap.on("click", (e) => place(e.latlng));

  async function store(value) {
    save.disabled = true;
    try {
      await updateDoc(doc(db, "users", p.uid), { stop: value });
      close();
      await loadPeople();
    } catch (err) {
      console.error(err);
      hint.textContent =
        err && err.code === "permission-denied"
          ? "Saving was refused. Publish the latest Firestore rules first."
          : "Couldn't save. Please try again.";
      save.disabled = false;
    }
  }
  save.addEventListener("click", () =>
    pos && store({ lat: Math.round(pos.lat * 1e6) / 1e6, lng: Math.round(pos.lng * 1e6) / 1e6, setBy: "admin" }),
  );
  function close() {
    pickMap.remove();
    box.remove();
    openPicker = null;
  }
  cancel.addEventListener("click", close);
  openPicker = { close };
}

// An inline bus-number box on each captain row.
function busNoControl(p) {
  const input = document.createElement("input");
  input.className = "row-input";
  input.placeholder = "Bus no.";
  input.maxLength = 40;
  input.value = p.busNo || "";
  input.setAttribute("aria-label", `Bus number for ${p.name || "captain"}`);
  input.addEventListener("change", async () => {
    input.disabled = true;
    try {
      await updateDoc(doc(db, "users", p.uid), { busNo: input.value.trim().slice(0, 40) });
      await loadPeople();
    } catch (err) {
      console.error(err);
      input.disabled = false;
    }
  });
  return input;
}

async function loadPeople() {
  const snap = await getDocs(query(collection(db, "users"), where("schoolCode", "==", school.code)));
  const people = snap.docs
    .map((d) => ({ uid: d.id, ...d.data() }))
    .filter((p) => p.role === "captain" || p.role === "parent")
    .sort((a, b) => a.role.localeCompare(b.role) || String(a.name).localeCompare(String(b.name)));
  captains = people.filter((p) => p.role === "captain");
  fillLinkSelect();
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
    info.appendChild(p.role === "parent" ? parentLinkControl(p) : busNoControl(p));
    if (p.role === "parent") info.appendChild(parentStopControl(p));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "small-btn";
    btn.textContent = p.active === false ? "Turn on" : "Turn off";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const active = p.active === false;
        await updateDoc(doc(db, "users", p.uid), { active });
        await syncAccess({ ...p, active }).catch((err) => console.error(err));
        await loadPeople();
      } catch (err) {
        console.error(err);
        btn.disabled = false;
      }
    });
    li.append(info, btn);
    list.appendChild(li);
  }
  renderBuses();
  renderAbsences();
  await syncAll(people);
}

// ---- Live map ------------------------------------------------------------
const map = createMap("map");
const markers = new Map();
const busList = document.getElementById("buses");
const busEmpty = document.getElementById("buses-empty");
const trailLine = L.polyline([], { color: "#0F1E3D", weight: 4, opacity: 0.6 }).addTo(map);
let liveAll = {};
let selected = null;
let trailRef = null;
let fitted = false;

function selectBus(uid) {
  if (trailRef) off(trailRef);
  trailLine.setLatLngs([]);
  selected = uid;
  trailRef = dbRef(rtdb, schoolPath(school.code, "trail", uid));
  onValue(trailRef, (snap) => trailLine.setLatLngs(trailPoints(snap.val())), () => {});
  const live = liveAll[uid];
  if (live && typeof live.lat === "number") map.setView([live.lat, live.lng], Math.max(map.getZoom(), 15));
  renderBuses();
}

function renderBuses() {
  const now = Date.now();
  const ids = new Set([...captains.map((c) => c.uid), ...Object.keys(liveAll)]);
  const rows = [...ids].map((uid) => {
    const c = captains.find((x) => x.uid === uid) || {};
    const live = liveAll[uid] || null;
    return { uid, c, live, state: busState(live, now) };
  });
  const order = { live: 0, stale: 1, idle: 2 };
  rows.sort((a, b) => order[a.state] - order[b.state] || String(a.c.name || "").localeCompare(String(b.c.name || "")));

  busList.innerHTML = "";
  busEmpty.hidden = rows.length > 0;
  const points = [];
  for (const { uid, c, live, state } of rows) {
    const name = c.name || (live && live.name) || "Captain";
    const bus = c.busNo || (live && live.bus) || "";
    const title = `${name}${bus ? ` · Bus ${bus}` : ""}`;
    const hasPos = live && typeof live.lat === "number";

    const li = document.createElement("li");
    li.className = `bus-row ${state}${uid === selected ? " selected" : ""}`;
    const dot = document.createElement("span");
    dot.className = `status-dot ${state}`;
    const info = document.createElement("div");
    info.className = "person";
    const n = document.createElement("strong");
    n.textContent = title;
    const meta = document.createElement("span");
    const speed = state === "live" ? kmh(live.speed) : null;
    const since = state !== "idle" && live.tripStart ? ` since ${clockTime(live.tripStart)}` : "";
    meta.textContent = `${stateLabel(state)}${since}${hasPos ? ` · ${ago(live.ts, now)}` : ""}${speed !== null ? ` · ${speed} km/h` : ""}`;
    info.append(n, meta);
    li.append(dot, info);
    if (hasPos) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "small-btn";
      btn.textContent = "Show";
      btn.addEventListener("click", () => selectBus(uid));
      li.appendChild(btn);
    }
    busList.appendChild(li);

    if (hasPos) {
      const ll = [live.lat, live.lng];
      if (state !== "idle") points.push(ll);
      let m = markers.get(uid);
      if (!m) {
        m = L.marker(ll).addTo(map);
        m.on("click", () => selectBus(uid));
        markers.set(uid, m);
      }
      m.setLatLng(ll).setIcon(busIcon(state)).bindTooltip(`${title} · ${stateLabel(state)}`);
    }
  }
  for (const [uid, m] of markers) {
    if (!liveAll[uid] || typeof liveAll[uid].lat !== "number") {
      map.removeLayer(m);
      markers.delete(uid);
    }
  }
  // First time we have positions, zoom to show every bus on a trip (or every known bus).
  if (!fitted) {
    const all = points.length ? points : [...markers.values()].map((m) => m.getLatLng());
    if (all.length) {
      map.fitBounds(L.latLngBounds(all).pad(0.2), { maxZoom: 15 });
      fitted = true;
    }
  }
}
setInterval(renderBuses, 15000);

// ---- Trip start alerts ---------------------------------------------------
setupAlertsControl(document.getElementById("alerts"));
const toast = document.getElementById("trip-toast");
let toastTimer = null;
let firstLiveSnapshot = true;

function announceTripStart(uid, live) {
  const c = captains.find((x) => x.uid === uid) || {};
  const name = c.name || live.name || "A captain";
  const bus = c.busNo || live.bus || "";
  const title = `${bus ? `Bus ${bus}` : name} started a trip`;
  const body = `${name}${bus ? ` (Bus ${bus})` : ""} tapped Start trip at ${clockTime(live.tripStart)}.`;
  toast.textContent = body;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 30000);
  tripAlert(title, body, `trip-${uid}`);
}

onValue(
  dbRef(rtdb, schoolPath(school.code, "live")),
  (snap) => {
    const next = snap.val() || {};
    // Only trips that start while the console is open count as new (not ones already running on load).
    if (!firstLiveSnapshot) {
      for (const [uid, live] of Object.entries(next)) {
        const before = liveAll[uid];
        if (live && live.onTrip && live.tripStart && (!before || before.tripStart !== live.tripStart)) {
          announceTripStart(uid, live);
        }
      }
    }
    firstLiveSnapshot = false;
    liveAll = next;
    renderBuses();
  },
  noLiveAccess,
);

// ---- Children not coming ---------------------------------------------------
// `var` so these exist if loadPeople() finishes before this part of the file runs.
var absences = [];
var absSeen = seenStore(`admin.${school.code}.${admin.uid}`);
var absToday = dayKey();
var absToastTimer = null;
var absTidied = false;

function busLabelFor(captainUid) {
  if (!captainUid) return "No bus linked";
  const c = captains.find((x) => x.uid === captainUid);
  if (!c) return "Bus: unknown captain";
  return c.busNo ? `Bus ${c.busNo} (${c.name || "captain"})` : `Captain ${c.name || ""}`.trim();
}

function renderAbsences() {
  if (!absences) return;
  const today = dayKey();
  const tomorrow = addDays(today, 1);
  const lists = { today: [], tomorrow: [], later: [] };
  for (const a of absences) {
    if (coversDay(a, today)) lists.today.push(a);
    else if (coversDay(a, tomorrow)) lists.tomorrow.push(a);
    else lists.later.push(a);
  }
  for (const a of lists.today) if (coversDay(a, tomorrow)) lists.tomorrow.push(a);
  lists.today.sort(byKind);
  lists.tomorrow.sort(byKind);
  document.getElementById("abs-today-title").textContent = `Today · ${prettyDay(today)} (${lists.today.length})`;
  document.getElementById("abs-tomorrow-title").textContent = `Tomorrow · ${prettyDay(tomorrow)} (${lists.tomorrow.length})`;
  document.getElementById("abs-today-legs").textContent = legSummary(lists.today);
  document.getElementById("abs-tomorrow-legs").textContent = legSummary(lists.tomorrow);
  for (const key of ["today", "tomorrow", "later"]) {
    const ul = document.getElementById(`abs-${key}`);
    ul.innerHTML = "";
    for (const a of lists[key]) {
      ul.appendChild(
        absenceItem(a, {
          today,
          isNew: absSeen.isNew(a.id),
          showBus: busLabelFor(a.captainUid),
          onRemove: { label: "Remove", run: (x) => deleteDoc(doc(db, "absences", x.id)) },
        }),
      );
    }
  }
  document.getElementById("abs-today-empty").hidden = lists.today.length > 0;
  document.getElementById("abs-tomorrow-empty").hidden = lists.tomorrow.length > 0;
  document.getElementById("abs-later-wrap").hidden = lists.later.length === 0;
}

function announceAbsences(fresh) {
  if (!fresh.length) return;
  const today = dayKey();
  const lines = fresh.map((a) => noticeLine(a, today, busLabelFor(a.captainUid)));
  const title = fresh.length === 1 ? noticeTitle(fresh[0]) : `${fresh.length} new bus changes`;
  const t = document.getElementById("abs-toast");
  t.textContent = fresh.length === 1 ? lines[0] : `${title}: ${lines.join("; ")}`;
  t.hidden = false;
  clearTimeout(absToastTimer);
  absToastTimer = setTimeout(() => (t.hidden = true), 60000);
  tripAlert(title, lines.join("\n"), `absence-${school.code}`, "chime");
}

watchAbsences(
  "schoolCode",
  school.code,
  (current, all) => {
    document.getElementById("abs-error").hidden = true;
    absences = current;
    renderAbsences();
    announceAbsences(current.filter((a) => absSeen.isNew(a.id)));
    setTimeout(() => absSeen.save(current.map((a) => a.id)), 0);
    // Tidy up: notices whose last day was more than a week ago are no longer needed.
    if (!absTidied) {
      absTidied = true;
      const cutoff = addDays(dayKey(), -7);
      for (const a of all) {
        if (typeof a.to === "string" && a.to < cutoff) deleteDoc(doc(db, "absences", a.id)).catch(() => {});
      }
    }
  },
  (err) => {
    console.error(err);
    const e = document.getElementById("abs-error");
    e.hidden = false;
    e.textContent =
      err && err.code === "permission-denied"
        ? "Couldn't load absences. Publish the latest Firestore rules (see the setup guide)."
        : "Couldn't load absences. Check your internet and reload the page.";
  },
);

setInterval(() => {
  if (dayKey() !== absToday) {
    absToday = dayKey();
    renderAbsences();
  }
}, 60000);

loadPeople().catch((err) => {
  console.error(err);
  empty.hidden = false;
  empty.textContent = "Couldn't load the list. Check that the Firestore rules are published.";
});

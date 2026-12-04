import {
  ref,
  get,
  set,
  update,
  remove,
  push,
  onValue,
  onDisconnect,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { rtdb } from "./firebase.js";
import { initHome } from "./home.js";
import { logout } from "./session.js";
import { busIcon, createMap, distance, kmh, ago, schoolPath } from "./live.js";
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

// How often positions are sent while on a trip.
const MIN_GAP_MS = 10 * 1000; // at most one update every 10 s...
const MIN_MOVE_M = 15; // ...and only if the bus moved at least 15 m,
const HEARTBEAT_MS = 30 * 1000; // but always at least every 30 s, so a parked bus still shows as live.
const TRAIL_STEP_M = 25; // a point is added to the drawn route every 25 m.
const POOR_ACCURACY_M = 150; // fixes worse than this are skipped unless nothing better arrives.

const { profile, school } = await initHome("captain");
const uid = profile.uid;
const liveRef = ref(rtdb, schoolPath(school.code, "live", uid));
const trailRef = ref(rtdb, schoolPath(school.code, "trail", uid));
const allowedRef = ref(rtdb, schoolPath(school.code, "captains", uid));
const busLabel = String(profile.busNo || "").trim();

const el = (id) => document.getElementById(id);
const tripBtn = el("trip-btn");
if (busLabel) el("person-bus").textContent = ` · Bus ${busLabel}`;

let allowed = false;
let onTrip = false;
let watchId = null;
let heartbeat = null;
let wakeLock = null;
let connected = true;
let lastFix = null; // latest GPS fix
let lastSent = null; // last fix written to the database
let lastSentAt = 0;
let lastTrail = null;

const map = createMap("map");
let marker = null;
const path = L.polyline([], { color: "#0F1E3D", weight: 4, opacity: 0.7 }).addTo(map);

function message(text, type = "error") {
  el("trip-message").textContent = text;
  el("trip-message").className = `message ${type}`;
}

function render() {
  const dot = el("trip-dot");
  if (!allowed) {
    dot.className = "status-dot idle";
    el("trip-title").textContent = "Tracking not switched on";
    el("trip-detail").textContent = "Ask your school admin to open the Admin console once. That switches tracking on for you.";
    tripBtn.disabled = true;
    tripBtn.textContent = "Start trip";
    return;
  }
  tripBtn.disabled = false;
  tripBtn.textContent = onTrip ? "End trip" : "Start trip";
  tripBtn.classList.toggle("cta-stop", onTrip);
  if (!onTrip) {
    dot.className = "status-dot idle";
    el("trip-title").textContent = "Not on a trip";
    el("trip-detail").textContent = "Tap Start trip when the bus leaves.";
  } else if (!lastSent) {
    dot.className = "status-dot stale";
    el("trip-title").textContent = "Finding your location…";
    el("trip-detail").textContent = "Stay near a window or outside if this takes long.";
  } else if (!connected) {
    dot.className = "status-dot stale";
    el("trip-title").textContent = "On trip · no internet";
    el("trip-detail").textContent = "Positions are saved and sent as soon as the internet is back.";
  } else {
    dot.className = "status-dot live";
    el("trip-title").textContent = "On trip · sharing live location";
    el("trip-detail").textContent = "Keep this screen open.";
  }
  el("stat-sent").textContent = lastSentAt ? ago(lastSentAt) : "–";
  const speed = lastFix ? kmh(lastFix.speed) : null;
  el("stat-speed").textContent = speed === null ? "–" : `${speed} km/h`;
  el("stat-acc").textContent = lastFix ? `± ${Math.round(lastFix.acc)} m` : "–";
}
setInterval(render, 5000);

function showOnMap(fix) {
  const ll = [fix.lat, fix.lng];
  if (!marker) {
    marker = L.marker(ll, { icon: busIcon("live") }).addTo(map);
    map.setView(ll, 16);
  } else {
    marker.setLatLng(ll);
    if (!map.getBounds().pad(-0.2).contains(ll)) map.panTo(ll);
  }
}

async function send(fix, force = false) {
  const now = Date.now();
  const gap = now - lastSentAt;
  if (!force && lastSent) {
    const moved = distance(lastSent, fix);
    const poor = fix.acc > POOR_ACCURACY_M;
    const due = (gap >= MIN_GAP_MS && moved >= MIN_MOVE_M && !poor) || gap >= HEARTBEAT_MS;
    if (!due) return;
  }
  const data = {
    lat: fix.lat,
    lng: fix.lng,
    acc: Math.round(fix.acc),
    ts: serverTimestamp(),
    onTrip: true,
    online: true,
  };
  if (typeof fix.speed === "number" && fix.speed >= 0) data.speed = Math.round(fix.speed * 10) / 10;
  if (typeof fix.heading === "number" && !Number.isNaN(fix.heading)) data.heading = Math.round(fix.heading);
  lastSent = fix;
  lastSentAt = now;
  try {
    await update(liveRef, data);
    if (!lastTrail || distance(lastTrail, fix) >= TRAIL_STEP_M) {
      lastTrail = fix;
      path.addLatLng([fix.lat, fix.lng]);
      await push(trailRef, { lat: fix.lat, lng: fix.lng, t: serverTimestamp() });
    }
    message("", "");
  } catch (err) {
    console.error(err);
    message("Couldn't send your location. If this keeps happening, tell your school admin.");
  }
  render();
}

function onPosition(pos) {
  const c = pos.coords;
  lastFix = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, speed: c.speed, heading: c.heading };
  showOnMap(lastFix);
  send(lastFix);
}

function onGeoError(err) {
  console.error(err);
  if (err.code === err.PERMISSION_DENIED) {
    message("Location is blocked for this site. Allow location in your browser settings, then tap Start trip again.");
    endTrip();
  } else if (err.code === err.POSITION_UNAVAILABLE) {
    message("Your phone can't find its location. Check that Location (GPS) is turned on.");
  }
  // Timeouts are retried automatically by watchPosition.
}

async function keepScreenOn() {
  if (!("wakeLock" in navigator) || !onTrip) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
  } catch (err) {
    console.warn("Wake lock not available", err);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && onTrip) {
    keepScreenOn();
    if (lastFix) send(lastFix, true);
  }
});

function startWatching() {
  if (!("geolocation" in navigator)) {
    message("This phone's browser can't share location. Try Chrome.");
    return false;
  }
  watchId = navigator.geolocation.watchPosition(onPosition, onGeoError, {
    enableHighAccuracy: true,
    maximumAge: 5000,
    timeout: 30000,
  });
  // When the bus stands still the phone may stop reporting, so send a heartbeat.
  heartbeat = setInterval(() => {
    if (lastFix && Date.now() - lastSentAt >= HEARTBEAT_MS) send(lastFix, true);
  }, 10000);
  keepScreenOn();
  // If the page closes or the phone loses its connection, viewers see "Signal lost" straight away.
  onDisconnect(liveRef).update({ online: false });
  return true;
}

function stopWatching() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  clearInterval(heartbeat);
  heartbeat = null;
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
  onDisconnect(liveRef).cancel().catch(() => {});
}

async function startTrip() {
  tripBtn.disabled = true;
  message("", "");
  try {
    await remove(trailRef);
    await set(liveRef, {
      onTrip: true,
      online: true,
      ts: serverTimestamp(),
      tripStart: serverTimestamp(),
      name: String(profile.name || "Captain").slice(0, 80),
      ...(busLabel ? { bus: busLabel.slice(0, 40) } : {}),
    });
  } catch (err) {
    console.error(err);
    message("Couldn't start the trip. Check your internet, or ask your school admin to open the Admin console once.");
    render();
    return;
  }
  onTrip = true;
  lastSent = null;
  lastSentAt = 0;
  lastTrail = null;
  path.setLatLngs([]);
  if (!startWatching()) await endTrip();
  render();
}

async function endTrip() {
  stopWatching();
  onTrip = false;
  render();
  try {
    await update(liveRef, { onTrip: false, online: false, ts: serverTimestamp() });
    message("Trip ended. Your location is no longer shared.", "success");
  } catch (err) {
    console.error(err);
  }
}

tripBtn.addEventListener("click", () => (onTrip ? endTrip() : startTrip()));

// Logging out during a trip ends the trip first.
const oldLogout = el("logout");
const logoutBtn = oldLogout.cloneNode(true);
oldLogout.replaceWith(logoutBtn);
logoutBtn.addEventListener("click", async () => {
  if (onTrip) await endTrip();
  logout();
});

onValue(ref(rtdb, ".info/connected"), (snap) => {
  connected = snap.val() === true;
  if (connected && onTrip) onDisconnect(liveRef).update({ online: false });
  render();
});

// The admin console switches tracking on for each captain (schools/{CODE}/captains/{uid} = true).
onValue(
  allowedRef,
  async (snap) => {
    const wasAllowed = allowed;
    allowed = snap.val() === true;
    if (!allowed && onTrip) await endTrip();
    if (allowed && !wasAllowed) await resumeIfOnTrip();
    render();
  },
  (err) => {
    console.error(err);
    message("Couldn't reach live tracking. Check your internet and reload the page.");
  },
);

// If the page was reloaded or the phone restarted the browser mid-trip, carry on.
async function resumeIfOnTrip() {
  try {
    const snap = await get(liveRef);
    const live = snap.val();
    if (live && live.onTrip && !onTrip) {
      onTrip = true;
      if (typeof live.lat === "number") {
        lastTrail = { lat: live.lat, lng: live.lng };
        showOnMap({ lat: live.lat, lng: live.lng });
      }
      const trail = (await get(trailRef)).val();
      if (trail) {
        const pts = Object.values(trail).sort((a, b) => (a.t || 0) - (b.t || 0));
        path.setLatLngs(pts.map((p) => [p.lat, p.lng]));
      }
      await update(liveRef, { online: true, ts: serverTimestamp() });
      if (startWatching()) message("Your trip is still running, so location sharing has resumed.", "success");
    }
  } catch (err) {
    console.error(err);
  }
  render();
}

// ---- Children not coming ---------------------------------------------------
// Parents mark days their child won't take the bus. New notices ring once on this phone
// (also ones sent while the page was closed) and stay on the list until their last day.
setupAlertsControl(el("alerts"));
const absSeen = seenStore(`captain.${uid}`);
let absences = [];
let absToday = dayKey();
let absToastTimer = null;

function renderAbsences() {
  const today = dayKey();
  const tomorrow = addDays(today, 1);
  const lists = { today: [], tomorrow: [], later: [] };
  for (const a of absences) {
    if (coversDay(a, today)) lists.today.push(a);
    else if (coversDay(a, tomorrow)) lists.tomorrow.push(a);
    else lists.later.push(a);
  }
  // A notice for today-and-tomorrow shows under Today only; list it again under Tomorrow too.
  for (const a of lists.today) if (coversDay(a, tomorrow)) lists.tomorrow.push(a);
  lists.today.sort(byKind);
  lists.tomorrow.sort(byKind);
  el("abs-today-title").textContent = `Today · ${prettyDay(today)}`;
  el("abs-tomorrow-title").textContent = `Tomorrow · ${prettyDay(tomorrow)}`;
  el("abs-today-legs").textContent = legSummary(lists.today);
  el("abs-tomorrow-legs").textContent = legSummary(lists.tomorrow);
  for (const key of ["today", "tomorrow", "later"]) {
    const ul = el(`abs-${key}`);
    ul.innerHTML = "";
    for (const a of lists[key]) ul.appendChild(absenceItem(a, { today, isNew: absSeen.isNew(a.id) }));
  }
  el("abs-today-empty").hidden = lists.today.length > 0;
  el("abs-tomorrow-empty").hidden = lists.tomorrow.length > 0;
  el("abs-later-wrap").hidden = lists.later.length === 0;
}

function announceAbsences(fresh) {
  if (!fresh.length) return;
  const today = dayKey();
  const lines = fresh.map((a) => noticeLine(a, today));
  const title = fresh.length === 1 ? noticeTitle(fresh[0]) : `${fresh.length} new bus changes`;
  const toast = el("abs-toast");
  toast.textContent = fresh.length === 1 ? lines[0] : `${title}: ${lines.join("; ")}`;
  toast.hidden = false;
  clearTimeout(absToastTimer);
  absToastTimer = setTimeout(() => (toast.hidden = true), 60000);
  tripAlert(title, lines.join("\n"), `absence-${uid}`, "chime");
}

watchAbsences(
  "captainUid",
  uid,
  (current) => {
    el("abs-error").hidden = true;
    absences = current;
    renderAbsences();
    announceAbsences(current.filter((a) => absSeen.isNew(a.id)));
    // "New" badges stay until the page is next opened; alerts don't repeat.
    setTimeout(() => absSeen.save(current.map((a) => a.id)), 0);
  },
  (err) => {
    console.error(err);
    el("abs-error").hidden = false;
    el("abs-error").textContent =
      err && err.code === "permission-denied"
        ? "Couldn't load absences. The school needs to publish the latest Firestore rules."
        : "Couldn't load absences. Check your internet and reload the page.";
  },
);

// Move the lists along at midnight.
setInterval(() => {
  if (dayKey() !== absToday) {
    absToday = dayKey();
    renderAbsences();
  }
}, 60000);

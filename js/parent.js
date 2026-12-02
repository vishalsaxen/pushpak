import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, rtdb } from "./firebase.js";
import { initHome } from "./home.js";
import {
  ago,
  busIcon,
  busState,
  clockTime,
  createMap,
  estimateArrival,
  formatDistance,
  kmh,
  schoolPath,
  stopIcon,
  trailWithTimes,
} from "./live.js";
import { setupAlertsControl, tripAlert } from "./alerts.js";

const { profile, school } = await initHome("parent");
const el = (id) => document.getElementById(id);
const captainUid = String(profile.captainUid || "").trim();

const map = createMap("map");
const path = L.polyline([], { color: "#0F1E3D", weight: 4, opacity: 0.6 }).addTo(map);
let marker = null;
let live = null;
let followed = false;

el("stat-captain").textContent = profile.captainName || "–";
setupAlertsControl(el("alerts"));

// Alert once per trip, when the captain taps Start trip (or within 15 minutes of it, if the page opens later).
const ALERT_WINDOW_MS = 15 * 60 * 1000;
const seenKey = `pushpak.tripSeen.${captainUid}`;
function seenTrip() {
  try {
    return Number(localStorage.getItem(seenKey) || 0);
  } catch {
    return 0;
  }
}
function markSeen(start) {
  try {
    localStorage.setItem(seenKey, String(start));
  } catch {
    /* ignore */
  }
}
function checkTripStart() {
  if (!live || !live.onTrip || !live.tripStart) return;
  const start = live.tripStart;
  if (start === seenTrip() || Date.now() - start > ALERT_WINDOW_MS) return;
  markSeen(start);
  const busName = live.bus ? `Bus ${live.bus}` : "Your child's bus";
  const captain = live.name || profile.captainName || "The captain";
  tripAlert(`${busName} has started`, `${captain} started the trip at ${clockTime(start)}.`, `trip-${captainUid}`);
  const panel = document.querySelector(".trip-panel");
  panel.classList.add("just-started");
  setTimeout(() => panel.classList.remove("just-started"), 20000);
}

function render() {
  const state = busState(live);
  el("bus-dot").className = `status-dot ${state}`;
  if (!captainUid) {
    el("bus-title").textContent = "No bus linked yet";
    el("bus-detail").textContent = "Ask your school admin to link you to your child's bus.";
    return;
  }
  const busName = live && live.bus ? `Bus ${live.bus}` : "The bus";
  if (live && live.name) el("stat-captain").textContent = live.name;
  if (state === "live") {
    el("bus-title").textContent = `${busName} is on its way`;
    const started = live.tripStart ? `Trip started at ${clockTime(live.tripStart)}. ` : "";
    el("bus-detail").textContent =
      typeof live.lat === "number" ? `${started}The map updates by itself.` : `${started}Waiting for the bus's first location…`;
  } else if (state === "stale") {
    el("bus-title").textContent = `${busName} · signal lost`;
    el("bus-detail").textContent = `Last seen ${ago(live.ts)}. It will update when the captain's phone is back online.`;
  } else if (live && typeof live.lat === "number") {
    el("bus-title").textContent = `${busName} is not on a trip`;
    el("bus-detail").textContent = `Last trip ended ${ago(live.ts)}. The map shows where it stopped.`;
  } else {
    el("bus-title").textContent = `${busName} is not on a trip`;
    el("bus-detail").textContent = "You'll see it move here once the captain starts the trip.";
  }
  el("stat-updated").textContent = live && live.ts ? ago(live.ts) : "–";
  const speed = state === "live" ? kmh(live.speed) : null;
  el("stat-speed").textContent = speed === null ? "–" : `${speed} km/h`;

  if (live && typeof live.lat === "number") {
    const ll = [live.lat, live.lng];
    if (!marker) marker = L.marker(ll).addTo(map);
    marker.setLatLng(ll).setIcon(busIcon(state));
    if (!followed) {
      // First view: show the bus and the child's stop together, if the stop is set.
      if (stop) map.fitBounds(L.latLngBounds([ll, [stop.lat, stop.lng]]).pad(0.25), { maxZoom: 16 });
      else map.setView(ll, 15);
      followed = true;
    } else if (state === "live" && !map.getBounds().pad(-0.15).contains(ll)) {
      map.panTo(ll);
    }
    el("center-btn").hidden = false;
  }
}
setInterval(() => {
  render();
  renderEta();
}, 10000);

el("center-btn").addEventListener("click", () => {
  if (live && typeof live.lat === "number") map.setView([live.lat, live.lng], Math.max(map.getZoom(), 15));
});

if (captainUid) {
  const onError = (err) => {
    console.error(err);
    el("bus-title").textContent = "Couldn't load your bus";
    el("bus-detail").textContent = "Ask your school admin to open the Admin console once, then reload this page.";
  };
  onValue(ref(rtdb, schoolPath(school.code, "live", captainUid)), (snap) => {
    live = snap.val();
    render();
    checkTripStart();
    renderEta();
  }, onError);
  onValue(ref(rtdb, schoolPath(school.code, "trail", captainUid)), (snap) => {
    trail = trailWithTimes(snap.val());
    path.setLatLngs(trail.map((p) => [p.lat, p.lng]));
    renderEta();
  }, () => {});
}
render();

// ---- Child's stop, arrival time and "bus is near" -------------------------
const NEAR_M = 1000; // "bus is near" when within 1 km of the stop
const AT_STOP_M = 150; // the bus is at (or has reached) the stop
// `var` so these exist (as undefined) if a database update arrives before this part of the file runs.
var trail = [];
var stop = profile.stop && typeof profile.stop.lat === "number" ? { lat: profile.stop.lat, lng: profile.stop.lng } : null;
var stopMarker = null;
var picking = false;
var pending = null;

function tripFlag(name) {
  return `pushpak.${name}.${captainUid}`;
}
function flagIsForThisTrip(name) {
  try {
    return live && live.tripStart && localStorage.getItem(tripFlag(name)) === String(live.tripStart);
  } catch {
    return false;
  }
}
function setTripFlag(name) {
  try {
    localStorage.setItem(tripFlag(name), String(live.tripStart));
  } catch {
    /* ignore */
  }
}

function drawStop(pos, draggable = false) {
  if (!pos) {
    if (stopMarker) map.removeLayer(stopMarker);
    stopMarker = null;
    return;
  }
  if (stopMarker) map.removeLayer(stopMarker);
  stopMarker = L.marker([pos.lat, pos.lng], { icon: stopIcon(), draggable, zIndexOffset: -100 }).addTo(map);
  stopMarker.bindTooltip("Your child's stop");
  if (draggable) {
    stopMarker.on("dragend", () => {
      const ll = stopMarker.getLatLng();
      pending = { lat: ll.lat, lng: ll.lng };
    });
  }
}

function renderStopPanel() {
  el("stop-actions").hidden = picking;
  el("stop-picking").hidden = !picking;
  el("stop-save").disabled = !pending;
  el("stop-pick").textContent = stop ? "Change on the map" : "Choose on the map";
  el("stop-text").textContent = stop
    ? "Saved. You'll see when the bus will reach it, and get a \"bus is near\" alert at 1 km."
    : "Set the stop to see when the bus will reach it, and to get a \"bus is near\" alert.";
}

function renderEta() {
  const etaEl = el("eta");
  if (!stop || !live || !live.onTrip || typeof live.lat !== "number") {
    etaEl.hidden = true;
    return;
  }
  const est = estimateArrival(live, stop, trail);
  if (!est) {
    etaEl.hidden = true;
    return;
  }
  // Once the bus has been at the stop on this trip, don't count down again.
  if (est.metres <= AT_STOP_M && !flagIsForThisTrip("reached")) setTripFlag("reached");
  etaEl.hidden = false;
  if (flagIsForThisTrip("reached") && est.metres > AT_STOP_M) {
    etaEl.textContent = "The bus has passed your stop.";
    etaEl.className = "eta done";
  } else if (est.metres <= AT_STOP_M) {
    etaEl.textContent = "The bus is at your stop.";
    etaEl.className = "eta near";
  } else {
    etaEl.textContent = `Bus reaches your stop in about ${est.minutes} min · ${formatDistance(est.metres)} away`;
    etaEl.className = est.metres <= NEAR_M ? "eta near" : "eta";
  }
  if (busState(live) === "stale") etaEl.textContent += " (last known position)";
  checkNear(est);
}

function checkNear(est) {
  if (est.metres > NEAR_M || flagIsForThisTrip("near") || flagIsForThisTrip("reached")) return;
  setTripFlag("near");
  const busName = live.bus ? `Bus ${live.bus}` : "The bus";
  tripAlert(
    `${busName} is near`,
    `About ${est.minutes} min away (${formatDistance(est.metres)}). Time to get ready!`,
    `near-${captainUid}`,
    "horn",
  );
}

async function saveStop(pos) {
  el("stop-message").textContent = "";
  el("stop-save").disabled = true;
  try {
    await updateDoc(doc(db, "users", profile.uid), {
      stop: { lat: Math.round(pos.lat * 1e6) / 1e6, lng: Math.round(pos.lng * 1e6) / 1e6, setBy: "parent" },
    });
    stop = pos;
    picking = false;
    pending = null;
    map.off("click", onPickClick);
    drawStop(stop);
    el("stop-message").className = "message success";
    el("stop-message").textContent = "Stop saved.";
    renderEta();
  } catch (err) {
    console.error(err);
    el("stop-message").className = "message error";
    el("stop-message").textContent =
      err && err.code === "permission-denied"
        ? "Saving was refused. The school needs to publish the latest Firestore rules."
        : "Couldn't save the stop. Please try again.";
  }
  renderStopPanel();
}

function onPickClick(e) {
  pending = { lat: e.latlng.lat, lng: e.latlng.lng };
  drawStop(pending, true);
  renderStopPanel();
}

function startPicking(pos) {
  picking = true;
  pending = pos || null;
  if (pos) {
    drawStop(pos, true);
    map.setView([pos.lat, pos.lng], 17);
  } else if (stop) {
    pending = stop;
    drawStop(stop, true);
    map.setView([stop.lat, stop.lng], 17);
  }
  map.on("click", onPickClick);
  el("map").scrollIntoView({ behavior: "smooth", block: "center" });
  renderStopPanel();
}

el("stop-pick").addEventListener("click", () => startPicking(null));
el("stop-here").addEventListener("click", () => {
  if (!("geolocation" in navigator)) return;
  el("stop-message").className = "message";
  el("stop-message").textContent = "Finding your location…";
  navigator.geolocation.getCurrentPosition(
    (p) => {
      el("stop-message").textContent = "";
      startPicking({ lat: p.coords.latitude, lng: p.coords.longitude });
    },
    () => {
      el("stop-message").className = "message error";
      el("stop-message").textContent = "Couldn't get your location. Choose the stop on the map instead.";
    },
    { enableHighAccuracy: true, timeout: 20000 },
  );
});
el("stop-save").addEventListener("click", () => pending && saveStop(pending));
el("stop-cancel").addEventListener("click", () => {
  picking = false;
  pending = null;
  map.off("click", onPickClick);
  drawStop(stop);
  renderStopPanel();
});

if (!captainUid) el("stop-panel").hidden = true;
drawStop(stop);
if (stop && !live) map.setView([stop.lat, stop.lng], 15);
renderStopPanel();
renderEta();

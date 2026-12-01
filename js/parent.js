import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { rtdb } from "./firebase.js";
import { initHome } from "./home.js";
import { ago, busIcon, busState, clockTime, createMap, kmh, schoolPath, trailPoints } from "./live.js";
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
      map.setView(ll, 15);
      followed = true;
    } else if (state === "live" && !map.getBounds().pad(-0.15).contains(ll)) {
      map.panTo(ll);
    }
    el("center-btn").hidden = false;
  }
}
setInterval(render, 10000);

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
  }, onError);
  onValue(ref(rtdb, schoolPath(school.code, "trail", captainUid)), (snap) => {
    path.setLatLngs(trailPoints(snap.val()));
  }, () => {});
}
render();

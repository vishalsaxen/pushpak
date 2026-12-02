// Shared helpers for live bus tracking (captain, admin and parent pages).
// Live positions are stored in Realtime Database under schools/{CODE}/live/{captainUid}
// and the current trip's path under schools/{CODE}/trail/{captainUid}.
// Maps use Leaflet (window.L, loaded by the page). The base map is Google Maps when a key is set in
// js/maps-config.js, otherwise (or if Google refuses the key) Esri World Street Map tiles (English, no key).
import { GOOGLE_MAPS_KEY } from "./maps-config.js";

export const STALE_MS = 90 * 1000; // no update for 90 s while on a trip = "signal lost"

export function schoolPath(code, ...parts) {
  return ["schools", code, ...parts].join("/");
}

// Default view before any bus position is known: the whole of India.
const INDIA_BOUNDS = [[7, 68], [35, 97]];

const ESRI_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const ESRI_ATTRIBUTION =
  "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community";
const GOOGLE_MUTANT_JS = "https://cdn.jsdelivr.net/npm/leaflet.gridlayer.googlemutant@0.15.0/dist/Leaflet.GoogleMutant.js";
const GOOGLE_MUTANT_SRI = "sha384-tmQMXh/NV0c3PxHlGOQbgfFFWAxbwFOrFX2bZsJWHo8qOGE3wnMeU/8GSlQbJk0P";

const maps = []; // { map, esri, google }
let googleReady = null;
let googleFailed = false;

function loadScript(src, integrity) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    if (integrity) {
      s.integrity = integrity;
      s.crossOrigin = "anonymous";
    }
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

// Loads the Google Maps JavaScript API (English labels, India region) and the Leaflet bridge, once.
function loadGoogle() {
  if (!googleReady) {
    googleReady = new Promise((resolve, reject) => {
      window.__pushpakGoogleReady = resolve;
      const params = new URLSearchParams({
        key: GOOGLE_MAPS_KEY,
        language: "en",
        region: "IN",
        loading: "async",
        callback: "__pushpakGoogleReady",
      });
      loadScript(`https://maps.googleapis.com/maps/api/js?${params}`).catch(reject);
      setTimeout(() => reject(new Error("Google Maps took too long to load")), 15000);
    }).then(() => loadScript(GOOGLE_MUTANT_JS, GOOGLE_MUTANT_SRI));
  }
  return googleReady;
}

// Google calls this when the key is wrong, not allowed for this site, or billing is off.
function useFreeMap() {
  googleFailed = true;
  for (const m of maps) {
    if (!m.map.hasLayer(m.esri)) m.esri.addTo(m.map);
    if (m.google && m.map.hasLayer(m.google)) m.map.removeLayer(m.google);
  }
}
window.gm_authFailure = () => {
  console.warn("Google Maps refused the API key; using the free map instead.");
  useFreeMap();
};

export function createMap(elementId) {
  const map = L.map(elementId, { zoomControl: true, attributionControl: true });
  map.fitBounds(INDIA_BOUNDS);
  // The free map shows straight away; Google replaces it once it has loaded.
  const esri = L.tileLayer(ESRI_URL, { maxZoom: 19, attribution: ESRI_ATTRIBUTION }).addTo(map);
  const entry = { map, esri, google: null };
  maps.push(entry);
  if (GOOGLE_MAPS_KEY && !googleFailed) {
    loadGoogle()
      .then(() => {
        if (googleFailed) return;
        entry.google = L.gridLayer.googleMutant({ type: "roadmap", maxZoom: 20 }).addTo(map);
        map.removeLayer(esri);
      })
      .catch((err) => {
        console.warn("Google Maps unavailable; using the free map.", err);
        useFreeMap();
      });
  }
  // Keep the map correctly sized and centred if the page layout shifts after it is drawn.
  new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById(elementId));
  return map;
}

// The Pushpak bus mascot (img/bus.svg) with a small status dot. state: "live" | "stale" | "idle".
export function busIcon(state) {
  return L.divIcon({
    className: "",
    html: `<div class="bus-marker ${state}"><img src="img/bus.svg" alt="" draggable="false" /><span class="bus-badge"></span></div>`,
    iconSize: [76, 55],
    iconAnchor: [38, 49],
    popupAnchor: [0, -44],
    tooltipAnchor: [0, -44],
  });
}

// Works out what a live record means right now.
export function busState(live, now = Date.now()) {
  // A trip counts as live from the moment Start trip is tapped, even before the first GPS fix.
  if (!live || !live.onTrip) return "idle";
  if (live.online === false || now - (live.ts || 0) > STALE_MS) return "stale";
  return "live";
}

export function stateLabel(state) {
  return { live: "Live", stale: "Signal lost", idle: "Not on a trip" }[state];
}

export function ago(ts, now = Date.now()) {
  if (!ts) return "never";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ts).toLocaleDateString();
}

// "7:42 AM" in the phone's own time zone.
export function clockTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function kmh(speed) {
  return typeof speed === "number" ? Math.round(speed * 3.6) : null;
}

// Distance in metres between two {lat, lng} points.
export function distance(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function trailPoints(trailVal) {
  if (!trailVal) return [];
  return Object.values(trailVal)
    .filter((p) => p && typeof p.lat === "number")
    .sort((a, b) => (a.t || 0) - (b.t || 0))
    .map((p) => [p.lat, p.lng]);
}

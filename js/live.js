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
  const resize = new ResizeObserver(() => {
    if (map._mapPane) map.invalidateSize();
  });
  resize.observe(document.getElementById(elementId));
  map.on("unload", () => resize.disconnect());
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

// A child's stop on the map: a round "home" pin.
export function stopIcon() {
  return L.divIcon({
    className: "",
    html: '<div class="stop-pin" aria-hidden="true">🏠</div>',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

// Estimated arrival at a stop.
// roadFactor = road distance / straight-line distance. Without Google it is a typical 1.35; with Google
// it comes from a real road route (see roadRoute). Speed is the bus's average over the last 5 minutes
// of its route, kept between 10 and 40 km/h.
export const DEFAULT_ROAD_FACTOR = 1.35;
export function estimateArrival(live, stop, trail, roadFactor = DEFAULT_ROAD_FACTOR, now = Date.now()) {
  if (!live || typeof live.lat !== "number" || !stop) return null;
  const straight = distance({ lat: live.lat, lng: live.lng }, stop);
  const road = straight * roadFactor;
  const recent = (trail || []).filter((p) => p.t && now - p.t <= 5 * 60 * 1000);
  let speed = null; // metres per second
  if (recent.length >= 2) {
    let d = 0;
    for (let i = 1; i < recent.length; i++) d += distance(recent[i - 1], recent[i]);
    const secs = (recent[recent.length - 1].t - recent[0].t) / 1000;
    if (secs >= 60) speed = d / secs;
  }
  if (speed === null && typeof live.speed === "number" && live.speed > 2) speed = live.speed;
  if (speed === null) speed = 20 / 3.6;
  speed = Math.min(40 / 3.6, Math.max(10 / 3.6, speed));
  const minutes = Math.max(1, Math.round(road / speed / 60));
  return { straight, road, minutes };
}

// Road distance between two points from Google (Routes API, via the Maps JavaScript API).
// Resolves to metres, or null when there is no key, the Routes API isn't enabled for the key,
// or Google fails. Billed per call, so callers keep calls rare.
export async function roadRoute(origin, destination) {
  if (!GOOGLE_MAPS_KEY) return null;
  try {
    await loadGoogle();
    const { Route } = await google.maps.importLibrary("routes");
    const { routes } = await Route.computeRoutes({
      origin,
      destination,
      travelMode: "DRIVING",
      fields: ["distanceMeters"],
    });
    const m = routes && routes[0] && routes[0].distanceMeters;
    return typeof m === "number" && m > 0 ? m : null;
  } catch (err) {
    console.warn("Google road distance unavailable; using the estimate.", err);
    return null;
  }
}

export function formatDistance(m) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

// Route points with their times, oldest first.
export function trailWithTimes(trailVal) {
  if (!trailVal) return [];
  return Object.values(trailVal)
    .filter((p) => p && typeof p.lat === "number")
    .sort((a, b) => (a.t || 0) - (b.t || 0));
}

export function trailPoints(trailVal) {
  if (!trailVal) return [];
  return Object.values(trailVal)
    .filter((p) => p && typeof p.lat === "number")
    .sort((a, b) => (a.t || 0) - (b.t || 0))
    .map((p) => [p.lat, p.lng]);
}

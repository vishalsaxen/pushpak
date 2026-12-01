// Shared helpers for live bus tracking (captain, admin and parent pages).
// Live positions are stored in Realtime Database under schools/{CODE}/live/{captainUid}
// and the current trip's path under schools/{CODE}/trail/{captainUid}.
// Maps use Leaflet (window.L, loaded by the page) with Esri World Street Map tiles (English labels, no key).

export const STALE_MS = 90 * 1000; // no update for 90 s while on a trip = "signal lost"

export function schoolPath(code, ...parts) {
  return ["schools", code, ...parts].join("/");
}

// Default view before any bus position is known: the whole of India.
const INDIA_BOUNDS = [[7, 68], [35, 97]];

export function createMap(elementId) {
  const map = L.map(elementId, { zoomControl: true, attributionControl: true });
  map.fitBounds(INDIA_BOUNDS);
  // Esri World Street Map tiles: English place names and no API key needed.
  // (CARTO tiles now demand a key, and standard OpenStreetMap tiles use the local script.)
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community",
  }).addTo(map);
  // Keep the map correctly sized and centred if the page layout shifts after it is drawn.
  new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById(elementId));
  return map;
}

const BUS_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10Zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM18 11H6V6h12v5Z"/></svg>';

// A round bus marker. state: "live" | "stale" | "idle".
export function busIcon(state) {
  return L.divIcon({
    className: "",
    html: `<div class="bus-pin ${state}">${BUS_SVG}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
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

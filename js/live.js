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

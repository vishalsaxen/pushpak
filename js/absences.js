// "Not going to school" notices. A parent marks one day or a range of days; the bus captain and
// the school admin see them (Firestore collection `absences`, see firestore.rules).
//
//   absences/{id}: schoolCode, parentUid, parentName, parentPhone, captainUid, childName,
//                  from "YYYY-MM-DD", to "YYYY-MM-DD", note, createdAt
//
// Dates are plain calendar days in the phone's own time zone, so "7 Dec" means 7 Dec in India
// whatever the server's clock says.
import {
  collection,
  onSnapshot,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";

export const MAX_DAYS = 60; // longest notice a parent can give in one go
export const MAX_AHEAD_DAYS = 180; // how far ahead the first day may be

const pad = (n) => String(n).padStart(2, "0");

// "2026-12-07" for a Date, in the phone's time zone.
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(key) {
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

// Number of days from a to b, counting both (7 Dec to 10 Dec = 4).
export function daysInRange(from, to) {
  return Math.round((parseDay(to) - parseDay(from)) / 86400000) + 1;
}

const fmt = (key, opts) => parseDay(key).toLocaleDateString("en-IN", opts);

// "Mon, 7 Dec"
export function prettyDay(key) {
  return fmt(key, { weekday: "short", day: "numeric", month: "short" });
}

// "Mon, 7 Dec", or "Mon, 7 Dec – Thu, 10 Dec (4 days)"
export function prettyRange(from, to) {
  if (from === to) return prettyDay(from);
  return `${prettyDay(from)} – ${prettyDay(to)} (${daysInRange(from, to)} days)`;
}

// "Today", "Tomorrow", "Today to Thu, 10 Dec", or the plain range.
export function whenLabel(a, today = dayKey()) {
  if (a.from <= today && a.to >= today) return a.to === today ? "Today" : `Today to ${prettyDay(a.to)}`;
  if (a.from === addDays(today, 1)) return a.to === a.from ? "Tomorrow" : `Tomorrow to ${prettyDay(a.to)}`;
  return prettyRange(a.from, a.to);
}

// For alerts: "tomorrow (Fri, 4 Dec)", "today to Fri, 4 Dec", "Mon, 7 Dec – Thu, 10 Dec (4 days)".
export function noticeWhen(a, today = dayKey()) {
  const w = whenLabel(a, today);
  if (w === "Today") return `today (${prettyDay(today)})`;
  if (w === "Tomorrow") return `tomorrow (${prettyDay(a.from)})`;
  return w.replace(/^(Today|Tomorrow)/, (x) => x.toLowerCase());
}

export function coversDay(a, day) {
  return a.from <= day && a.to >= day;
}

// Checks what the parent chose. Returns a problem in plain words, or "".
export function checkRange(from, to, today = dayKey()) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(from)) return "Choose the first day.";
  if (!re.test(to)) return "Choose the last day.";
  if (from < today) return "The first day can't be in the past.";
  if (to < from) return "The last day must be on or after the first day.";
  if (daysInRange(today, from) > MAX_AHEAD_DAYS) return `Choose a day within the next ${MAX_AHEAD_DAYS} days.`;
  if (daysInRange(from, to) > MAX_DAYS) return `One notice can cover at most ${MAX_DAYS} days.`;
  return "";
}

// Live list of notices that are not over yet (last day today or later), soonest first.
// field / value pick whose notices: parentUid, captainUid or schoolCode.
// onChange(current, all): `all` includes past notices (the admin console tidies those up).
export function watchAbsences(field, value, onChange, onError) {
  const q = query(collection(db, "absences"), where(field, "==", value));
  return onSnapshot(
    q,
    (snap) => {
      const today = dayKey();
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const current = all
        .filter((a) => typeof a.to === "string" && a.to >= today)
        .sort((a, b) => a.from.localeCompare(b.from) || String(a.childName).localeCompare(String(b.childName)));
      onChange(current, all);
    },
    onError,
  );
}

// Remembers which notices this phone has already announced, so each new one alerts once,
// including notices sent while this page was closed.
export function seenStore(key) {
  const full = `pushpak.absSeen.${key}`;
  let seen = null; // null = this phone has never looked
  try {
    const raw = localStorage.getItem(full);
    if (raw !== null) seen = new Set(JSON.parse(raw));
  } catch {
    seen = null;
  }
  return {
    // On a phone's very first visit nothing counts as new, so old notices don't all ring at once.
    isNew: (id) => seen !== null && !seen.has(id),
    // Keep only ids still on the list, so this never grows without end.
    save(ids) {
      seen = new Set(ids);
      try {
        localStorage.setItem(full, JSON.stringify([...seen]));
      } catch {
        /* private mode */
      }
    },
  };
}

// One row of the captain's / admin's list.
export function absenceItem(a, { today = dayKey(), isNew = false, showBus = "", mine = false, onRemove = null } = {}) {
  const li = document.createElement("li");
  li.className = `absence${isNew ? " is-new" : ""}`;
  const info = document.createElement("div");
  info.className = "person";
  const n = document.createElement("strong");
  n.textContent = a.childName || "(child)";
  if (isNew) {
    const badge = document.createElement("span");
    badge.className = "new-badge";
    badge.textContent = "New";
    n.append(" ", badge);
  }
  const when = document.createElement("span");
  when.className = "absence-when";
  when.textContent = whenLabel(a, today);
  const meta = document.createElement("span");
  const phone = a.parentPhone ? ` · ${a.parentPhone}` : "";
  meta.textContent = `Parent: ${a.parentName || "–"}${phone}${showBus ? ` · ${showBus}` : ""}`;
  info.append(n, when);
  if (!mine) info.appendChild(meta);
  if (a.note) {
    const note = document.createElement("span");
    note.className = "absence-note";
    note.textContent = `“${a.note}”`;
    info.appendChild(note);
  }
  li.appendChild(info);
  if (onRemove) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "small-btn";
    btn.textContent = onRemove.label || "Remove";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await onRemove.run(a);
      } catch (err) {
        console.error(err);
        btn.disabled = false;
      }
    });
    li.appendChild(btn);
  }
  return li;
}

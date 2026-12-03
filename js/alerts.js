// Trip-start alerts: an engine-start sound, a phone notification and a vibration.
//
// These work while the Pushpak page is open (also in a background tab while the phone is awake).
// Phones only allow sound after the person has tapped something on the page, so each page shows
// a "Turn on trip alerts" button. The choice is remembered on this phone.

const KEY = "pushpak.alerts";
let audio = null;
let swReg = null;

function remembered() {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

function remember(on) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode: fine, the button just shows again next time */
  }
}

function audioContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audio) audio = new AC();
  return audio;
}

// Notifications on Android need a service worker (new Notification() is not allowed there).
async function serviceWorker() {
  if (swReg || !("serviceWorker" in navigator)) return swReg;
  try {
    swReg = await navigator.serviceWorker.register("sw.js");
  } catch (err) {
    console.warn("Service worker not available", err);
  }
  return swReg;
}

// A synthesized diesel engine: starter cranking, ignition, then idle. About 2.5 seconds.
export function playEngine() {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const t0 = ctx.currentTime + 0.05;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(0.9, t0 + 0.1);
  master.gain.setValueAtTime(0.9, t0 + 2.0);
  master.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.6);
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 700;
  lowpass.connect(master).connect(ctx.destination);

  // Engine body: two detuned sawtooth waves, cranking slowly then catching and revving to idle.
  const body = ctx.createGain();
  body.gain.value = 0.35;
  body.connect(lowpass);
  for (const detune of [0, 7]) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.detune.value = detune * 100;
    osc.frequency.setValueAtTime(18, t0);
    osc.frequency.linearRampToValueAtTime(22, t0 + 0.7); // cranking
    osc.frequency.exponentialRampToValueAtTime(75, t0 + 1.0); // catches
    osc.frequency.exponentialRampToValueAtTime(42, t0 + 1.8); // settles to idle
    osc.connect(body);
    osc.start(t0);
    osc.stop(t0 + 2.7);
  }

  // Pulsing "chug" of the cylinders: amplitude modulation of the body.
  const chug = ctx.createOscillator();
  const chugDepth = ctx.createGain();
  chug.frequency.setValueAtTime(6, t0);
  chug.frequency.linearRampToValueAtTime(8, t0 + 0.7);
  chug.frequency.exponentialRampToValueAtTime(22, t0 + 1.0);
  chug.frequency.exponentialRampToValueAtTime(14, t0 + 1.8);
  chugDepth.gain.value = 0.3;
  chug.connect(chugDepth).connect(body.gain);
  chug.start(t0);
  chug.stop(t0 + 2.7);

  // Rattle: filtered noise.
  const len = Math.floor(ctx.sampleRate * 2.7);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buf;
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.12, t0);
  noiseGain.gain.linearRampToValueAtTime(0.25, t0 + 1.0);
  noiseGain.gain.linearRampToValueAtTime(0.1, t0 + 1.8);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 220;
  band.Q.value = 0.8;
  noise.connect(band).connect(noiseGain).connect(lowpass);
  noise.start(t0);
}

// Two friendly bus-horn honks ("beep-beep"), for "bus is near".
export function playHorn() {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const out = ctx.createGain();
  out.gain.value = 0.5;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 1800;
  tone.connect(out).connect(ctx.destination);
  const start = ctx.currentTime + 0.05;
  for (const [offset, length] of [[0, 0.28], [0.4, 0.5]]) {
    const t = start + offset;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + 0.03);
    env.gain.setValueAtTime(1, t + length - 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    env.connect(tone);
    for (const freq of [349, 440]) {
      // two notes together, like a real horn
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = freq;
      osc.connect(env);
      osc.start(t);
      osc.stop(t + length + 0.02);
    }
  }
}

// A soft two-note chime ("ding-dong"), for a child's "not going to school" notice.
export function playChime() {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const start = ctx.currentTime + 0.05;
  for (const [offset, freq] of [[0, 880], [0.35, 659]]) {
    const t = start + offset;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    env.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(env);
    osc.start(t);
    osc.stop(t + 1.25);
  }
}

export async function showNotification(title, body, tag) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = {
    body,
    tag,
    renotify: true,
    icon: "img/logo.png",
    badge: "img/logo.png",
    vibrate: [300, 120, 300, 120, 600],
  };
  try {
    const reg = await serviceWorker();
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch (err) {
    console.warn("Couldn't show notification", err);
  }
}

// Sound + notification + vibration, if this person turned alerts on.
// sound: "engine" (trip started), "horn" (bus is near) or "chime" (child not going to school).
export function tripAlert(title, body, tag, sound = "engine") {
  if (!remembered()) return;
  if (sound === "horn") playHorn();
  else if (sound === "chime") playChime();
  else playEngine();
  if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 600]);
  showNotification(title, body, tag);
}

// Wires up the "Turn on trip alerts" control inside `container`.
export function setupAlertsControl(container) {
  const btn = container.querySelector("[data-alerts-on]");
  const onRow = container.querySelector("[data-alerts-status]");
  const test = container.querySelector("[data-alerts-test]");
  const off = container.querySelector("[data-alerts-off]");

  function render() {
    const on = remembered();
    btn.hidden = on;
    onRow.hidden = !on;
  }

  btn.addEventListener("click", async () => {
    remember(true);
    audioContext();
    playEngine(); // the tap unlocks sound on this page and lets them hear it
    serviceWorker();
    if ("Notification" in window && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch {
        /* older browsers */
      }
    }
    render();
  });
  test.addEventListener("click", () => playEngine());
  off.addEventListener("click", () => {
    remember(false);
    render();
  });

  // After a reload, phones need one tap before sound can play again. Unlock on the first tap anywhere.
  if (remembered()) {
    serviceWorker();
    const unlock = () => {
      const ctx = audioContext();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    };
    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("keydown", unlock, { once: true });
  }
  render();
}

export function alertsOn() {
  return remembered();
}

// Shared page code for the lab and the trainer page: storage, sensors, beeps, the countdown recorder, plots, download.
// The permission flow and overlay are adapted from desk-band's Tilt Flute (see NOTES.md).
(function (root) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const S = root.StretchCore, CFG = S.CONFIG;
  const params = new URLSearchParams(location.search);
  const SIM = params.has("sim");   // desktop testing with synthetic motion; separate storage
  const FAST = params.has("fast"); // tests: no real-time waiting
  const KEY = SIM ? "stretchsense.sim.v1" : "stretchsense.recs.v1";

  // ---------- storage (shared by both pages on one phone) ----------
  const store = {
    load() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } },
    save(recs) {
      try { localStorage.setItem(KEY, JSON.stringify(recs)); return true; }
      catch (e) { alert("Couldn't save (storage full?). Export your recordings, then delete some.\n\n" + e.message); return false; }
    },
  };

  // References that ship with the site (references/index.json lists the files). SIM mode makes synthetic ones.
  async function loadRepoRefs() {
    if (SIM) {
      const out = [];
      for (const m of S.MOVES) for (let k = 1; k <= 3; k++) out.push({ ...root.Synth.make(m.id, "good", 100 + k), kind: "reference", id: `simref-${m.id}-${k}`, repo: true });
      return { refs: out, text: "SIM mode: synthetic references (not real data)." };
    }
    const { files, recs } = await S.loadReferenceFiles(root.STRETCH_BASE || "");
    const refs = recs.map((r) => ({ ...r, repo: true }));
    return { refs, files, text: refs.length ? `${refs.length} takes shipped with the site (${files.map((f) => f.name).join(", ")}), plus any saved on this phone.` : "None shipped with the site yet: using references saved on this phone." };
  }

  // GitHub's upload page for references/ (only works on the GitHub Pages site, for someone with access to the repo)
  function uploadUrl() {
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/);
    return m ? `https://github.com/${m[1]}/${location.pathname.split("/").filter(Boolean)[0]}/upload/main/references` : null;
  }

  // ---------- sensors ----------
  const listeners = [];   // live sample callbacks (the seated demo's coach): fn(gravityReading[3], rotationRate[3] °/s | null, tMs, linearAcc[3] | null)
  const onSample = (fn) => { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; };
  // start/stop recording raw rows outside the overlay recorder (the demo records while it coaches)
  const startCapture = () => { buf = []; };
  const stopCapture = () => { const b = buf || []; buf = null; return b; };
  let buf = null, lastOri = [null, null, null], evCount = 0, evT0 = 0, lastG = null, hasLin = null, hasRot = null, audio = null;
  async function enableSensors() {
    let oriOK = typeof DeviceOrientationEvent !== "undefined", motOK = typeof DeviceMotionEvent !== "undefined";
    try { if (oriOK && typeof DeviceOrientationEvent.requestPermission === "function") oriOK = (await DeviceOrientationEvent.requestPermission()) === "granted"; } catch { oriOK = false; }
    try { if (motOK && typeof DeviceMotionEvent.requestPermission === "function") motOK = (await DeviceMotionEvent.requestPermission()) === "granted"; } catch { motOK = false; }
    if (!motOK && !SIM) return { ok: false, msg: "Motion access was refused or isn't available. Reload and allow it (iPhone: Settings › Safari › Motion & Orientation Access)." };
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); await audio.resume(); } catch { audio = null; }
    window.addEventListener("deviceorientation", (e) => { lastOri = [e.alpha, e.beta, e.gamma]; });
    window.addEventListener("devicemotion", onMotion);
    try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch {}
    evT0 = performance.now();
    return { ok: true };
  }
  function onMotion(e) {
    const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
    const a = e.acceleration, r = e.rotationRate;
    evCount++; lastG = [g.x, g.y, g.z];
    hasLin = !!(a && a.x != null); hasRot = !!(r && r.alpha != null);
    for (const fn of listeners) { try { fn([g.x, g.y, g.z], r ? [r.beta, r.gamma, r.alpha] : null, performance.now(), a && a.x != null ? [a.x, a.y, a.z] : null); } catch (err) { console.error(err); } }
    if (!buf) return;
    const R3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
    buf.push([Math.round(performance.now() * 10) / 10, R3(g.x), R3(g.y), R3(g.z),
      R3(a && a.x), R3(a && a.y), R3(a && a.z), R3(r && r.beta), R3(r && r.gamma), R3(r && r.alpha),
      R3(lastOri[0]), R3(lastOri[1]), R3(lastOri[2])]);
  }
  function sensorStatus() {
    const dt = (performance.now() - evT0) / 1000, hz = dt > 0 ? evCount / dt : 0; evCount = 0; evT0 = performance.now();
    if (SIM) return "SIM mode: synthetic motion";
    return lastG
      ? `${hz.toFixed(0)} motion events/s · gravity ${lastG.map((v) => v.toFixed(1)).join(" / ")} · linear acc ${hasLin ? "yes" : "no (derived)"} · rotation ${hasRot ? "yes" : "NO"} · tilt angles ${lastOri[1] != null ? "yes" : "no"}`
      : `<span class="bad">no motion events yet: allow motion access</span>`;
  }

  // ---------- cues ----------
  function beep(freq, ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
    if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq; g.gain.value = 0.0001; o.connect(g); g.connect(audio.destination);
    const t = audio.currentTime; g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.start(t); o.stop(t + ms / 1000 + 0.02);
  }

  // Spoken cue (so you don't have to look at the screen). Unlocked on iPhone by the first call from a tap.
  // iPhone Safari only lets a page talk if the first utterance is started straight from a tap (no await before it).
  // So every Start/Enable button calls unlockSpeech() first thing. Also: cancel() immediately followed by speak()
  // gets dropped on Safari, so an interruption waits a moment before speaking.
  const SYN = typeof speechSynthesis !== "undefined" ? speechSynthesis : null;
  let voice = null, unlocked = false, speakTimer = null, busy = false; // busy: one of OUR lines is playing (not the silent unlock)
  function pickVoice() {
    if (!SYN) return; const vs = SYN.getVoices() || [];
    voice = vs.find((v) => /^en[-_](IN|GB|US|AU)/i.test(v.lang) && v.localService) || vs.find((v) => /^en/i.test(v.lang)) || null;
  }
  if (SYN) { pickVoice(); try { SYN.addEventListener("voiceschanged", pickVoice); } catch {} }
  function unlockSpeech() {
    if (!SYN || unlocked) return;
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; SYN.speak(u); unlocked = true; } catch {}
  }
  // Speak text. Returns a promise that resolves when it has finished (or after a time estimate if speech isn't available),
  // so a page can wait for an explanation to end. interrupt=false waits behind whatever is already being said.
  function say(text, { interrupt = true, rate = 1.0 } = {}) {
    const est = Math.max(1200, text.split(/\s+/).length * 380 / rate) + 400;
    if (!SYN) return new Promise((r) => setTimeout(r, est));
    return new Promise((resolve) => {
      let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
      const go = () => {
        try {
          const u = new SpeechSynthesisUtterance(text); u.rate = rate; u.lang = (voice && voice.lang) || "en-US"; if (voice) u.voice = voice;
          u.onstart = () => { busy = true; };
          u.onend = () => { busy = false; fin(); }; u.onerror = () => { busy = false; fin(); };
          try { SYN.resume(); } catch {}
          SYN.speak(u);
        } catch { fin(); }
        setTimeout(fin, est + 3000); // never hang if onend doesn't fire
      };
      clearTimeout(speakTimer);
      // only interrupt a real line that's playing; otherwise speak right now (so a line started from a tap stays in the tap)
      if (interrupt && busy) { try { SYN.cancel(); } catch {} busy = false; speakTimer = setTimeout(go, 120); }
      else go();
    });
  }

  // ---------- countdown + recording, in the full-screen overlay ----------
  // Needs the overlay markup (#overlay #ovTop #ovPrompt #ovHint #ovCount #ovBar #ovStop). Resolves to a recording or null.
  let cancelled = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, FAST ? Math.min(ms, 5) : ms));
  function bindOverlay() { $("ovStop").addEventListener("click", () => { cancelled = true; }); }
  async function record({ move, variant, kind, top, prompt, hint, extra = {}, durationS = CFG.DURATION_S, countdownS = CFG.COUNTDOWN_S, figure = null }) {
    cancelled = false;
    // stick figure of the move, playing through the get-ready and the recording (if the page has #ovFig)
    const fig = $("ovFig"); let stopFig = null;
    if (fig) { fig.classList.toggle("hidden", !figure); if (figure && root.StickFigure) stopFig = root.StickFigure.guide(fig, figure); }
    const close = () => { buf = null; if (stopFig) stopFig(); $("overlay").classList.add("hidden"); return null; };
    $("overlay").classList.remove("hidden");
    $("ovTop").textContent = top; $("ovPrompt").textContent = prompt; $("ovHint").textContent = hint || ""; $("ovBar").style.width = "0%";
    for (let k = countdownS; k > 0; k--) { if (cancelled) return close(); $("ovCount").textContent = k; if (k <= 3) beep(660, 120); await sleep(1000); }
    if (cancelled) return close();
    $("ovCount").textContent = "GO"; beep(990, 300);
    buf = [];
    const t0 = performance.now(), dur = durationS * 1000;
    while (performance.now() - t0 < (FAST ? 10 : dur)) {
      if (cancelled) return close();
      $("ovCount").textContent = Math.ceil((dur - (performance.now() - t0)) / 1000);
      $("ovBar").style.width = (((performance.now() - t0) / dur) * 100).toFixed(1) + "%";
      await sleep(50);
    }
    let samples = buf; buf = null;
    beep(990, 120); setTimeout(() => beep(1320, 200), 160);
    if (stopFig) stopFig();
    $("overlay").classList.add("hidden");
    if (SIM) samples = root.Synth.make(move, variant, Math.floor(Math.random() * 1e6), durationS).samples;
    if (samples.length < CFG.RATE) { alert(`Only ${samples.length} motion readings came in. Is motion access allowed?`); return null; }
    return { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, move, variant, kind,
      t: new Date().toISOString(), ua: navigator.userAgent, durationS, ...extra, samples };
  }

  // ---------- plot: series [{y, c}], optional marker indexes ----------
  function plot(cv, t, series, marks) {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const all = series.flatMap((s) => s.y).filter(isFinite);
    let lo = Math.min(...all), hi = Math.max(...all); if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const L = 34, T = t[t.length - 1] || 1, X = (x) => L + ((W - L - 6) * x) / T, Y = (y) => 6 + ((H - 22) * (hi - y)) / (hi - lo);
    g.font = "10px system-ui"; g.fillStyle = "#8b90a3"; g.strokeStyle = "#2a2d38"; g.lineWidth = 1;
    for (const v of [lo + pad, (lo + hi) / 2, hi - pad]) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - 6, Y(v)); g.stroke(); g.fillText(v.toFixed(Math.abs(hi - lo) < 10 ? 1 : 0), 2, Y(v) + 3); }
    if (lo < 0 && hi > 0) { g.strokeStyle = "#444a5c"; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - 6, Y(0)); g.stroke(); }
    for (let s = 0; s <= T; s += 2) g.fillText(s + "s", X(s) - 6, H - 4);
    for (const s of series) {
      g.strokeStyle = s.c; g.lineWidth = 1.5; g.beginPath();
      s.y.forEach((y, i) => (i ? g.lineTo(X(t[i]), Y(y)) : g.moveTo(X(t[i]), Y(y)))); g.stroke();
    }
    if (marks) { g.fillStyle = "#ff5a6a"; for (const i of marks) { g.beginPath(); g.arc(X(t[i]), Y(series[0].y[i]), 4.5, 0, 7); g.fill(); } }
  }

  // ---------- export ----------
  function download(name, obj) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" }));
    a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const pack = (list, extra = {}) => ({ app: "stretch-sense", version: 1, exported: new Date().toISOString(), ...extra, config: CFG, recordings: list });
  const fmt = (x, d = 0) => (x == null || !isFinite(x) ? "–" : x.toFixed(d));

  root.StretchUI = { $, unlockSpeech, onSample, startCapture, stopCapture, uploadUrl, say, isPhone: () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820, SIM, FAST, store, loadRepoRefs, enableSensors, sensorStatus, beep, bindOverlay, record, plot, download, stamp, pack, fmt };
})(typeof self !== "undefined" ? self : this);

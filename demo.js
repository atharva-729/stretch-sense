// The seated demo: one exercise (overhead reach, seated, phone in the RIGHT hand), 10 reps, with a live voice coach.
// Laptop: a QR to open it on the phone, plus the guide. Phone: Enable sensors -> Start -> ~10 s spoken explanation ->
// "hold still" (captures the resting arm) -> 10 reps: every rep is counted out loud with one tip -> plain-language
// summary, score, and a daily log. A phone that doesn't move (left on the desk) gets no reps and a score of 0.
(() => {
  "use strict";
  const U = StretchUI, $ = U.$, S = StretchCore;
  const DEMO = { REPS: 10, MAX_S: 150, READY_S: 4, MOVE: "overhead_reach" };
  const LOG_KEY = "stretchsense.log";

  // ---------------- laptop: QR + guide ----------------
  const Q = new URLSearchParams(location.search);
  const LAPTOP = Q.has("laptop") || (!Q.has("phone") && !U.isPhone());
  if (LAPTOP) {
    document.body.classList.add("wide"); $("phoneView").classList.add("hidden"); $("laptopView").classList.remove("hidden");
    const url = new URL(".", location.href).href;
    $("url").textContent = url;
    try { const q = qrcode(0, "M"); q.addData(url); q.make(); $("qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch {}
    StickFigure.guide($("lapGuide"), "seated_reach");
    return;
  }

  // ---------------- phone ----------------
  StickFigure.guide($("guide"), "seated_reach");
  let refs = {}, targets = null;
  U.loadRepoRefs().then((r) => {
    const recs = U.store.load(), ids = new Set();
    const all = [...r.refs, ...recs.filter((x) => x.kind === "reference")].filter((x) => !ids.has(x.id) && ids.add(x.id));
    refs = S.buildReferences(all);
    const ref = refs[DEMO.MOVE];
    if (ref) { // the trainer's reach sets how high and how slow "good" is
      targets = { peak: Math.max(120, Math.min(165, ref.range * 0.95)), up: Math.max(1.8, Math.min(4, ref.period / 2)), down: Math.max(1.8, Math.min(4, ref.period / 2)) };
      $("refInfo").textContent = `Coached against the trainer's reach: about ${Math.round(targets.peak)}° high, ${targets.up.toFixed(1)} s up, ${targets.down.toFixed(1)} s down.`;
    } else $("refInfo").textContent = "Coached against a full reach: 150° high, 2.5 s up, 2.5 s down.";
  });

  // ---------------- daily log ----------------
  const loadLog = () => { try { return JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); } catch { return []; } };
  const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`; };
  function renderLog() {
    const log = loadLog();
    if (!log.length) { $("logCard").classList.add("hidden"); return; }
    $("logCard").classList.remove("hidden");
    const days = new Set(log.map((e) => dayKey(e.t)));
    let streak = 0; for (let d = new Date(); days.has(dayKey(d)); d.setDate(d.getDate() - 1)) streak++;
    const today = log.filter((e) => dayKey(e.t) === dayKey(Date.now())).length;
    $("logStreak").textContent = `${streak ? `${streak}-day streak` : "Not done today yet"} · ${today} round${today === 1 ? "" : "s"} today · ${log.length} in total. Come back tomorrow to keep it going.`;
    $("logTable").innerHTML = `<tr><th>when</th><th class="n">reps</th><th class="n">all the way up</th><th class="n">score</th></tr>` +
      log.slice(-7).reverse().map((e) => `<tr><td>${new Date(e.t).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}</td><td class="n">${e.reps}</td><td class="n">${e.full}/${e.reps}</td><td class="n">${e.score}</td></tr>`).join("");
  }
  renderLog();

  // ---------------- sensors ----------------
  if (!window.isSecureContext && !U.SIM) $("introWarn").textContent = "This page isn't on HTTPS: motion sensors will be blocked. Use the GitHub Pages address.";
  if (U.SIM) $("enable").textContent = "Start (SIM mode, synthetic motion)";
  $("enable").addEventListener("click", async () => {
    U.unlockSpeech(); // must happen in the tap itself, before any await (iPhone)
    const r = await U.enableSensors();
    if (!r.ok) { $("introWarn").textContent = r.msg; return; }
    $("intro").classList.add("hidden"); $("ready").classList.remove("hidden");
    U.say("Sensors are on. Tap start when you're ready.");
    setInterval(() => ($("sensorInfo").innerHTML = U.sensorStatus()), 1000);
  });

  // In SIM mode there are no sensors: stream a synthetic recording into the same path
  let simTimer = null;
  function simFeed(fn) {
    const rec = Synth.make(DEMO.MOVE, "good", Math.floor(Math.random() * 1e6), 90);
    const rows = rec.samples, t0 = performance.now(); let i = 0;
    simTimer = setInterval(() => { const el = performance.now() - t0 - 16000; while (i < rows.length && rows[i][0] <= el) { const r = rows[i++]; fn([r[1], r[2], r[3]], null, t0 + 16000 + r[0]); } }, 16);
  }

  // Spoken (and shown) before every round, about 10 seconds
  const INTRO = [
    "Here's how it works.",
    "Sit tall, with the phone in your right hand, and your arm resting down by your side.",
    "When I say go, raise your arm out to the side, and up until it's vertical, slowly.",
    "Then lower it slowly. Ten times.",
    "I'll count each one, and tell you if you're too fast, too slow, or not high enough.",
  ];

  let running = false, stopReq = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  $("stop").addEventListener("click", () => { stopReq = true; });
  $("again").addEventListener("click", () => { $("summary").classList.add("hidden"); $("start").click(); });

  $("start").addEventListener("click", async () => {
    if (running) return;
    U.unlockSpeech();
    const intro = U.say(INTRO.join(" ")); // start talking inside the tap (iPhone only allows speech that starts from a tap)
    running = true; stopReq = false;

    let done = false;
    const coach = new ReachCoach.Coach({ targets: targets || undefined,
      onCue: (text, kind) => { U.say(text); $("lCue").textContent = text; $("lCue").className = "cue " + kind; },
      onRep: (r, n) => {
        $("lCount").innerHTML = `${n}<small> / ${DEMO.REPS}</small>`;
        U.say(`${n}. ${r.cue}.`); // every rep is counted out loud, with one tip
        $("lCue").textContent = `${n}. ${r.cue}`; $("lCue").className = "cue " + r.kind;
        if (n >= DEMO.REPS) done = true;
      },
    });
    const C = coach.C;
    $("live").classList.remove("hidden"); $("summary").classList.add("hidden");
    const drawLive = StickFigure.liveSeated($("liveFig"));
    drawLive(0, C.TARGET_PEAK);
    $("lCount").innerHTML = `0<small> / ${DEMO.REPS}</small>`; $("lBar").style.width = "0%";
    $("lPhase").textContent = "how it works"; $("lCue").className = "cue info explain";
    $("lCue").innerHTML = INTRO.slice(1).map((l) => `<div>${l}</div>`).join("");
    $("lTrack").className = "tracking"; $("lTrack").textContent = "This is you: the blue arm will follow your phone · green dashes: reach this high";

    let mode = "ready";
    const onSample = (g, r, t) => { if (mode === "ready") { coach.calibrate(g); coach.push(g, t); } else if (mode === "go") coach.push(g, t); };
    const off = U.onSample(onSample);
    if (U.SIM) simFeed(onSample);
    try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch {}

    // 1. explanation (wait for the voice to finish, at most ~16 s; at least 5 s so it can be read)
    const t0i = performance.now();
    await Promise.race([intro, sleep(16000)]);
    if (performance.now() - t0i < 5000) await sleep(5000 - (performance.now() - t0i));

    // 2. hold still with the arm down: that's the starting position
    if (!stopReq) U.say("Arm down by your side. Hold still.");
    $("lCue").className = "cue info"; $("lCue").textContent = "Arm resting down by your side · hold still";
    for (let tries = 0; ; tries++) {
      for (let k = DEMO.READY_S; k > 0 && !stopReq; k--) { $("lPhase").textContent = `starting in ${k}`; if (k <= 3) U.beep(660, 120); await sleep(1000); }
      if (stopReq) break;
      const moved = coach.finishCalibration();
      if (moved <= C.CALIB_MAX_DEG || tries >= 2) break;
      U.say("I felt some movement. Arm down by your side, and hold still."); // the start position would be wrong: again
      $("lCue").textContent = "I felt movement · arm down by your side · hold still"; $("lCue").className = "cue fix";
      coach.calib = []; await sleep(1500);
    }

    // 3. the reps
    let lastIdleSay = 0;
    const t0 = performance.now();
    if (!stopReq) {
      mode = "go"; U.startCapture(); U.beep(990, 300);
      U.say("Go! Out to the side, and up, slowly.");
      $("lCue").className = "cue info"; $("lCue").textContent = "Go! Out to the side and up, slowly";
      while (!done && !stopReq && performance.now() - t0 < DEMO.MAX_S * 1000) {
        drawLive(coach.angle, C.TARGET_PEAK);
        $("lPhase").textContent = { rest: "arm down", up: "going up", down: "coming down" }[coach.phase] || "";
        $("lBar").style.width = Math.min(100, (coach.reps.length / DEMO.REPS) * 100) + "%";
        const idle = coach.idleSeconds();
        if (idle > C.IDLE_S) {
          // the phone isn't moving: say so (a phone left on the desk never counts)
          $("lTrack").className = "tracking bad"; $("lTrack").textContent = "I can't feel any movement. Is the phone in your right hand?";
          if (performance.now() - lastIdleSay > 9000) { lastIdleSay = performance.now(); U.say("I can't feel any movement. Keep the phone in your right hand, and raise your arm."); }
        } else { $("lTrack").className = "tracking ok"; $("lTrack").textContent = `Tracking your arm ✓ ${Math.round(coach.angle)}°  ·  green dashes: reach this high`; }
        await sleep(50);
      }
      if (done) await sleep(1800); // let the last count finish
    }
    mode = "off"; off(); clearInterval(simTimer);
    let samples = U.stopCapture();
    if (U.SIM) samples = Synth.make(DEMO.MOVE, "good", 7, 30).samples;
    const secs = Math.round((performance.now() - t0) / 1000);
    U.beep(990, 120); setTimeout(() => U.beep(1320, 200), 160);
    $("live").classList.add("hidden"); running = false;

    // ---------------- summary, in plain words ----------------
    const reps = coach.reps, n = reps.length;
    let score = 0;
    if (n && samples.length > 60) {
      const rec = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, move: DEMO.MOVE, variant: "good", kind: "attempt",
        t: new Date().toISOString(), ua: navigator.userAgent, durationS: secs, demo: "seated_reach",
        reps: reps.map((r) => ({ peak: r.peak, upS: +r.upS.toFixed(2), downS: +r.downS.toFixed(2), cue: r.cue })), samples };
      // raw motion is ~0.3 MB a round and phone storage is ~5 MB: keep only the last 3 rounds of raw data (the log stays)
      let recs = U.store.load(); recs.push(rec);
      const rounds = recs.filter((x) => x.demo); if (rounds.length > 3) { const drop = new Set(rounds.slice(0, rounds.length - 3).map((x) => x.id)); recs = recs.filter((x) => !drop.has(x.id)); }
      U.store.save(recs);
      score = S.score(rec, DEMO.MOVE, refs).total;
    }
    const cnt = (f) => reps.filter(f).length;
    const full = cnt((r) => r.full), notHoriz = cnt((r) => !r.horizontal), short = cnt((r) => r.horizontal && !r.full);
    const fast = cnt((r) => r.fastUp || r.fastDown), fastDown = cnt((r) => r.fastDown), slow = cnt((r) => r.slow), drift = cnt((r) => r.drifted), clean = cnt((r) => r.kind === "good");
    const lines = [];
    if (!n) lines.push(`<div class="bad">No reps detected. The phone has to move with your arm: hold it in your right hand, start with the arm down by your side, and raise it all the way up.</div>`);
    else {
      lines.push(`<div>You did <b>${n}</b> rep${n === 1 ? "" : "s"} in ${secs} seconds${stopReq ? " (stopped early)" : ""}.</div>`);
      lines.push(`<div class="${full === n ? "good" : ""}"><b>${full} of ${n}</b> went all the way up${full === n ? ". Great reach." : "."}</div>`);
      if (short) lines.push(`<div class="bad">${short} stopped before vertical: reach straight up.</div>`);
      if (notHoriz) lines.push(`<div class="bad">${notHoriz} didn't reach shoulder height.</div>`);
      if (fast) lines.push(`<div class="bad">${fast} ${fast === 1 ? "was" : "were"} too fast${fastDown ? ` (${fastDown} on the way down)` : ""}: take about 3 seconds each way.</div>`);
      if (slow) lines.push(`<div class="bad">${slow} ${slow === 1 ? "was" : "were"} slower than needed.</div>`);
      if (drift) lines.push(`<div class="bad">${drift} drifted forward or back: keep the arm out to the side.</div>`);
      if (clean === n) lines.push(`<div class="good">Every rep was clean. Nice work.</div>`);
      else lines.push(`<div><b>${clean} of ${n}</b> needed no correction.</div>`);
    }
    $("summary").classList.remove("hidden");
    $("sScore").textContent = score;
    $("sHow").textContent = n ? "Score: how close your movement was to the trainer's (height, speed, smoothness), out of 100." : "No movement, no score.";
    $("sPlain").innerHTML = lines.join("");
    $("sReps").innerHTML = n ? `<tr><th>#</th><th class="n">height</th><th class="n">up</th><th class="n">down</th><th>coach said</th></tr>` +
      reps.map((r, i) => `<tr><td>${i + 1}</td><td class="n">${r.peak}°</td><td class="n">${r.upS.toFixed(1)} s</td><td class="n">${r.downS.toFixed(1)} s</td><td>${r.cue}</td></tr>`).join("") : "";
    if (n) { const log = loadLog(); log.push({ t: Date.now(), reps: n, full, score, secs }); try { localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-200))); } catch {} renderLog(); }
    const fixes = {}; for (const r of reps) if (r.kind !== "good") fixes[r.cue] = (fixes[r.cue] || 0) + 1;
    const top = Object.entries(fixes).sort((a, b) => b[1] - a[1])[0];
    U.say(n ? `Done. ${n} reps, ${full} all the way up. Your score is ${score}.${top ? ` Next time: ${top[0].split(". ").pop()}.` : " Great form."}`
      : "Done. I didn't feel any reps. Hold the phone in your right hand, and raise your arm all the way up.");
    $("summary").scrollIntoView({ behavior: "smooth" });
  });
})();

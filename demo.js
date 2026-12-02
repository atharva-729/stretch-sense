// The seated demo: one exercise (overhead reach, seated, phone in the RIGHT hand), 10 reps, with a live voice coach.
// Laptop: a QR to open it on the phone, plus the guide. Phone: Enable sensors -> Start -> ~10 s spoken explanation ->
// "arm down, hold still" -> "arm straight up, hold it" (the two calibration points: this is what makes it work however
// the phone is held) -> "lower your arm" -> 10 reps: every rep is counted out loud with one tip -> plain-language
// summary, score, and a daily log. A phone that doesn't move (left on the desk) gets no reps and a score of 0.
(() => {
  "use strict";
  const U = StretchUI, $ = U.$, S = StretchCore;
  const DEMO = { REPS: 10, MAX_S: 150, READY_S: 4, TOP_WAIT_S: 12, TOP_MIN_S: 3, LOWER_WAIT_S: 6, MOVE: "overhead_reach" };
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
    for (const c of document.querySelectorAll("#laptopView .gripCv")) StickFigure.gripDemo(c, c.dataset.good === "1");
    return;
  }

  // ---------------- phone ----------------
  for (const c of document.querySelectorAll("#phoneView .gripCv")) StickFigure.gripDemo(c, c.dataset.good === "1"); // how to hold the phone
  let targets = null;
  U.loadRepoRefs().then((r) => {
    const recs = U.store.load(), ids = new Set();
    const all = [...r.refs, ...recs.filter((x) => x.kind === "reference")].filter((x) => !ids.has(x.id) && ids.add(x.id));
    const ref = S.buildReferences(all)[DEMO.MOVE];
    if (ref) { // the trainer's reach sets how slow "good" is (how high is set by your own "arm up" position)
      targets = { up: Math.max(1.8, Math.min(4, ref.period / 2)), down: Math.max(1.8, Math.min(4, ref.period / 2)) };
      $("refInfo").textContent = `Speed coached against the trainer's reach: about ${targets.up.toFixed(1)} s up, ${targets.down.toFixed(1)} s down.`;
    } else $("refInfo").textContent = "Speed coached against a steady reach: about 2.5 s up, 2.5 s down.";
  }).catch(() => {});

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

  // what the round is doing right now: off | ready (arm down, hold) | top (arm up, hold) | lower | go (reps)
  let mode = "off";

  // SIM mode: no sensors, a simulated arm that follows the steps. ?sim = phone along the arm, ?sim=facing = held
  // "screen facing you" (barely tilts), ?sim=wrist = only the phone tilting in the hand at desk level (should not count)
  let simTimer = null;
  function simFeed(fn) {
    const kind = Q.get("sim"), R = Math.PI / 180, ease = (p) => (1 - Math.cos(Math.PI * p)) / 2;
    const radius = kind === "wrist" ? 0.05 : 0.6; // m: the circle the phone moves on
    let th = 0, last = performance.now(), repT = 0, w0 = 0;
    simTimer = setInterval(() => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const th0 = th;
      if (mode === "go") { repT += dt; const ph = repT % 6.6; th = ph < 0.6 ? 0 : ph < 3.6 ? 175 * ease((ph - 0.6) / 3) : 175 * (1 - ease((ph - 3.6) / 3)); }
      else { const goal = mode === "top" ? 172 : 0; th += Math.sign(goal - th) * Math.min(Math.abs(goal - th), 90 * dt); }
      let g;
      if (kind === "facing") { const f = Math.max(0, Math.min(90, th - 90)) * R; g = [0, 9.81 * Math.cos(f), 9.81 * Math.sin(f)]; }
      else g = [9.81 * Math.sin(th * R), 9.81 * Math.cos(th * R), 0];
      const w = dt > 0 ? ((th - th0) * R) / dt : 0, al = dt > 0 ? (w - w0) / dt : 0; w0 = w; // arm turn rate (rad/s)
      const n = () => 0.08 * (Math.random() - 0.5);
      fn(g.map((v) => v + 0.1 * (Math.random() - 0.5)), [n(), n(), w / R + n()], now, [-w * w * radius + n(), al * radius + n(), n()]);
    }, 16);
  }

  // Spoken (and shown) before every round, about 12 seconds
  const INTRO = [
    "Here's how it works.",
    "Hold the phone firmly in your right hand, like an extension of your arm. It must tilt with your arm: when your arm is up, the top of the phone points at the ceiling.",
    "First, I'll learn your arm: arm down by your side, then arm straight up.",
    "Then ten slow reaches: out to the side and up, and back down when I say down.",
    "I'll count each one. You don't need to look at the screen.",
  ];

  let running = false, stopReq = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let skipIntro = () => {};
  $("stop").addEventListener("click", () => { stopReq = true; skipIntro(); });
  $("skipIntro").addEventListener("click", () => skipIntro());
  $("again").addEventListener("click", () => { $("summary").classList.add("hidden"); $("start").click(); });

  $("start").addEventListener("click", async () => {
    if (running) return;
    U.unlockSpeech();
    const intro = U.say(INTRO.join(" ")); // start talking inside the tap (iPhone only allows speech that starts from a tap)
    running = true; stopReq = false;

    let done = false;
    const coach = new ReachCoach.Coach({ targets: targets || undefined, armCheck: !Q.has("nocheck"),
      onReject: () => { // only the phone tilted (hand at desk level): not counted
        U.say("That one didn't count. Only the phone tilted. Lift your whole arm.");
        cueText("Didn't count: only the phone tilted · lift your whole arm", "bad");
      },
      onCue: (text, kind) => { U.say(text); $("lCue").textContent = text; $("lCue").className = "cue " + kind; },
      onRep: (r, n) => {
        $("lCount").innerHTML = `${n}<small> / ${DEMO.REPS}</small>`;
        U.say(`${n}. ${r.cue}.`); // every rep is counted out loud, with one tip
        $("lCue").textContent = `${n}. ${r.cue}`; $("lCue").className = "cue " + r.kind;
        if (n >= DEMO.REPS) done = true;
      },
    });
    coach.counting = false; // nothing counts until "Go"
    const C = coach.C, clearCalib = () => { coach.calib = []; coach.calibT = []; };
    const cueText = (text, kind = "info") => { $("lCue").className = "cue " + kind; $("lCue").textContent = text; };
    $("live").classList.remove("hidden"); $("summary").classList.add("hidden");
    const drawLive = StickFigure.liveSeated($("liveFig"));
    drawLive(0, C.TARGET_PEAK);
    $("lCount").innerHTML = `0<small> / ${DEMO.REPS}</small>`; $("lBar").style.width = "0%";
    $("lPhase").textContent = "how it works"; $("lCue").className = "cue info explain";
    $("lCue").innerHTML = INTRO.slice(1).map((l) => `<div>${l}</div>`).join("");
    $("lTrack").className = "tracking"; $("lTrack").textContent = "This is you: the blue arm will follow your phone · green dashes: reach this high";

    mode = "ready";
    const onSample = (g, r, t, a) => { if (mode === "ready" || mode === "top") coach.calibrate(g, t); if (mode !== "off") coach.push(g, t, r, a); };
    const off = U.onSample(onSample);
    if (U.SIM) simFeed(onSample);
    try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch {}

    // 1. explanation (wait for the voice to finish, at most ~22 s; at least 6 s so it can be read; or until "Skip intro")
    let skipped = false;
    const skipP = new Promise((r) => { skipIntro = () => { skipped = true; try { speechSynthesis.cancel(); } catch {} r(); }; });
    $("skipIntro").classList.remove("hidden");
    const t0i = performance.now();
    await Promise.race([intro, sleep(22000), skipP]);
    if (!skipped && performance.now() - t0i < 6000) await Promise.race([sleep(6000 - (performance.now() - t0i)), skipP]);
    skipIntro = () => {}; $("skipIntro").classList.add("hidden");
    if (skipped) await sleep(400); // iPhone drops speech started straight after a cancel

    // 2. arm down, hold still: the first calibration point
    if (!stopReq) U.say("Arm down by your side. Hold still.");
    cueText("Arm resting down by your side · hold still");
    for (let tries = 0; ; tries++) {
      for (let k = DEMO.READY_S; k > 0 && !stopReq; k--) { $("lPhase").textContent = `hold still ${k}`; if (k <= 3) U.beep(660, 120); await sleep(1000); }
      if (stopReq) break;
      const moved = coach.finishCalibration();
      if (moved <= C.CALIB_MAX_DEG || tries >= 2) break;
      U.say("I felt some movement. Arm down by your side, and hold still."); // the start position would be wrong: again
      cueText("I felt movement · arm down by your side · hold still", "fix");
      clearCalib(); await sleep(1500);
    }

    // 3. arm straight up, hold it: the second calibration point (from here on, 180° = where you held your arm up)
    // If the phone hardly tilted (held upright the whole time, like "screen facing you"), explain once and ask again.
    if (!stopReq) {
      mode = "top"; U.beep(880, 150);
      let why = "first", toldTilt = false;
      for (let attempt = 0; attempt < 3 && !stopReq; attempt++) {
        clearCalib();
        const line = {
          first: "Good. Now raise your arm straight up, as high as it goes, and hold it there.",
          noup: "Raise your arm straight up, and keep it still up there for a moment.",
          tilt: "Your phone hardly tilted. Lower your arm. Hold the phone like an extension of your arm, so that at the top, the top of the phone points at the ceiling. Now, arm straight up again, and hold it.",
        }[why];
        const spoken = U.say(line);
        cueText(why === "tilt" ? "The phone hardly tilted · let it tilt with your arm: at the top, the top of the phone points at the ceiling" : "Arm straight up, as high as it goes · hold it there", why === "first" ? "info" : "fix");
        $("lTrack").className = "tracking"; $("lTrack").textContent = "Learning where “arm up” is for you";
        if (why === "tilt") { await Promise.race([spoken, sleep(16000)]); clearCalib(); } // the arm was still up: start fresh once they've heard it
        const tA = performance.now();
        while (!stopReq && performance.now() - tA < DEMO.TOP_WAIT_S * 1000) {
          drawLive(Math.min(180, coach.angle), 180);
          const p = coach.topProbe();
          $("lPhase").textContent = p.from >= C.TOP_MIN_DEG ? (p.steady ? "holding ✓" : "hold it still") : "arm up";
          if (p.ready && performance.now() - tA > DEMO.TOP_MIN_S * 1000) { coach.finishTop(); break; }
          await sleep(50);
        }
        if (coach.uTop && (coach.timingOK || toldTilt)) break;           // good, or already explained once: go with it
        if (coach.uTop) { coach.clearTop(); why = "tilt"; toldTilt = true; continue; }
        if (why === "noup") break;                                        // asked twice already
        why = "noup";
      }
      if (!stopReq && coach.uTop) {
        U.beep(990, 150); U.say("Got it. Now lower your arm to your side. Keep holding the phone the same way.");
        cueText("Got it ✓ · lower your arm to your side", "good");
      } else if (!stopReq) {
        U.say("I couldn't feel your arm go up. Let's start anyway. Keep the phone in your right hand.");
        cueText("Couldn't feel your arm go up · keep the phone in your right hand", "fix");
      }
      mode = "lower";
      const tL = performance.now();
      await sleep(1200);
      while (!stopReq && coach.uTop && coach.angle > C.REST_DEG && performance.now() - tL < DEMO.LOWER_WAIT_S * 1000) { drawLive(coach.angle, C.TARGET_PEAK); $("lPhase").textContent = "arm down"; await sleep(50); }
      await sleep(600);
    }

    // 4. the reps
    let lastIdleSay = 0;
    const t0 = performance.now();
    if (!stopReq) {
      coach.startCounting(); mode = "go"; U.startCapture(); U.beep(990, 300);
      U.say("Go! Out to the side, and up, slowly.");
      cueText("Go! Out to the side and up, slowly");
      while (!done && !stopReq && performance.now() - t0 < DEMO.MAX_S * 1000) {
        drawLive(coach.angle, C.TARGET_PEAK);
        $("lPhase").textContent = { rest: "arm down", wait: "arm down", up: "going up", down: "coming down" }[coach.phase] || "";
        $("lBar").style.width = Math.min(100, (coach.reps.length / DEMO.REPS) * 100) + "%";
        const idle = coach.idleSeconds();
        if (idle > C.IDLE_S) {
          // the phone isn't moving: say so (a phone left on the desk never counts)
          $("lTrack").className = "tracking bad"; $("lTrack").textContent = "I can't feel any movement. Is the phone in your right hand?";
          if (performance.now() - lastIdleSay > 9000) { lastIdleSay = performance.now(); U.say("I can't feel any movement. Keep the phone in your right hand, and raise your arm."); }
        } else { $("lTrack").className = "tracking ok"; $("lTrack").textContent = `Tracking your arm ✓ ${Math.round(Math.min(180, coach.angle))}°  ·  green dashes: reach this high`; }
        await sleep(50);
      }
      if (done) await sleep(1800); // let the last count finish
    }
    mode = "off"; off(); clearInterval(simTimer);
    const samples = U.stopCapture();
    const secs = Math.round((performance.now() - t0) / 1000);
    U.beep(990, 120); setTimeout(() => U.beep(1320, 200), 160);
    $("live").classList.add("hidden"); running = false;

    // ---------------- summary, in plain words ----------------
    const reps = coach.reps, n = reps.length, score = coach.score(DEMO.REPS), rejected = coach.rejected.length;
    if ((n || rejected) && samples.length > 60) {
      const rec = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, move: DEMO.MOVE, variant: "good", kind: "attempt",
        t: new Date().toISOString(), ua: navigator.userAgent, durationS: secs, demo: "seated_reach", score,
        calib: { span: coach.span, timingOK: coach.timingOK }, targets: { peak: C.TARGET_PEAK, up: C.TARGET_UP_S, down: C.TARGET_DOWN_S },
        reps: reps.map((r) => ({ peak: r.peak, upS: +r.upS.toFixed(2), downS: +r.downS.toFixed(2), radius: r.radius, cue: r.cue })),
        rejected: coach.rejected.map((r) => ({ peak: r.peak, radius: r.radius })), samples };
      // raw motion is ~0.3 MB a round and phone storage is ~5 MB: keep only the last 3 rounds of raw data (the log stays)
      let recs = U.store.load(); recs.push(rec);
      const rounds = recs.filter((x) => x.demo); if (rounds.length > 3) { const drop = new Set(rounds.slice(0, rounds.length - 3).map((x) => x.id)); recs = recs.filter((x) => !drop.has(x.id)); }
      try { localStorage.setItem(U.SIM ? "stretchsense.sim.v1" : "stretchsense.recs.v1", JSON.stringify(recs)); } catch {} // never interrupt the summary with an alert
    }
    const cnt = (f) => reps.filter(f).length;
    const full = cnt((r) => r.full), notHoriz = cnt((r) => !r.horizontal), short = cnt((r) => r.horizontal && !r.full);
    const fast = cnt((r) => r.fastUp || r.fastDown), fastDown = cnt((r) => r.fastDown), slow = cnt((r) => r.slow), clean = cnt((r) => r.kind === "good");
    const lines = [];
    if (rejected) lines.push(`<div class="bad"><b>${rejected}</b> movement${rejected === 1 ? "" : "s"} didn't count: only the phone tilted, your arm didn't go up. Lift your whole arm.</div>`);
    if (!n && !rejected) lines.push(`<div class="bad">No reps detected. The phone has to move with your arm: hold it in your right hand, start with the arm down by your side, and raise it all the way up.</div>`);
    else if (n) {
      lines.push(`<div>You did <b>${n}</b> rep${n === 1 ? "" : "s"} in ${secs} seconds${stopReq ? " (stopped early)" : ""}.</div>`);
      lines.push(`<div class="${full === n ? "good" : ""}"><b>${full} of ${n}</b> went all the way up${full === n ? ". Great reach." : "."}</div>`);
      if (short) lines.push(`<div class="bad">${short} stopped before the top: reach straight up.</div>`);
      if (notHoriz) lines.push(`<div class="bad">${notHoriz} didn't reach shoulder height.</div>`);
      if (fast) lines.push(`<div class="bad">${fast} ${fast === 1 ? "was" : "were"} too fast${fastDown ? ` (${fastDown} on the way down)` : ""}: take about 3 seconds each way.</div>`);
      if (slow) lines.push(`<div class="bad">${slow} ${slow === 1 ? "was" : "were"} slower than needed.</div>`);
      if (clean === n) lines.push(`<div class="good">Every rep was clean. Nice work.</div>`);
      else lines.push(`<div><b>${clean} of ${n}</b> needed no correction.</div>`);
      if (!coach.timingOK) lines.push(`<div class="small">Speed wasn't judged this time: the phone barely turned between "arm down" and "arm up". Next time, hold it firmly with your wrist straight, without turning it to look at the screen.</div>`);
      else if (!coach.uTop) lines.push(`<div class="small">The "arm up" step didn't work this time, so height is judged from how far the phone turned. Hold your arm straight up and still when asked.</div>`);
    }
    $("summary").classList.remove("hidden");
    $("sScore").textContent = score;
    $("sHow").textContent = n ? (coach.timingOK ? "Score out of 100: 60 for how high you reached, 40 for a steady speed up and down." : "Score out of 100, for how high you reached.") + (n < DEMO.REPS ? ` Lower because you did ${n} of ${DEMO.REPS} reps.` : "") : rejected ? "Only the phone tilted, so no score." : "No movement, no score.";
    $("sPlain").innerHTML = lines.join("");
    $("sReps").innerHTML = n || rejected ? `<tr><th>#</th><th class="n">height</th><th class="n">up</th><th class="n">down</th><th class="n">arc</th><th>coach said</th></tr>` +
      reps.map((r, i) => `<tr><td>${i + 1}</td><td class="n">${Math.min(180, r.peak)}°</td><td class="n">${r.upS.toFixed(1)} s</td><td class="n">${r.downS.toFixed(1)} s</td><td class="n">${r.radius == null ? "–" : r.radius.toFixed(2) + " m"}</td><td>${r.cue}</td></tr>`).join("") +
      coach.rejected.map((r) => `<tr><td>✗</td><td class="n">${Math.min(180, r.peak)}°</td><td class="n">${r.upS.toFixed(1)} s</td><td class="n">${r.downS.toFixed(1)} s</td><td class="n">${r.radius.toFixed(2)} m</td><td>didn't count: only the phone tilted</td></tr>`).join("") : "";
    if (n) { const log = loadLog(); log.push({ t: Date.now(), reps: n, full, score, secs }); try { localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-200))); } catch {} renderLog(); }
    const fixes = {}; for (const r of reps) if (r.kind !== "good") fixes[r.cue] = (fixes[r.cue] || 0) + 1;
    const top = Object.entries(fixes).sort((a, b) => b[1] - a[1])[0];
    U.say(!n && rejected ? "Done. None of those counted: only the phone tilted. Next time, lift your whole arm." : n ? `Done. ${n} reps, ${full} all the way up. Your score is ${score}.${top ? ` Next time: ${top[0].split(". ").pop()}.` : " Great form."}`
      : "Done. I didn't feel any reps. Hold the phone in your right hand, and raise your arm all the way up.");
    $("summary").scrollIntoView({ behavior: "smooth" });
  });
})();

// Stretch together, phone side. Same coaching as the main page (coach.js), plus the room:
// name -> "I'm ready" (spoken explanation, hold still) -> ready, waiting for the host's Begin -> 10 coached reps ->
// summary. About 4 times a second the phone sends its step, rep count, arm angle and current tip to the shared screen.
(() => {
  "use strict";
  if (window.__collabMode !== "player") return;
  const U = StretchUI, S = StretchCore, $ = (id) => document.getElementById(id);
  const REPS = 10, MAX_S = 150, READY_S = 4, MOVE = "overhead_reach";
  $("phoneView").classList.remove("hidden");
  StickFigure.guide($("guide"), "seated_reach");

  const link = new PhoneLink("stretch");
  $("pName").value = link.name || "";
  const linkLine = () => { const st = link.status(); $("link").className = "link " + st.state; $("link").textContent = st.text; };
  linkLine(); setInterval(linkLine, 1000);
  if (!link.room) { $("joinCard").innerHTML = `<div class="small">This page joins a shared screen. Scan the QR code on the laptop, or <a href="../">do it on your own</a>.</div>`; return; }

  // ---- what the shared screen sees ----
  const me = { st: "joined", reps: 0, of: REPS, a: 0, cue: "", k: "info", sc: null, full: 0, idle: false, rid: 0 };
  const send = () => link.send({ t: "s", ...me, a: Math.round(me.a) });
  setInterval(send, 250);
  let hostPh = "idle", hostRid = 0;
  link.onmsg = (m) => {
    if (m.t !== "hello") return;
    hostPh = m.ph; hostRid = m.rid;
    if (m.ph === "go" && me.st === "ready" && m.rid !== me.lastRid) startReps(m.rid);
  };

  // ---- references: the trainer's reach sets the targets ----
  let refs = {}, targets = null;
  U.loadRepoRefs().then((r) => {
    refs = S.buildReferences(r.refs);
    const ref = refs[MOVE];
    if (ref) targets = { peak: Math.max(120, Math.min(165, ref.range * 0.95)), up: Math.max(1.8, Math.min(4, ref.period / 2)), down: Math.max(1.8, Math.min(4, ref.period / 2)) };
  });

  const INTRO = [
    "Here's how it works.",
    "Sit tall, with the phone in your right hand, and your arm resting down by your side.",
    "When the host presses begin, raise your arm out to the side, and up until it's vertical, slowly.",
    "Then lower it slowly. Ten times.",
    "I'll count each one, and tell you if you're too fast, too slow, or not high enough.",
  ];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let coach = null, mode = "off", stopReq = false, drawLive = null, samplesOff = null, simTimer = null;

  function newCoach() {
    coach = new ReachCoach.Coach({ targets: targets || undefined,
      onCue: (text, kind) => { if (mode !== "go") return; U.say(text); me.cue = text; me.k = kind; $("lCue").textContent = text; $("lCue").className = "cue " + kind; },
      onRep: (r, n) => {
        if (mode !== "go") return;
        me.reps = n; me.cue = r.cue; me.k = r.kind;
        $("lCount").innerHTML = `${n}<small> / ${REPS}</small>`;
        U.say(`${n}. ${r.cue}.`);
        $("lCue").textContent = `${n}. ${r.cue}`; $("lCue").className = "cue " + r.kind;
        $("lBar").style.width = Math.min(100, (n / REPS) * 100) + "%";
        send();
      },
    });
  }
  const onSample = (g, r, t) => { if (!coach) return; if (mode === "still") { coach.calibrate(g); coach.push(g, t); } else if (mode === "wait" || mode === "go") coach.push(g, t); };
  function simFeed() { // SIM mode on a laptop: hold still (first synthetic sample) until the reps start, then stream the motion
    const rows = Synth.make(MOVE, "good", Math.floor(Math.random() * 1e6), 120).samples; let i = 0, t0 = 0;
    simTimer = setInterval(() => {
      if (mode !== "go") { const r = rows[0]; onSample([r[1], r[2], r[3]], null, performance.now()); return; }
      if (!t0) t0 = performance.now();
      const el = performance.now() - t0; while (i < rows.length && rows[i][0] <= el) { const r = rows[i++]; onSample([r[1], r[2], r[3]], null, t0 + r[0]); }
    }, 16);
  }

  // ---- 1. ready: explanation + hold still ----
  $("enable").addEventListener("click", async () => {
    const name = $("pName").value.trim().slice(0, 24);
    if (!name) { $("pName").focus(); $("introWarn").textContent = "Type your name first: it shows on the shared screen."; return; }
    link.name = name; try { localStorage.setItem("ss.collab.name", name); } catch {}
    U.unlockSpeech();
    const intro = U.say(INTRO.join(" ")); // start talking inside the tap (iPhone)
    me.st = "intro"; send();
    const r = await U.enableSensors();
    if (!r.ok) { $("introWarn").textContent = r.msg; me.st = "joined"; return; }
    try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch {}
    if (!samplesOff) { samplesOff = U.onSample(onSample); if (U.SIM) simFeed(); }
    $("live").classList.remove("hidden"); $("summary").classList.add("hidden");
    drawLive = StickFigure.liveSeated($("liveFig"));
    newCoach(); drawLive(0, coach.C.TARGET_PEAK);
    $("lCount").innerHTML = `0<small> / ${REPS}</small>`; $("lBar").style.width = "0%"; $("lPhase").textContent = "how it works";
    $("lCue").className = "cue info explain"; $("lCue").innerHTML = INTRO.slice(1).map((l) => `<div>${l}</div>`).join("");
    $("lTrack").className = "tracking"; $("lTrack").textContent = "This is you: the blue arm will follow your phone";
    const t0 = performance.now();
    await Promise.race([intro, sleep(16000)]);
    if (performance.now() - t0 < 5000) await sleep(5000 - (performance.now() - t0));
    await holdStill();
  });

  async function holdStill() {
    stopReq = false; mode = "still"; me.st = "still"; me.reps = 0; me.cue = ""; me.full = 0; me.sc = null; send();
    U.say("Arm down by your side. Hold still.");
    $("lCue").className = "cue info"; $("lCue").textContent = "Arm resting down by your side · hold still";
    for (let tries = 0; ; tries++) {
      for (let k = READY_S; k > 0 && !stopReq; k--) { $("lPhase").textContent = `hold still ${k}`; if (k <= 3) U.beep(660, 120); await sleep(1000); }
      const moved = coach.finishCalibration();
      if (moved <= coach.C.CALIB_MAX_DEG || tries >= 2 || stopReq) break;
      U.say("I felt some movement. Arm down by your side, and hold still."); // the start position would be wrong: again
      $("lCue").textContent = "I felt movement · arm down by your side · hold still"; $("lCue").className = "cue fix";
      mode = "still"; await sleep(1500);
    }
    mode = "wait"; me.st = "ready"; send();
    if (hostPh === "go" && hostRid && hostRid !== me.lastRid) return startReps(hostRid); // the round already began: join it
    U.say("You're ready. Wait for the host to press begin.");
    $("lPhase").textContent = "ready ✓"; $("lCue").className = "cue good"; $("lCue").textContent = "Ready ✓ Waiting for the host to press Begin";
    setTimeout(() => { if (me.st === "ready") $("solo").classList.remove("hidden"); }, 12000);
    waitLoop();
  }
  async function waitLoop() { // show the arm moving while waiting, so people see it's tracking them
    while (mode === "wait") { drawLive(coach.angle, coach.C.TARGET_PEAK); me.a = coach.angle; $("lTrack").className = "tracking ok"; $("lTrack").textContent = `Tracking your arm ✓ ${Math.round(coach.angle)}°`; await sleep(60); }
  }
  $("solo").addEventListener("click", () => { if (me.st === "ready") startReps(-Date.now()); });
  $("stop").addEventListener("click", () => { stopReq = true; if (mode === "wait") { mode = "off"; finish(); } });

  // ---- 2. the reps ----
  async function startReps(rid) {
    if (mode === "go") return;
    $("solo").classList.add("hidden");
    me.lastRid = rid; me.rid = rid;
    coach.reps = []; coach.phase = "rest"; coach.rep = null; coach.goodStreak = 0; coach.lastMoveAt = 0;
    mode = "go"; me.st = "go"; me.reps = 0; send();
    U.startCapture(); U.beep(990, 300); U.say("Go! Out to the side, and up, slowly.");
    $("lCue").className = "cue info"; $("lCue").textContent = "Go! Out to the side and up, slowly";
    const t0 = performance.now(); let lastIdleSay = 0;
    while (!stopReq && coach.reps.length < REPS && performance.now() - t0 < MAX_S * 1000) {
      drawLive(coach.angle, coach.C.TARGET_PEAK); me.a = coach.angle;
      $("lPhase").textContent = { rest: "arm down", up: "going up", down: "coming down" }[coach.phase] || "";
      me.idle = coach.idleSeconds() > coach.C.IDLE_S;
      if (me.idle) {
        $("lTrack").className = "tracking bad"; $("lTrack").textContent = "I can't feel any movement. Is the phone in your right hand?";
        if (performance.now() - lastIdleSay > 9000) { lastIdleSay = performance.now(); U.say("I can't feel any movement. Keep the phone in your right hand, and raise your arm."); }
      } else { $("lTrack").className = "tracking ok"; $("lTrack").textContent = `Tracking your arm ✓ ${Math.round(coach.angle)}°`; }
      await sleep(50);
    }
    if (coach.reps.length >= REPS) await sleep(1800);
    finish(Math.round((performance.now() - t0) / 1000));
  }

  // ---- 3. summary ----
  function finish(secs = 0) {
    mode = "off"; me.idle = false;
    let samples = U.stopCapture();
    if (U.SIM) samples = Synth.make(MOVE, "good", 7, 30).samples;
    $("live").classList.add("hidden"); U.beep(990, 120); setTimeout(() => U.beep(1320, 200), 160);
    const reps = coach ? coach.reps : [], n = reps.length;
    let score = 0;
    if (n && samples.length > 60) {
      const rec = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, move: MOVE, variant: "good", kind: "attempt",
        t: new Date().toISOString(), ua: navigator.userAgent, durationS: secs, demo: "collab_reach", room: link.room, samples };
      score = S.score(rec, MOVE, refs).total;
      // raw motion is ~0.3 MB a round and phone storage is ~5 MB: keep only the last 3 rounds of raw data (the log stays)
      let recs = U.store.load(); recs.push(rec);
      const rounds = recs.filter((x) => x.demo); if (rounds.length > 3) { const drop = new Set(rounds.slice(0, rounds.length - 3).map((x) => x.id)); recs = recs.filter((x) => !drop.has(x.id)); }
      U.store.save(recs);
    }
    const cnt = (f) => reps.filter(f).length;
    const full = cnt((r) => r.full), short = cnt((r) => r.horizontal && !r.full), notH = cnt((r) => !r.horizontal);
    const fast = cnt((r) => r.fastUp || r.fastDown), slow = cnt((r) => r.slow), drift = cnt((r) => r.drifted), clean = cnt((r) => r.kind === "good");
    Object.assign(me, { st: n ? "done" : "joined", reps: n, full, sc: n ? score : null, cue: "", k: "good" }); send();
    const lines = [];
    if (!n) lines.push(`<div class="bad">No reps detected. Keep the phone in your right hand, start with the arm down by your side, and raise it all the way up.</div>`);
    else {
      lines.push(`<div>You did <b>${n}</b> rep${n === 1 ? "" : "s"}${secs ? ` in ${secs} seconds` : ""}.</div>`);
      lines.push(`<div class="${full === n ? "good" : ""}"><b>${full} of ${n}</b> went all the way up.</div>`);
      if (short) lines.push(`<div class="bad">${short} stopped before vertical: reach straight up.</div>`);
      if (notH) lines.push(`<div class="bad">${notH} didn't reach shoulder height.</div>`);
      if (fast) lines.push(`<div class="bad">${fast} ${fast === 1 ? "was" : "were"} too fast: about 3 seconds each way.</div>`);
      if (slow) lines.push(`<div class="bad">${slow} ${slow === 1 ? "was" : "were"} slower than needed.</div>`);
      if (drift) lines.push(`<div class="bad">${drift} drifted forward or back: keep the arm out to the side.</div>`);
      lines.push(clean === n ? `<div class="good">Every rep was clean. Nice work.</div>` : `<div><b>${clean} of ${n}</b> needed no correction.</div>`);
    }
    $("summary").classList.remove("hidden");
    $("sScore").textContent = n ? score : 0;
    $("sHow").textContent = n ? "How close your movement was to the trainer's (height, speed, smoothness), out of 100." : "No movement, no score.";
    $("sPlain").innerHTML = lines.join("") + `<button id="againBtn" class="primary" style="margin-top:12px">Get ready for another round</button>`;
    $("againBtn").onclick = () => { $("summary").classList.add("hidden"); $("live").classList.remove("hidden"); newCoach(); holdStill(); };
    $("joinCard").classList.add("hidden");
    U.say(n ? `Done. ${n} reps, ${full} all the way up. Your score is ${score}. Look at the big screen.` : "Done. I didn't feel any reps.");
    $("summary").scrollIntoView({ behavior: "smooth" });
  }
})();

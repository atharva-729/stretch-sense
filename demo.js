// The seated demo: one exercise (overhead reach, seated, phone in the right hand) with a live voice coach.
// Laptop: a QR to open it on the phone, plus the guide. Phone: Enable sensors -> Start -> 6 s get-ready with the arm
// resting by your side (that's the start position) -> 45 s of reps with spoken cues -> score and a per-rep table.
(() => {
  "use strict";
  const U = StretchUI, $ = U.$, S = StretchCore;
  const DEMO = { SECONDS: 45, READY_S: 4, MOVE: "overhead_reach" }; // READY_S: hold still after the explanation

  // ---------------- laptop: QR + guide ----------------
  const Q = new URLSearchParams(location.search);
  const LAPTOP = Q.has("laptop") || (!Q.has("phone") && !U.isPhone());
  if (LAPTOP) {
    document.body.classList.add("wide"); $("phoneView").classList.add("hidden"); $("laptopView").classList.remove("hidden");
    const url = new URL(".", location.href).href;
    $("url").textContent = url;
    try { const q = qrcode(0, "M"); q.addData(url); q.make(); $("qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch {}
    StickFigure.guide($("lapGuide"), DEMO.MOVE);
    return;
  }

  // ---------------- phone ----------------
  $("secTxt").textContent = DEMO.SECONDS;
  StickFigure.guide($("guide"), DEMO.MOVE);
  let recs = U.store.load(), refs = {}, targets = null;
  U.loadRepoRefs().then((r) => {
    const ids = new Set(), all = [...r.refs, ...recs.filter((x) => x.kind === "reference")].filter((x) => !ids.has(x.id) && ids.add(x.id));
    refs = S.buildReferences(all);
    const ref = refs[DEMO.MOVE];
    if (ref) { // the trainer's reach sets how high and how slow "good" is
      targets = { peak: Math.max(110, Math.min(165, ref.range * 0.95)), up: Math.max(1.5, Math.min(4, ref.period / 2)), down: Math.max(1.5, Math.min(4, ref.period / 2)) };
      $("refInfo").textContent = `Coached against the trainer's reach: about ${Math.round(targets.peak)}° high, ${targets.up.toFixed(1)} s up and ${targets.down.toFixed(1)} s down.`;
    } else $("refInfo").textContent = "No trainer reference yet: coached against a full reach (150°), 2.5 s up and 2.5 s down.";
  });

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
    const rec = Synth.make(DEMO.MOVE, "good", Math.floor(Math.random() * 1e6), DEMO.SECONDS + DEMO.READY_S + 2);
    const rows = rec.samples, t0 = performance.now(); let i = 0;
    simTimer = setInterval(() => { const el = performance.now() - t0; while (i < rows.length && rows[i][0] <= el) { const r = rows[i++]; fn([r[1], r[2], r[3]], null, t0 + r[0]); } }, 16);
  }

  let running = false, stopReq = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  $("stop").addEventListener("click", () => { stopReq = true; });
  $("again").addEventListener("click", () => { $("summary").classList.add("hidden"); $("start").click(); });

  // Spoken (and shown) before every round, about 10 seconds
  const INTRO = [
    "Here's how it works.",
    "Sit tall, with the phone in your right hand, and your arm resting down by your side.",
    "When I say go, raise your arm out to the side, and all the way up over your head, slowly.",
    "Then lower it slowly, and repeat.",
    "I'll tell you if you go too fast, or not high enough.",
  ];

  $("start").addEventListener("click", async () => {
    if (running) return;
    U.unlockSpeech();
    // start talking right away, inside the tap (iPhone only allows speech that starts from a tap)
    const intro = U.say(INTRO.join(" "));
    running = true; stopReq = false;
    const coach = new ReachCoach.Coach({ targets: targets || undefined,
      onCue: (text, kind) => { U.say(text); $("lCue").textContent = text; $("lCue").className = "cue " + kind; },
      onRep: (r, n) => { $("lCount").textContent = n; },
    });
    const C = coach.C;
    $("lTgt").style.left = Math.min(100, (C.TARGET_PEAK / 180) * 100) + "%";
    $("live").classList.remove("hidden"); $("summary").classList.add("hidden");
    const stopGuide = StickFigure.guide($("liveGuide"), DEMO.MOVE);
    $("lCount").textContent = ""; $("lBar").style.width = "0%"; $("lMeter").style.width = "0%";
    $("lPhase").textContent = "how it works"; $("lCue").className = "cue info explain";
    $("lCue").innerHTML = INTRO.slice(1).map((l) => `<div>${l}</div>`).join("");

    let mode = "ready";
    const onSample = (g, r, t) => { if (mode === "ready") { coach.calibrate(g); coach.push(g, t); } else if (mode === "go") coach.push(g, t); };
    const off = U.onSample(onSample);
    if (U.SIM) simFeed(onSample);
    try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch {}

    // explanation first (wait for it to finish, at most about 16 s), then hold still -> start position
    const t0i = performance.now();
    await Promise.race([intro, sleep(16000)]);
    if (performance.now() - t0i < 5000) await sleep(5000 - (performance.now() - t0i)); // give people time to read if speech is off
    if (!stopReq) U.say("Arm down by your side. Hold still.");
    $("lCue").className = "cue info";
    for (let k = DEMO.READY_S; k > 0; k--) {
      if (stopReq) break;
      $("lPhase").textContent = "get ready"; $("lCount").textContent = k;
      $("lCue").textContent = "Sit tall · right arm resting down by your side · hold still";
      if (k <= 3) U.beep(660, 120);
      await sleep(1000);
    }
    if (!stopReq) {
      coach.finishCalibration();
      mode = "go"; U.startCapture(); U.beep(990, 300);
      U.say("Go! Out to the side, and up, slowly.");
      $("lCount").textContent = "0"; $("lCue").textContent = "Raise your arm out to the side, slowly"; $("lCue").className = "cue info";
      const t0 = performance.now(), dur = DEMO.SECONDS * 1000;
      while (performance.now() - t0 < dur && !stopReq) {
        $("lPhase").textContent = { rest: "reps · arm down", up: "reps · going up", down: "reps · coming down" }[coach.phase] || "reps";
        $("lMeter").style.width = Math.min(100, (coach.angle / 180) * 100) + "%";
        $("lBar").style.width = (((performance.now() - t0) / dur) * 100).toFixed(1) + "%";
        await sleep(60);
      }
    }
    mode = "off"; off(); clearInterval(simTimer); stopGuide();
    let samples = U.stopCapture();
    if (U.SIM) samples = Synth.make(DEMO.MOVE, "good", 7, DEMO.SECONDS).samples;
    U.beep(990, 120); setTimeout(() => U.beep(1320, 200), 160);
    $("live").classList.add("hidden"); running = false;

    // ---------------- summary ----------------
    const reps = coach.reps;
    let score = null;
    if (samples.length > 60) {
      const rec = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, move: DEMO.MOVE, variant: "good", kind: "attempt",
        t: new Date().toISOString(), ua: navigator.userAgent, durationS: DEMO.SECONDS, demo: "seated_reach",
        reps: reps.map((r) => ({ peak: r.peak, upS: +r.upS.toFixed(2), downS: +r.downS.toFixed(2), cue: r.cue })), samples };
      recs = U.store.load(); recs.push(rec); U.store.save(recs);
      score = S.score(rec, DEMO.MOVE, refs).total;
    }
    const good = reps.filter((r) => r.kind === "good").length;
    $("summary").classList.remove("hidden");
    $("sScore").textContent = score == null ? "–" : score;
    $("sSub").textContent = `${reps.length} reps · ${good} with no correction needed${stopReq ? " · stopped early" : ""}`;
    $("sReps").innerHTML = reps.length ? `<tr><th>#</th><th class="n">how high</th><th class="n">up</th><th class="n">down</th><th>coach said</th></tr>` +
      reps.map((r, i) => `<tr><td>${i + 1}</td><td class="n">${r.peak}°</td><td class="n">${r.upS.toFixed(1)} s</td><td class="n">${r.downS.toFixed(1)} s</td><td>${r.cue === "good" ? '<span class="good">good</span>' : r.cue}</td></tr>`).join("")
      : `<tr><td class="small">No reps found. Start with your right arm resting down by your side, then raise it all the way up and back down.</td></tr>`;
    const fixes = {}; for (const r of reps) if (r.kind !== "good") fixes[r.cue] = (fixes[r.cue] || 0) + 1;
    const top = Object.entries(fixes).sort((a, b) => b[1] - a[1])[0];
    $("sTips").textContent = top ? `Most common tip: "${top[0]}" (${top[1]}×). Target: about ${Math.round(C.TARGET_PEAK)}° high, ${C.TARGET_UP_S.toFixed(1)} s up, ${C.TARGET_DOWN_S.toFixed(1)} s down.` : reps.length ? "Clean reps. Nice." : "";
    U.say(reps.length ? `Done. ${reps.length} reps.${score != null ? ` Your score is ${score}.` : ""}${top ? ` Tip for next time: ${top[0]}.` : ""}` : "Done. I didn't catch any reps. Start with your arm down by your side, then reach all the way up.");
    $("summary").scrollIntoView({ behavior: "smooth" });
  });
})();

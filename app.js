// Stretch Sense: the one-page app. Tabs: Routine (the demo), Try a move, Trainer, Data.
// All tabs share one list of recordings and one set of references, so a take kept in Trainer counts everywhere at once.
(() => {
  "use strict";
  const U = StretchUI, $ = U.$, S = StretchCore, CFG = S.CONFIG, f = U.fmt, SR = StretchRoom;
  const COLORS = ["#ff6b6b", "#3dd6a3", "#5aa8ff"];
  const TRAINER_TAKES = 3;

  // ====================== which view ======================
  // Laptop (no motion sensors): laptop.js runs the room screen instead. ?phone / ?laptop force a view.
  // Phone with ?r=ROOM: joined a room (player), or the trainer with &role=trainer. Phone without a room: all tabs, on its own.
  const Q = new URLSearchParams(location.search);
  const ROOM = Q.get("r") ? Relay.cleanRoom(Q.get("r")) : "", ROLE = ROOM ? (Q.get("role") === "trainer" ? "trainer" : "player") : "solo";
  const LAPTOP = Q.has("laptop") || (!Q.has("phone") && !ROOM && !U.isPhone());
  window.__mode = LAPTOP ? "laptop" : ROLE;
  if (LAPTOP) { document.body.classList.add("wide"); $("phoneView").classList.add("hidden"); $("laptopView").classList.remove("hidden"); return; }

  let routineCfg = SR.DEFAULT_CONFIG();                 // replaced by the room's settings when the trainer sets them
  const roomRefs = {};                                   // trainer's reference summaries received from the room
  const pid = SR.personId();
  let pname = ""; try { pname = localStorage.getItem("stretchsense.name") || ""; } catch {}

  // ====================== shared state ======================
  const db = { recs: U.store.load(), repoRefs: [], refs: {}, version: 0 };
  const save = () => U.store.save(db.recs);
  const scoreCache = new Map();
  function rebuildRefs() {
    const ids = new Set();
    const all = [...db.repoRefs, ...db.recs.filter((r) => r.kind === "reference")].filter((r) => !ids.has(r.id) && ids.add(r.id));
    db.refs = { ...S.buildReferences(all), ...roomRefs }; db.version++; scoreCache.clear();
  }
  function cachedScore(rec, moveId) {
    const k = rec.id + "|" + moveId + "|" + db.version;
    if (!scoreCache.has(k)) scoreCache.set(k, S.score(rec, moveId, db.refs));
    return scoreCache.get(k);
  }
  const unitOf = (m) => (m.signal === "lift" ? " m/s" : "°"), decOf = (m) => (m.signal === "lift" ? 2 : 0);

  // ====================== tabs ======================
  const TABS = { solo: ["routine", "try", "trainer", "data"], player: ["routine", "try"], trainer: ["trainer", "routine", "data"] }[ROLE];
  for (const b of $("tabs").children) b.classList.toggle("hidden", !TABS.includes(b.dataset.tab));
  let tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : TABS[0];
  function showTab(t) {
    tab = t;
    for (const x of ["routine", "try", "trainer", "data"]) $("tab-" + x).classList.toggle("hidden", x !== t);
    for (const b of $("tabs").children) b.classList.toggle("on", b.dataset.tab === t);
    history.replaceState(null, "", location.pathname + location.search + "#" + t);
    if (t === "routine") { renderRoutine(); maybeWalkthrough(); }
    if (t === "try") renderPickers();
    if (t === "trainer") { renderTrainer(); renderTrainerRoom(); }
    if (t === "data") { renderRefTable(); renderList(); renderMatrix(); }
  }
  $("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) showTab(b.dataset.tab); });

  // ====================== room ======================
  let link = null;
  if (ROOM) {
    link = new SR.RoomLink({ room: ROOM, broker: Q.get("b"), subscribe: ["hello", "config", "refs"], onMessage: (kind, key, m) => {
      if (kind === "config") { routineCfg = SR.cleanConfig(m); renderRoutine(); if (!$("rWalk").classList.contains("hidden")) { wIdx = 0; renderWalk(); } if (ROLE === "trainer") renderTrainerRoom(); }
      if (kind === "refs" && S.MOVE[key]) { const r = SR.unpackRef(m); if (r) roomRefs[key] = r; else delete roomRefs[key]; rebuildRefs(); renderRoutine(); if (ROLE === "trainer") renderTrainerRoom(); }
    } });
    $("roomLine").classList.remove("hidden");
    const line = () => {
      const st = !link.connected() ? ["warn", `Room ${ROOM} · connecting…`] : link.laptopHere() ? ["ok", `Room ${ROOM} · connected to the laptop ✓`]
        : ["warn", `Room ${ROOM} · connected, but the laptop isn't listening (scores are still kept)`];
      $("roomLine").className = "roomline " + st[0]; $("roomLine").textContent = (ROLE === "trainer" ? "Trainer · " : "") + st[1];
    };
    line(); setInterval(line, 1000);
    if (ROLE === "player") { $("nameCard").classList.remove("hidden"); $("pName").value = pname; }
    $("pName").addEventListener("change", () => { pname = $("pName").value.trim().slice(0, 24); try { localStorage.setItem("stretchsense.name", pname); } catch {} publishStats(); });
  }
  const sendLive = (m) => link && link.publish(link.T.liveOf(pid), { ...m, name: pname || "anon", t: Date.now() });
  // A person's totals for the leaderboard: every routine move they've done on this phone
  function publishStats() {
    if (!link) return;
    const done = db.recs.filter((r) => r.routine && r.room === ROOM && S.MOVE[r.move]); // only this room's routines
    if (!done.length) return;
    let seconds = 0, points = 0, qsum = 0;
    for (const r of done) { const q = cachedScore(r, r.move).total; seconds += r.durationS || 0; points += ((r.durationS || 0) * q) / 100; qsum += q; }
    link.publish(link.T.stat(pid), { name: pname || "anon", routines: new Set(done.map((r) => r.routine)).size, moves: done.length,
      seconds: Math.round(seconds), quality: Math.round(qsum / done.length), points: Math.round(points), t: Date.now() }, true);
  }

  // ====================== sensors ======================
  if (!window.isSecureContext && !U.SIM) $("introWarn").textContent = "This page isn't on HTTPS: motion sensors will be blocked. Use the GitHub Pages address.";
  if (U.SIM) $("enable").textContent = "Start (SIM mode, synthetic motion)";
  $("enable").addEventListener("click", async () => {
    U.unlockSpeech(); // in the tap itself, before any await (iPhone)
    const r = await U.enableSensors();
    if (!r.ok) { $("introWarn").textContent = r.msg; return; }
    $("intro").classList.add("hidden"); $("main").classList.remove("hidden");
    setInterval(() => ($("sensorInfo").innerHTML = U.sensorStatus()), 1000);
    showTab(tab);
  });
  U.bindOverlay();

  // ====================== ROUTINE ======================
  let rResults = [], running = false;
  const cfgMoves = () => routineCfg.moves.map((id) => S.MOVE[id]);
  function renderRoutine() {
    const c = routineCfg, ms = cfgMoves();
    $("rPlan").textContent = `Every move for ${c.seconds} s, one after another${c.sets > 1 ? `, then the whole round again: ${ms.length} moves × ${c.sets} sets` : `: ${ms.length} moves`}, about ${SR.minutes(c)} min. A voice and beeps say what's next, so you don't need to watch the screen.`;
    $("rList").innerHTML = ms.map((m) => {
      const sc = (set) => { const r = rResults.find((x) => x.move === m.id && x.set === set); return r ? r.total : "–"; };
      return `<tr><td>${m.name}<div class="small">${m.grip}</div></td><td>${Array.from({ length: c.sets }, (_, i) => sc(i + 1)).join(" · ")}</td></tr>`;
    }).join("");
    const missing = ms.filter((m) => !db.refs[m.id]).map((m) => m.name);
    $("rRefInfo").textContent = missing.length ? `No trainer takes yet for: ${missing.join(", ")} (those are scored on range and rhythm only).` : "Scored against the trainer's takes.";
  }
  $("rStart").addEventListener("click", async () => {
    if (running) return;
    if (ROLE === "player" && !pname) {
      pname = ($("pName").value || "").trim().slice(0, 24);
      if (!pname) { $("nameCard").scrollIntoView({ behavior: "smooth" }); $("pName").focus(); alert("Type your name first: it goes on the leaderboard."); return; }
      try { localStorage.setItem("stretchsense.name", pname); } catch {}
    }
    running = true; rResults = []; renderRoutine(); $("rSummary").classList.add("hidden"); closeWalk();
    const c = { ...routineCfg }, ms = cfgMoves(), steps = [];
    for (let set = 1; set <= c.sets; set++) for (const m of ms) steps.push({ set, move: m.id });
    const routine = `routine-${Date.now().toString(36)}`;
    U.say(`Starting. ${ms.length} moves, ${c.seconds} seconds each${c.sets > 1 ? `, ${c.sets} sets` : ""}.`);
    let stopped = false;
    for (const [i, st] of steps.entries()) {
      const m = S.MOVE[st.move], last = rResults[rResults.length - 1];
      U.say(`${i === 0 ? "First" : "Next"}: ${m.name.replace(/\(.*\)/, "")}. ${m.grip}.`);
      sendLive({ state: "doing", set: st.set, sets: c.sets, step: (i % ms.length) + 1, of: ms.length, move: st.move, last: last ? last.total : null });
      const rec = await U.record({ move: st.move, variant: "good", kind: "attempt", durationS: c.seconds, countdownS: c.ready, figure: st.move,
        top: `Set ${st.set} of ${c.sets} · move ${(i % ms.length) + 1} of ${ms.length}${last ? ` · last: ${S.MOVE[last.move].name} ${last.total}` : ""}`,
        prompt: m.how, hint: `Hold: ${m.grip}`, extra: { routine, set: st.set, ...(ROOM ? { room: ROOM } : {}) } });
      if (!rec) { U.say("Routine stopped."); stopped = true; break; }
      db.recs.push(rec); save();
      const res = cachedScore(rec, st.move);
      rResults.push({ move: st.move, set: st.set, total: res.total, reps: res.A ? res.A.reps : 0 });
      renderRoutine(); publishStats();
    }
    running = false;
    if (!rResults.length) { sendLive({ state: "stopped" }); return; }
    const avg = Math.round(rResults.reduce((a, r) => a + r.total, 0) / rResults.length);
    sendLive({ state: stopped ? "stopped" : "done", score: avg, moves: rResults.length }); publishStats();
    U.say(`${stopped ? "Stopped" : "Done"}. Your routine score is ${avg}.`);
    $("rSummary").classList.remove("hidden");
    $("rTotal").textContent = avg; $("rTotalSub").textContent = `average of ${rResults.length} moves`;
    const cell = (id, set) => rResults.find((x) => x.move === id && x.set === set), sets = Array.from({ length: c.sets }, (_, i) => i + 1);
    $("rTable").innerHTML = `<tr><th>move</th>${sets.map((s) => `<th>set ${s}</th>`).join("")}</tr>` +
      ms.map((m) => `<tr><td>${m.name}</td>${sets.map((s) => { const c = cell(m.id, s); return `<td>${c ? `${c.total} <span class="small">(${c.reps} reps)</span>` : "–"}</td>`; }).join("")}</tr>`).join("");
    $("rCopy").onclick = async () => {
      const md = `| move | ${sets.map((s) => `set ${s}`).join(" | ")} |\n|---|${"---|".repeat(sets.length)}\n` +
        ms.map((m) => `| ${m.id} | ${sets.map((s) => { const c = cell(m.id, s); return c ? `${c.total} (${c.reps} reps)` : "–"; }).join(" | ")} |`).join("\n") + `\n\nRoutine score: ${avg}`;
      $("rMd").classList.remove("hidden"); $("rMd").value = md;
      try { await navigator.clipboard.writeText(md); $("rCopy").textContent = "Copied"; } catch {}
    };
    $("rSummary").scrollIntoView({ behavior: "smooth" });
  });

  // First-time walkthrough: every move in the routine with its animation and grip; tap through once, or skip
  let wIdx = 0, wStop = null;
  const seen = () => { try { return localStorage.getItem("stretchsense.seenMoves") === "1"; } catch { return false; } };
  function maybeWalkthrough() { if (!seen() && !running) openWalk(); }
  function openWalk() { wIdx = 0; $("rWalk").classList.remove("hidden"); renderWalk(); }
  function closeWalk() { if (wStop) wStop(); wStop = null; $("rWalk").classList.add("hidden"); try { localStorage.setItem("stretchsense.seenMoves", "1"); } catch {} }
  function renderWalk() {
    const ms = cfgMoves(), m = ms[Math.min(wIdx, ms.length - 1)];
    if (wStop) wStop();
    $("wStep").textContent = `First time? The moves, ${wIdx + 1} of ${ms.length}`;
    $("wName").textContent = m.name; $("wHow").innerHTML = `<b>Hold:</b> ${m.grip}<br><b>Do:</b> ${m.how}`;
    wStop = StickFigure.guide($("wFig"), m.id);
    $("wBack").disabled = wIdx === 0;
    $("wNext").textContent = wIdx >= ms.length - 1 ? "Got it" : "Next";
  }
  $("wNext").addEventListener("click", () => { if (wIdx >= cfgMoves().length - 1) return closeWalk(); wIdx++; renderWalk(); });
  $("wBack").addEventListener("click", () => { if (wIdx > 0) { wIdx--; renderWalk(); } });
  $("wSkip").addEventListener("click", closeWalk);
  $("rHow").addEventListener("click", () => { openWalk(); $("rWalk").scrollIntoView({ behavior: "smooth" }); });

  // ====================== TRY A MOVE ======================
  let move = S.MOVES[0].id, variant = "good";
  try { move = localStorage.getItem("stretchsense.move") || move; } catch {}
  const opts = S.MOVES.map((m) => `<option value="${m.id}">${m.name}</option>`).join("");
  $("move").innerHTML = opts; $("scoreAs").innerHTML = opts;
  $("move").value = S.MOVE[move] ? move : S.MOVES[0].id; move = $("move").value;
  $("variant").innerHTML = S.VARIANTS.map((v) => `<button data-v="${v.id}">${v.name}</button>`).join("");
  $("durTxt").textContent = CFG.DURATION_S;
  let tryStop = null;
  function renderPickers() {
    const m = S.MOVE[move];
    if (tryStop) tryStop();
    if (tab === "try") tryStop = StickFigure.guide($("tryFig"), move);
    $("moveInfo").innerHTML = `<b>Hold:</b> ${m.grip}<br><b>Do:</b> ${S.VARIANTS.find((v) => v.id === variant).prompt(m)}<br>Judged on: ${
      { tilt: "tilt of the phone (gravity direction)", twist: "twisting (integrated rotation rate)", lift: "up/down speed (standing up)" }[m.signal]}`;
    for (const b of $("variant").children) b.classList.toggle("on", b.dataset.v === variant);
  }
  $("move").addEventListener("change", () => { move = $("move").value; try { localStorage.setItem("stretchsense.move", move); } catch {} renderPickers(); });
  $("variant").addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) { variant = v; renderPickers(); } });
  renderPickers();
  $("record").addEventListener("click", async () => {
    const m = S.MOVE[move], v = S.VARIANTS.find((x) => x.id === variant);
    const done = await U.record({ move, variant, kind: S.kindOf(variant, false), top: `${m.name} · ${v.name}`, prompt: v.prompt(m), figure: variant === "still" || variant === "shake" ? null : move,
      hint: variant === "still" || variant === "shake" ? "" : `Hold: ${m.grip}` });
    if (!done) return;
    db.recs.push(done); save();
    show(done, done.move);
  });

  let shown = null;
  function show(r, moveId) {
    shown = r;
    const res = cachedScore(r, moveId), m = S.MOVE[moveId];
    $("result").classList.remove("hidden");
    $("scoreAs").value = moveId;
    $("resTitle").innerHTML = `${S.MOVE[r.move] ? S.MOVE[r.move].name : r.move} · ${r.variant} <span class="badge ${r.kind}">${r.kind}</span>${r.repo ? '<span class="badge">site</span>' : ""}`;
    $("resScore").textContent = res.total;
    $("resScore").style.color = !res.moved ? "var(--stop)" : res.total >= 70 ? "var(--ok)" : res.total >= 40 ? "var(--warn)" : "var(--blow)";
    $("resSub").textContent = (res.moved ? "out of 100" : "didn't move") + (moveId !== r.move ? ` · scored as ${m.name}` : "") +
      (res.energy ? ` · rotation ${f(res.energy.rotSpeed)} °/s, linear ${f(res.energy.linRms, 2)} m/s²` : "");
    const W = CFG.WEIGHTS, p = res.parts, row = (key, label, detail) => {
      const sc = (p[key] || {}).score;
      return `<tr><td style="width:34%"><b>${label}</b><div class="small">weight ${Math.round(W[key] * 100)}%</div></td><td>
        <b>${sc == null ? "n/a" : (sc * 100).toFixed(0)}</b> <span class="small">${detail}</span>
        <div class="bar"><i style="width:${((sc || 0) * 100).toFixed(0)}%"></i></div></td></tr>`;
    };
    if (!res.moved) $("parts").innerHTML = `<tr><td colspan="2" class="small">Activity check failed: mean rotation under ${CFG.ACTIVITY_MIN_ROT_DPS} °/s and linear acceleration under ${CFG.ACTIVITY_MIN_LIN} m/s². Score 0.</td></tr>`;
    else $("parts").innerHTML =
      row("pattern", "Pattern", p.pattern.dist != null ? `DTW ${f(p.pattern.dist, 2)} · ${p.pattern.cycles} cycles vs ${p.pattern.refCycles} ref cycles` : p.pattern.why || "") +
      row("range", "Range", `${f(p.range.amp, decOf(m))}${unitOf(m)} vs ${p.range.fromRef ? "ref" : "expected"} ${f(p.range.ref, decOf(m))}${unitOf(m)}`) +
      row("rhythm", "Rhythm", p.rhythm.why && p.rhythm.score == null ? p.rhythm.why
        : `${p.rhythm.reps} reps · ${f(p.rhythm.period, 1)} s apart · steady ${f(p.rhythm.steady == null ? null : p.rhythm.steady * 100)} · tempo ${f(p.rhythm.tempo == null ? null : p.rhythm.tempo * 100)} (ref ${f(p.rhythm.refPeriod, 1)} s)${p.rhythm.why ? " · " + p.rhythm.why : ""}`) +
      row("smoothness", "Smoothness", `jerk ${f(p.smoothness.jerk, 1)} m/s³${p.smoothness.ref ? ` vs ref ${f(p.smoothness.ref, 1)}` : ""}${p.smoothness.why ? " · " + p.smoothness.why : ""}`);
    const ll = res.looksLike || [], nm = (id) => (id === "still" ? "still" : S.MOVE[id].name);
    $("looks").innerHTML = ll.length ? `Looks most like: <b>${nm(ll[0].move)}</b>` + (ll.length > 1 ? " · then " + ll.slice(1, 3).map((x) => `${nm(x.move)} (${f(x.dist, 2)})`).join(", ") : "")
      : "Looks most like: needs trainer takes";
    const gs = res.P && res.P.gsign;
    $("notes").textContent = [...res.notes.filter((n) => n !== "didn't move"), gs && gs.sign === -1 ? "gravity readings were flipped to the standard sign (iPhone-style)" : ""].filter(Boolean).join(" · ");
    $("toggleRef").textContent = r.kind === "reference" ? "Stop using as reference" : "Use as reference";
    $("toggleRef").disabled = r.repo || r.variant !== "good";
    $("delRec").disabled = !!r.repo;
    const P = res.P, A = res.A;
    if (!P.ok) return;
    $("mainInfo").textContent = A ? `${A.reps} reps · amplitude ${f(A.range, decOf(m))}${unitOf(m)} · average period ${f(A.period, 1)} s` : "";
    if (A) U.plot($("pMain"), P.t, [{ y: A.s, c: "#ffc23d" }], A.peaks);
    U.plot($("pGrav"), P.t, [0, 1, 2].map((i) => ({ y: P.grav.map((v) => v[i]), c: COLORS[i] })));
    U.plot($("pGyro"), P.t, [0, 1, 2].map((i) => ({ y: P.gyro.map((v) => v[i]), c: COLORS[i] })));
  }
  $("scoreAs").addEventListener("change", () => shown && show(shown, $("scoreAs").value));
  $("toggleRef").addEventListener("click", () => {
    if (!shown || shown.repo) return;
    shown.kind = shown.kind === "reference" ? "attempt" : "reference";
    save(); rebuildRefs(); show(shown, $("scoreAs").value);
  });
  $("delRec").addEventListener("click", () => {
    if (!shown || shown.repo || !confirm("Delete this recording?")) return;
    const wasRef = shown.kind === "reference";
    db.recs = db.recs.filter((r) => r.id !== shown.id); save();
    if (wasRef) rebuildRefs();
    $("result").classList.add("hidden"); shown = null;
  });

  // ====================== TRAINER ======================
  let pending = null;
  try { $("tWho").value = localStorage.getItem("stretchsense.who") || ""; } catch {}
  $("tWho").addEventListener("change", () => { try { localStorage.setItem("stretchsense.who", $("tWho").value.trim()); } catch {} });
  const myRefs = (id) => db.recs.filter((r) => r.kind === "reference" && r.move === id);
  function renderTrainer() {
    $("tMoves").innerHTML = S.MOVES.map((m) => {
      const n = myRefs(m.id).length, reps = Math.max(2, Math.round(CFG.DURATION_S / m.expect.period));
      return `<div class="card">
        <div class="mv"><div><b>${m.name}</b></div><div class="dots">${"<b>●</b>".repeat(Math.min(n, TRAINER_TAKES))}${"○".repeat(Math.max(0, TRAINER_TAKES - n))}${n > TRAINER_TAKES ? ` +${n - TRAINER_TAKES}` : ""}</div></div>
        <div class="small" style="margin:4px 0 8px"><b>Hold:</b> ${m.grip}<br><b>Do:</b> ${m.how} · about ${reps} reps in ${CFG.DURATION_S} s</div>
        <div class="row" style="margin:0"><button data-rec="${m.id}" class="${n < TRAINER_TAKES ? "primary" : ""}">Record take ${n + 1}</button>
        ${n ? `<button data-clear="${m.id}">Clear ${n}</button>` : ""}</div></div>`;
    }).join("");
    $("tInfo").textContent = `${db.recs.filter((r) => r.kind === "reference").length} takes kept on this phone · ${S.MOVES.filter((m) => myRefs(m.id).length >= TRAINER_TAKES).length} of ${S.MOVES.length} moves done`;
  }
  $("tMoves").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.rec) takeOne(b.dataset.rec);
    if (b.dataset.clear && confirm(`Delete your ${myRefs(b.dataset.clear).length} takes for ${S.MOVE[b.dataset.clear].name}?`)) {
      db.recs = db.recs.filter((r) => !(r.kind === "reference" && r.move === b.dataset.clear)); save(); sendRef(b.dataset.clear); rebuildRefs(); renderTrainer();
    }
  });
  // In a room, the trainer's takes for a move go to the room as soon as they change
  function sendRef(id) {
    if (!link || ROLE !== "trainer") return;
    const mine = S.buildReferences(myRefs(id))[id];
    link.publish(link.T.ref(id), mine ? SR.packRef(id, mine, $("tWho").value.trim() || null) : null, true);
  }
  function renderTrainerRoom() {
    if (!link) return;
    $("tRoomCard").classList.remove("hidden");
    SR.configEditor($("tCfg"), routineCfg, (c) => { routineCfg = c; link.publish(link.T.config, c, true); renderRoutine(); });
    const inRoom = S.MOVES.filter((m) => roomRefs[m.id]).map((m) => `${m.name} (${roomRefs[m.id].n})`);
    $("tRoomInfo").textContent = inRoom.length ? `Takes in room ${ROOM}: ${inRoom.join(", ")}` : `No takes in room ${ROOM} yet: keep a take and it's sent.`;
  }
  $("tSendAll").addEventListener("click", () => {
    for (const m of S.MOVES) if (myRefs(m.id).length) sendRef(m.id);
    $("tSendAll").textContent = "Sent"; setTimeout(() => ($("tSendAll").textContent = "Send all my takes to the room again"), 1500);
  });
  async function takeOne(id) {
    const m = S.MOVE[id], who = $("tWho").value.trim();
    const rec = await U.record({ move: id, variant: "good", kind: "reference", top: `Trainer · ${m.name} · take ${myRefs(id).length + 1}`,
      prompt: m.how, hint: `Hold: ${m.grip}`, figure: id, extra: { by: "trainer", ...(who ? { who } : {}) } });
    if (!rec) return;
    pending = rec;
    const q = S.checkReference(rec, id, myRefs(id));
    $("tTake").classList.remove("hidden");
    $("tTitle").textContent = `${m.name} · take ${myRefs(id).length + 1}`;
    const V = { good: ["Looks consistent: keep it", "var(--ok)"], check: ["A bit different from your other takes", "var(--warn)"], redo: ["Redo this one", "var(--stop)"] }[q.verdict];
    $("tVerdict").textContent = V[0]; $("tVerdict").style.color = V[1];
    $("tChecks").innerHTML = q.checks.map((c) => `<tr><td>${c.ok ? '<span class="good">✓</span>' : '<span class="bad">!</span>'}</td><td><b>${c.name}</b> <span class="small">${c.text}</span></td></tr>`).join("");
    $("tKeep").textContent = q.verdict === "good" ? "Keep" : "Keep anyway";
    $("tKeep").className = q.verdict === "redo" ? "" : "primary";
    $("tRedo").className = q.verdict === "redo" ? "primary" : "";
    if (q.A) U.plot($("tPlot"), q.P.t, [{ y: q.A.s, c: "#ffc23d" }], q.A.peaks);
    $("tTake").scrollIntoView({ behavior: "smooth" });
  }
  $("tKeep").addEventListener("click", () => { if (!pending) return; db.recs.push(pending); save(); sendRef(pending.move); rebuildRefs(); pending = null; $("tTake").classList.add("hidden"); renderTrainer(); });
  $("tRedo").addEventListener("click", () => { if (!pending) return; const id = pending.move; pending = null; $("tTake").classList.add("hidden"); takeOne(id); });
  $("tDiscard").addEventListener("click", () => { pending = null; $("tTake").classList.add("hidden"); });
  $("tExport").addEventListener("click", () => {
    const list = db.recs.filter((r) => r.kind === "reference");
    if (!list.length) { alert("No takes kept yet."); return; }
    const who = $("tWho").value.trim().replace(/[^\w-]+/g, "-").slice(0, 30);
    U.download(`references-${who ? who + "-" : ""}${U.stamp()}.json`, U.pack(list, { who: who || null }));
  });
  $("tUpload").addEventListener("click", () => {
    const u = U.uploadUrl();
    if (u) window.open(u, "_blank"); else alert("Upload works from the GitHub Pages site. Here, put the exported file in the references/ folder of the repo.");
  });

  // ====================== DATA ======================
  function renderRefTable() {
    $("refTable").innerHTML = S.MOVES.map((m) => {
      const r = db.refs[m.id];
      return `<tr><td>${m.name}</td><td>${r ? `${r.n} takes · range ${f(r.range, decOf(m))}${unitOf(m)} · ${f(r.period, 1)} s per rep` : '<span class="bad">none yet</span>'}</td></tr>`;
    }).join("");
  }
  function renderList() {
    $("nRecs").textContent = db.recs.length;
    const items = db.recs.slice().reverse();
    $("recs").innerHTML = items.length ? items.map((r) => {
      const res = S.MOVE[r.move] ? cachedScore(r, r.move) : { moved: false, total: 0 };
      return `<button data-id="${r.id}">${new Date(r.t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} · <b>${r.move}</b> · ${r.variant}${r.routine ? ` · set ${r.set}` : ""}
        <span class="badge ${r.kind}">${r.kind}</span> <span style="float:right"><b>${res.moved ? res.total : "0"}</b></span></button>`;
    }).join("") : '<div class="small">Nothing recorded yet.</div>';
  }
  $("recs").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const r = db.recs.find((x) => x.id === b.dataset.id);
    if (r && S.MOVE[r.move]) { showTab("try"); show(r, r.move); $("result").scrollIntoView({ behavior: "smooth" }); }
  });
  let matrixMd = "";
  function renderMatrix() {
    const V = S.VARIANTS.map((v) => v.id), cell = {};
    for (const r of db.recs) {
      if (r.kind === "reference" || !S.MOVE[r.move]) continue; // a reference scored against itself would flatter the move
      const k = r.move + "|" + r.variant; (cell[k] = cell[k] || []).push(cachedScore(r, r.move).total);
    }
    const txt = (k) => { const xs = cell[k]; return xs ? `${Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)} (${xs.length})` : "–"; };
    const rows = S.MOVES.filter((m) => V.some((v) => cell[m.id + "|" + v]));
    $("matrix").innerHTML = `<tr><th>move</th>${V.map((v) => `<th>${v}</th>`).join("")}</tr>` +
      (rows.length ? rows.map((m) => `<tr><td>${m.id}</td>${V.map((v) => `<td>${txt(m.id + "|" + v)}</td>`).join("")}</tr>`).join("")
        : `<tr><td colspan="6" class="small">Record attempts and fakes (Try a move) to fill this in.</td></tr>`);
    matrixMd = `| move | refs | ${V.join(" | ")} |\n|---|---|${V.map(() => "---").join("|")}|\n` +
      rows.map((m) => `| ${m.id} | ${db.refs[m.id] ? db.refs[m.id].n : 0} | ${V.map((v) => txt(m.id + "|" + v)).join(" | ")} |`).join("\n");
  }
  $("buildMatrix").addEventListener("click", () => { scoreCache.clear(); renderMatrix(); renderList(); });
  $("copyMatrix").addEventListener("click", async () => {
    $("mdOut").classList.remove("hidden"); $("mdOut").value = matrixMd;
    try { await navigator.clipboard.writeText(matrixMd); $("copyMatrix").textContent = "Copied"; setTimeout(() => ($("copyMatrix").textContent = "Copy as Markdown"), 1500); } catch {}
  });
  $("export").addEventListener("click", () => U.download(`stretch-sense-${U.stamp()}.json`, U.pack(db.recs)));
  $("exportRefs").addEventListener("click", () => U.download(`references-${U.stamp()}.json`, U.pack(db.recs.filter((r) => r.kind === "reference"))));
  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text()), list = Array.isArray(d) ? d : d.recordings || [];
      const have = new Set(db.recs.map((r) => r.id)); let added = 0;
      for (const r of list) if (r && r.id && r.samples && !have.has(r.id)) { db.recs.push(r); added++; }
      save(); rebuildRefs(); showTab("data");
      alert(`Imported ${added} new recordings (${list.length - added} already here).`);
    } catch (err) { alert("Couldn't read that file: " + err.message); }
    e.target.value = "";
  });
  $("clearAll").addEventListener("click", () => {
    if (!db.recs.length || !confirm(`Delete all ${db.recs.length} recordings on this phone? Export first if you want to keep them.`)) return;
    db.recs = []; save(); rebuildRefs(); showTab("data"); $("result").classList.add("hidden");
  });
  $("ua").textContent = navigator.userAgent;

  // ====================== start ======================
  rebuildRefs();
  U.loadRepoRefs().then((r) => { db.repoRefs = r.refs; $("refSrc").textContent = r.text; rebuildRefs(); if (!$("main").classList.contains("hidden")) showTab(tab); });
  window.__app = { db, show, showTab, get cfg() { return routineCfg; }, roomRefs }; // for tests
})();

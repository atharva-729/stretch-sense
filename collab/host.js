// Stretch together, laptop side: the shared screen. The pattern follows breathe-together's host:
// a room code + QR, each phone appears as a card showing exactly which step that person is on, the status line says
// who we're still waiting for, and Begin starts everyone at once. Phones score themselves and send a few numbers
// about 4 times a second; this screen only shows them. Transport: the public MQTT relay (relay.js), no server.
(() => {
  "use strict";
  const U = StretchUI, R = Relay, $ = (id) => document.getElementById(id);
  const Q = new URLSearchParams(location.search);
  const LAPTOP = !Q.get("r") && (Q.has("laptop") || (!Q.has("phone") && !U.isPhone()));
  window.__collabMode = LAPTOP ? "host" : "player";
  if (!LAPTOP) return;
  document.body.classList.add("wide"); $("laptopView").classList.remove("hidden");

  const STALE_MS = 8000, GONE_MS = 90000;
  const STEP = { joined: "joined · hasn't tapped ready yet", intro: "listening to the instructions", still: "holding still (setting the start position)",
    ready: "ready ✓ waiting for Begin", go: "doing the reps", done: "finished ✓" };

  // room: kept on this laptop so a reload keeps the same QR; "New round" keeps the room
  let room = R.cleanRoom(Q.get("room")) || (() => { try { return localStorage.getItem("ss.collab.room"); } catch { return null; } })() || R.newRoom();
  try { localStorage.setItem("ss.collab.room", room); } catch {}
  $("room").textContent = room;
  const T = R.topics(room);
  StickFigure.guide($("lapGuide"), "seated_reach");

  const players = new Map();   // id -> { id, name, st, reps, of, a, cue, k, sc, full, at, el, draw }
  const round = { state: "idle", id: 0 };
  let client = null, brokerIx = 0;

  function showQr() {
    const url = `${new URL(".", location.href).href}?r=${room}&b=${brokerIx}`;
    $("url").textContent = url;
    try { const q = qrcode(0, "M"); q.addData(url); q.make(); $("qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch {}
  }
  showQr();

  async function connect() {
    $("relay").textContent = "connecting…";
    try {
      const { client: c, index } = await R.connectAny(brokerIx, {}, (b) => ($("relay").textContent = `connecting to ${b.name}…`));
      client = c; brokerIx = index; showQr();
      $("relay").innerHTML = `<span class="good">● live</span> · ${R.BROKERS[index].name}`;
      c.subscribe(T.phones);
      c.onmessage = onMessage;
      c.onclose = () => { client = null; $("relay").innerHTML = '<span class="bad">● reconnecting…</span>'; setTimeout(connect, 1500); };
      hello();
    } catch { $("relay").innerHTML = '<span class="bad">● can\'t reach the relay, retrying…</span>'; setTimeout(connect, 3000); }
  }
  function hello() { if (client) client.publish(T.stage, { t: "hello", ph: round.state, rid: round.id, n: players.size }); }
  setInterval(hello, 1000);

  function onMessage(topic, s) {
    const id = topic.slice(topic.lastIndexOf("/") + 1);
    let m; try { m = JSON.parse(s); } catch { return; }
    if (m.t === "ping") { if (client) client.publish(T.to(id), { t: "pong", ts: m.ts }); }
    let p = players.get(id);
    if (m.t === "bye") { if (p) p.at = 0; return; }
    if (!p) { p = { id, st: "joined", reps: 0, of: 10, a: 0, cue: "", k: "info", sc: null, full: 0 }; players.set(id, p); addCard(p); }
    p.at = performance.now();
    if (m.n != null && m.n !== "") p.name = m.n;
    if (m.t === "s") Object.assign(p, { st: m.st || p.st, reps: m.reps ?? p.reps, of: m.of || p.of, a: m.a ?? p.a, cue: m.cue ?? p.cue, k: m.k || p.k,
      sc: m.sc ?? p.sc, full: m.full ?? p.full, idle: !!m.idle, rid: m.rid ?? p.rid });
  }

  // ---------------- cards ----------------
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function addCard(p) {
    const el = document.createElement("div"); el.className = "person";
    el.innerHTML = `<div class="nm"><span class="who"></span><span class="reps"></span></div><div class="step"></div><canvas></canvas><div class="tip"></div><div class="pbar2"><i></i></div>`;
    $("people").appendChild(el); p.el = el;
    p.draw = StickFigure.liveSeated(el.querySelector("canvas"));
    p.shown = 0;
  }
  // instructions: open while nobody has joined; the button overrides that
  let helpManual = null;
  $("helpBtn").addEventListener("click", () => { helpManual = $("help").classList.contains("hidden"); });
  let compactNow = false;
  function renderCards() {
    const now = performance.now();
    const showHelp = helpManual !== null ? helpManual : players.size === 0;
    $("help").classList.toggle("hidden", !showHelp);
    $("helpBtn").textContent = showHelp ? "Hide instructions" : "Instructions";
    // more than 4 people: compact cards; the live figures are set up again for their new size
    const compact = players.size > 4;
    if (compact !== compactNow) {
      compactNow = compact; $("people").classList.toggle("compact", compact);
      for (const p of players.values()) p.draw = StickFigure.liveSeated(p.el.querySelector("canvas"));
    }
    for (const p of players.values()) {
      if (p.at && now - p.at > GONE_MS && round.state !== "go") { p.el.remove(); players.delete(p.id); continue; }
      const stale = !p.at || now - p.at > STALE_MS;
      p.el.className = "person" + (p.st === "go" ? " going" : p.st === "done" ? " done" : "") + (stale ? " stale" : "");
      p.el.querySelector(".who").textContent = p.name || "(no name yet)";
      p.el.querySelector(".reps").innerHTML = `${p.reps}<small> / ${p.of}</small>`;
      p.el.querySelector(".step").textContent = stale ? "not seen for a while" : STEP[p.st] || p.st;
      const tip = p.el.querySelector(".tip");
      if (p.st === "done") { tip.textContent = p.sc != null ? `Score ${p.sc} · ${p.full} of ${p.reps} all the way up` : "Finished"; tip.className = "tip good"; }
      else if (p.idle && p.st === "go") { tip.textContent = "Phone isn't moving"; tip.className = "tip bad"; }
      else { tip.textContent = p.cue || ""; tip.className = "tip " + (p.k || ""); }
      p.el.querySelector(".pbar2 i").style.width = Math.min(100, (p.reps / (p.of || 10)) * 100) + "%";
      p.shown += 0.35 * ((p.a || 0) - p.shown);              // smooth the arm between messages
      p.draw(p.shown, p.st === "go" || p.st === "ready" ? 150 : null);
    }
    renderStatus();
    requestAnimationFrame(renderCards);
  }

  // ---------------- status line, Begin, results ----------------
  function renderStatus() {
    const here = [...players.values()].filter((p) => p.at && performance.now() - p.at < STALE_MS);
    const by = (st) => here.filter((p) => p.st === st);
    const name = (p) => p.name || "someone";
    const s = $("status");
    let txt, go = false;
    if (!here.length) txt = "Waiting for people to join… scan the QR code";
    else if (round.state === "idle") {
      const ready = by("ready").length, notReady = here.filter((p) => p.st !== "ready" && p.st !== "done");
      if (!notReady.length && ready) { txt = `Everyone is ready (${ready} of ${here.length}) ✓ · press Begin`; go = true; }
      else txt = `${ready} of ${here.length} ready · waiting for ${notReady.slice(0, 4).map(name).join(", ")}${notReady.length > 4 ? "…" : ""}`;
    } else if (round.state === "go") {
      // only phones doing THIS round count (someone still "finished" from the last round doesn't end it)
      const mine = here.filter((p) => p.rid === round.id && (p.st === "go" || p.st === "done"));
      const done = mine.filter((p) => p.st === "done").length, active = mine.length;
      txt = active ? `Round in progress · ${done} of ${active} finished` : "Begin sent · starting on the phones…";
      if (active && done === active) { finishRound(); }
    } else txt = "Round finished ✓ · press New round to go again";
    s.textContent = txt; s.className = "status" + (go || round.state === "done" ? " go" : "");
    const total = here.reduce((a, p) => a + (round.state !== "idle" && p.rid === round.id ? p.reps || 0 : 0), 0);
    $("group").innerHTML = round.state === "idle" ? `${here.length} ${here.length === 1 ? "person" : "people"} in the room` : `Together: <b>${total}</b> reaches so far`;
    $("begin").disabled = round.state === "go" || !here.length;
  }
  $("begin").addEventListener("click", () => { round.state = "go"; round.id = Date.now(); $("results").classList.add("hidden"); hello(); });
  $("reset").addEventListener("click", () => { round.state = "idle"; round.id = 0; $("results").classList.add("hidden"); for (const p of players.values()) if (p.st === "done") p.reps = 0; hello(); });
  function finishRound() {
    if (round.state !== "go") return;
    round.state = "done"; hello();
    const rows = [...players.values()].filter((p) => p.st === "done" && p.rid === round.id).sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1) || b.reps - a.reps);
    const total = rows.reduce((a, p) => a + p.reps, 0);
    $("resTable").innerHTML = `<tr><th>#</th><th>name</th><th class="n">score</th><th class="n">reps</th><th class="n">all the way up</th></tr>` +
      rows.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name || "(no name)")}</td><td class="n">${p.sc ?? "–"}</td><td class="n">${p.reps}</td><td class="n">${p.full}/${p.reps}</td></tr>`).join("") +
      `<tr><td></td><td><b>Together</b></td><td></td><td class="n"><b>${total}</b></td><td></td></tr>`;
    $("results").classList.remove("hidden");
  }

  connect();
  requestAnimationFrame(renderCards);
  window.__host = { room, players, round }; // for tests
})();

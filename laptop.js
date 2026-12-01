// Stretch Sense on a laptop (no motion sensors): the room screen.
//   Room tab:    the QR people scan to join the routine, and the stick-figure animations of every move.
//   Trainer tab: a separate QR for the trainer's phone (set the references), the routine settings, who is doing
//                what right now, and the leaderboard.
// The laptop is only a screen: phones score themselves and send their totals to the room (see room.js).
(() => {
  "use strict";
  if (window.__mode !== "laptop") return;
  const $ = (id) => document.getElementById(id), S = StretchCore, SR = StretchRoom, R = Relay;

  // ---- room code: kept on this laptop so the leaderboard survives a reload; "New room" starts fresh ----
  const Q = new URLSearchParams(location.search);
  let room = R.cleanRoom(Q.get("room")) || (() => { try { return localStorage.getItem("stretchsense.room"); } catch { return null; } })() || R.newRoom();
  try { localStorage.setItem("stretchsense.room", room); } catch {}
  const broker = 0; // HiveMQ first (measured reliable from India in desk-band); phones are told which one in the QR
  $("lRoom").textContent = room;

  const base = new URL(".", location.href).href;
  const playerUrl = `${base}?r=${room}&b=${broker}#routine`, trainerUrl = `${base}?r=${room}&b=${broker}&role=trainer#trainer`;
  const qr = (el, url) => { try { const q = qrcode(0, "M"); q.addData(url); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { el.textContent = "(QR didn't load)"; } };
  qr($("lQr"), playerUrl); $("lUrl").textContent = playerUrl;
  qr($("lTQr"), trainerUrl); $("lTUrl").textContent = trainerUrl;

  // ---- tabs ----
  $("ltabs").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    for (const x of $("ltabs").children) x.classList.toggle("on", x === b);
    $("l-room").classList.toggle("hidden", b.dataset.l !== "room"); $("l-trainer").classList.toggle("hidden", b.dataset.l !== "trainer");
    if (b.dataset.l === "room") playFigs();
  });

  // ---- state from the room ----
  let cfg = SR.DEFAULT_CONFIG();
  const stats = {}, live = {}, refs = {};
  try { Object.assign(stats, JSON.parse(localStorage.getItem("stretchsense.board." + room) || "{}")); } catch {}
  const link = new SR.RoomLink({ room, broker, subscribe: ["config", "refs", "stats", "live"], onMessage: (kind, key, m) => {
    if (kind === "config") { cfg = SR.cleanConfig(m); renderCfg(); renderPlan(); playFigs(); }
    if (kind === "refs") { if (m) refs[key] = m; else delete refs[key]; renderRefs(); }
    if (kind === "stats") { if (m && m.name) stats[key] = m; else delete stats[key]; try { localStorage.setItem("stretchsense.board." + room, JSON.stringify(stats)); } catch {} renderBoard(); }
    if (kind === "live" && m) { live[key] = { ...m, at: Date.now() }; renderLive(); }
  } });
  setInterval(() => { if (link.connected()) link.publish(link.T.hello, { t: Date.now() }); }, 2000);
  setInterval(() => {
    const ppl = Object.keys(stats).length;
    $("lStatus").innerHTML = link.connected() ? `<span class="good">● live</span> · ${ppl} ${ppl === 1 ? "person" : "people"} on the board` : '<span class="bad">● connecting to the relay…</span>';
    renderLive();
  }, 1000);

  // ---- room tab: plan + figures ----
  const renderPlan = () => { $("lPlan").textContent = `${cfg.moves.length} moves × ${cfg.seconds} s${cfg.sets > 1 ? ` × ${cfg.sets} sets` : ""}, about ${SR.minutes(cfg)} min.`; };
  let stops = [];
  function playFigs() {
    stops.forEach((f) => f()); stops = [];
    $("lFigs").innerHTML = cfg.moves.map((id, i) => { const m = S.MOVE[id]; return `<div class="card"><div class="lfig" id="lf-${id}"></div><b>${i + 1}. ${m.name}</b><div class="small">${m.grip} · ${m.how}</div></div>`; }).join("");
    if ($("l-room").classList.contains("hidden")) return;
    for (const id of cfg.moves) stops.push(StickFigure.guide($("lf-" + id), id));
  }

  // ---- trainer tab ----
  function renderCfg() { SR.configEditor($("lCfg"), cfg, (c) => { cfg = c; link.publish(link.T.config, c, true); renderPlan(); playFigs(); }); }
  function renderRefs() {
    const have = S.MOVES.filter((m) => refs[m.id]);
    $("lRefs").innerHTML = have.length ? have.map((m) => `${m.name}: <b>${refs[m.id].n}</b> takes`).join(" · ") + (refs[have[0].id].by ? ` · by ${esc(refs[have[0].id].by)}` : "")
      : "none yet: phones use the takes shipped with the site";
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function renderBoard() {
    const rows = Object.values(stats).sort((a, b) => b.points - a.points);
    $("lBoard").innerHTML = `<tr><th>#</th><th>name</th><th class="n">points</th><th class="n">minutes moved</th><th class="n">how well (avg)</th><th class="n">routines</th></tr>` +
      (rows.length ? rows.map((r, i) => `<tr class="${i < 3 ? "top" : ""}"><td>${i + 1}</td><td>${esc(r.name)}</td><td class="n">${r.points}</td><td class="n">${(r.seconds / 60).toFixed(1)}</td><td class="n">${r.quality}</td><td class="n">${r.routines}</td></tr>`).join("")
        : `<tr><td colspan="6" class="small">Nobody yet. Scores appear here as people finish moves.</td></tr>`);
  }
  function renderLive() {
    const now = Date.now(), rows = Object.values(live).filter((x) => now - x.at < 10 * 60 * 1000).sort((a, b) => b.at - a.at);
    const what = (x) => {
      const idle = now - x.at > (cfg.seconds + cfg.ready + 15) * 1000;
      if (x.state === "doing") return idle ? "went quiet" : `set ${x.set} of ${x.sets} · ${S.MOVE[x.move] ? S.MOVE[x.move].name : x.move} (${x.step}/${x.of})${x.last != null ? ` · last move ${x.last}` : ""}`;
      if (x.state === "done") return `finished · score ${x.score}`;
      if (x.state === "stopped") return x.score != null ? `stopped after ${x.moves} moves · score ${x.score}` : "stopped";
      return x.state || "";
    };
    $("lLive").innerHTML = `<tr><th>name</th><th>doing</th><th class="n">seen</th></tr>` +
      (rows.length ? rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${what(x)}</td><td class="n">${Math.round((now - x.at) / 1000)} s ago</td></tr>`).join("")
        : `<tr><td colspan="3" class="small">Nobody is doing the routine right now.</td></tr>`);
  }
  $("lNewRoom").addEventListener("click", () => {
    if (!confirm("Start a new room? The leaderboard starts empty and people need to scan the new code.")) return;
    try { localStorage.setItem("stretchsense.room", R.newRoom()); } catch {}
    location.href = location.pathname + (location.search.replace(/([?&])room=[^&]*&?/, "$1").replace(/[?&]$/, ""));
  });

  renderPlan(); playFigs(); renderCfg(); renderRefs(); renderBoard(); renderLive();
  window.__laptop = { room, playerUrl, trainerUrl, stats, live, refs, get cfg() { return cfg; } }; // for tests
})();

// Room link shared by the laptop and the phones, over the public MQTT relay (relay.js). No server of our own.
// Topics under <prefix><ROOM>/ :
//   hello          laptop -> all     heartbeat every 2 s, so phones can show "laptop is listening"
//   config         -> all (retained) routine settings set by the trainer: { seconds, sets, ready, moves }
//   refs/<move>    -> all (retained) the trainer's reference summary for one move (what the scorer needs, not raw data)
//   stats/<id>     phone -> laptop (retained) a person's totals for the leaderboard
//   live/<id>      phone -> laptop   what a person is doing right now in the routine
// Retained messages are kept by the broker, so a laptop opened later still gets everyone's totals and the trainer's takes.
(function (root) {
  "use strict";
  const R = root.Relay;
  const topics = (room) => {
    const b = R.PREFIX + room + "/";
    return { hello: b + "hello", config: b + "config", refs: b + "refs/+", ref: (m) => b + "refs/" + m,
      stats: b + "stats/+", stat: (id) => b + "stats/" + id, live: b + "live/+", liveOf: (id) => b + "live/" + id };
  };
  const lastPart = (topic) => topic.slice(topic.lastIndexOf("/") + 1);

  // opts: { room, broker (index), subscribe: [topic keys], onMessage(kind, key, msg) }
  function RoomLink(opts) {
    this.room = R.cleanRoom(opts.room); this.b = Math.max(0, Math.min(R.BROKERS.length - 1, +opts.broker || 0));
    this.T = topics(this.room); this.subs = opts.subscribe || []; this.onMessage = opts.onMessage || (() => {});
    this.c = null; this.tries = 0; this.retained = new Map(); this.helloAt = 0; this.closed = false;
    this._connect();
  }
  RoomLink.prototype._connect = function () {
    if (this.closed) return;
    const c = new R.Mqtt(R.BROKERS[this.b].url, { keepalive: 30 });
    c.connect().then(() => {
      this.c = c; this.tries = 0;
      for (const k of this.subs) c.subscribe(this.T[k]);
      for (const [t, p] of this.retained) c.publish(t, p, true); // re-send our retained state after a reconnect
      c.onmessage = (topic, s) => {
        let kind = null;
        if (topic === this.T.hello) { this.helloAt = performance.now(); kind = "hello"; }
        else if (topic === this.T.config) kind = "config";
        else for (const k of ["refs", "stats", "live"]) if (topic.startsWith(this.T[k].slice(0, -1))) kind = k;
        if (!kind) return;
        let m = null; if (s) { try { m = JSON.parse(s); } catch { return; } }
        this.onMessage(kind, lastPart(topic), m);
      };
      c.onclose = () => { this.c = null; this._retry(); };
    }).catch(() => this._retry());
  };
  RoomLink.prototype._retry = function () {
    if (this.closed) return;
    const ms = Math.min(8000, 1000 * Math.pow(2, this.tries++));
    clearTimeout(this.rt); this.rt = setTimeout(() => this._connect(), ms);
  };
  // retained publishes are remembered and re-sent on reconnect; payload null clears a retained topic
  RoomLink.prototype.publish = function (topic, payload, retain) {
    const p = payload == null ? "" : JSON.stringify(payload);
    if (retain) { if (p) this.retained.set(topic, p); else this.retained.delete(topic); }
    return this.c && this.c.open ? this.c.publish(topic, p, !!retain) : false;
  };
  RoomLink.prototype.connected = function () { return !!(this.c && this.c.open); };
  RoomLink.prototype.laptopHere = function () { return performance.now() - this.helloAt < 6000; };

  // A person's id, kept on the phone so their totals add up across routines
  function personId() {
    try { let id = localStorage.getItem("stretchsense.pid"); if (!id) { id = R.newId(); localStorage.setItem("stretchsense.pid", id); } return id; }
    catch { return R.newId(); }
  }

  // Reference summary (output of StretchCore.buildReferences for one move) -> small JSON, and back
  const r3 = (x) => Math.round(x * 1000) / 1000;
  function packRef(move, ref, by) {
    return { v: 1, move, n: ref.n, selfDist: r3(ref.selfDist), range: r3(ref.range), period: ref.period == null ? null : r3(ref.period),
      jerk: r3(ref.jerk), reps: ref.reps, cycles: ref.cycles.map((c) => c.map((row) => row.map(r3))), by: by || null, t: new Date().toISOString() };
  }
  const unpackRef = (m) => (m && m.v === 1 && Array.isArray(m.cycles) ? { n: m.n, selfDist: m.selfDist, range: m.range, period: m.period, jerk: m.jerk, reps: m.reps || [], cycles: m.cycles, room: true, by: m.by } : null);

  // Routine settings (trainer sets them for the room)
  const DEFAULT_CONFIG = () => ({ seconds: 20, sets: 2, ready: 6, moves: root.StretchCore.MOVES.map((m) => m.id) });
  function cleanConfig(c) {
    const d = DEFAULT_CONFIG(), ids = new Set(d.moves);
    if (!c || typeof c !== "object") return d;
    const num = (v, lo, hi, dv) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : dv);
    const moves = Array.isArray(c.moves) ? d.moves.filter((m) => c.moves.includes(m) && ids.has(m)) : d.moves;
    return { seconds: num(c.seconds, 5, 120, d.seconds), sets: num(c.sets, 1, 5, d.sets), ready: num(c.ready, 3, 20, d.ready), moves: moves.length ? moves : d.moves };
  }
  // Editor for the settings: calls onChange(newConfig) on every change
  function configEditor(box, cfg, onChange) {
    const S = root.StretchCore, opt = (vals, cur, unit) => vals.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${v}${unit}</option>`).join("");
    box.innerHTML = `<div class="cfg">
        <div><label>Each move</label><select data-k="seconds">${opt([10, 15, 20, 30, 45, 60], cfg.seconds, " s")}</select></div>
        <div><label>Sets</label><select data-k="sets">${opt([1, 2, 3], cfg.sets, "")}</select></div>
        <div><label>Get-ready</label><select data-k="ready">${opt([4, 6, 8, 10], cfg.ready, " s")}</select></div></div>
      <div class="cfgMoves" style="margin-top:8px">${S.MOVES.map((m) => `<label><input type="checkbox" data-m="${m.id}"${cfg.moves.includes(m.id) ? " checked" : ""}> ${m.name}</label>`).join("")}</div>`;
    box.onchange = () => {
      const c = { moves: [...box.querySelectorAll("[data-m]")].filter((x) => x.checked).map((x) => x.dataset.m) };
      for (const sel of box.querySelectorAll("select")) c[sel.dataset.k] = +sel.value;
      onChange(cleanConfig(c));
    };
  }
  const minutes = (c) => Math.ceil((c.moves.length * c.sets * (c.seconds + c.ready)) / 60);

  root.StretchRoom = { RoomLink, topics, personId, packRef, unpackRef, DEFAULT_CONFIG, cleanConfig, configEditor, minutes };
})(typeof window !== "undefined" ? window : globalThis);

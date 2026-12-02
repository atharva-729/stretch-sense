// Live coach for the seated overhead reach: turns the phone's motion into reps and short spoken cues.
// Phone in the RIGHT hand. The arm starts resting down by your side, rises out to the side to overhead, and comes back down.
//
// What it measures (all from gravity as the phone sees it, so it works the same on iPhone and Android):
//   angle  = how far the arm has turned from the resting position captured at the start (0° resting, ~150-180° overhead)
//   speed  = how fast that angle changes (°/s)
//   drift  = how far the arm leaves the side plane (forward or back), learned from the first good rep
// A rep is: rest -> up -> top -> down -> rest. Each rep gets one cue at the end, and a few cues can interrupt live
// (too fast, drifting). Every threshold is in COACH below. Nothing is learned beyond the start position and the plane.
(function (root) {
  "use strict";
  const DEG = 180 / Math.PI;

  const COACH = {
    LP_S: 0.15,            // smoothing of gravity (s)
    REST_DEG: 25,          // below this the arm counts as resting
    START_DEG: 35,         // a rep starts once the arm passes this
    TURN_DEG: 12,          // coming down this far from the highest point ends the "up" phase
    TARGET_PEAK: 150,      // how high a full reach goes (°); replaced by the trainer's reference when there is one
    TARGET_UP_S: 2.5,      // how long the way up should take (s)
    TARGET_DOWN_S: 2.5,    // how long the way down should take (s)
    LOW_PEAK: 0.8,         // peak below this fraction of the target -> "not vertical enough"
    HORIZONTAL_DEG: 80,    // peak below this -> the arm didn't even reach shoulder height ("not horizontal")
    IDLE_DEG_S: 8,         // slower than this counts as not moving
    IDLE_S: 6,             // not moving for this long during the round -> "I can't feel any movement"
    FAST: 0.55,            // up/down faster than this fraction of the target time -> "slower"
    SLOW: 2.2,             // up slower than this multiple of the target time -> "a bit quicker"
    LIVE_FAST_DPS: 140,    // live: moving faster than this (°/s) -> "slower" straight away
    DRIFT_DEG: 25,         // live and per rep: leaving the side plane by more than this -> "keep it out to the side"
    CUE_GAP_S: 2.5,        // never two cues closer than this
    CALIB_MAX_DEG: 15,     // moving more than this during "hold still" -> ask again (the start position would be wrong)
  };

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const angle = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b)) * DEG;

  const PRAISE = ["Good", "Nice and smooth", "That's it", "Lovely, keep going", "Good one"];

  // opts: { targets: { peak, up, down } (optional), onCue(text, kind), onRep(rep), onState(state) }
  function Coach(opts = {}) {
    this.o = opts; this.C = Object.assign({}, COACH);
    if (opts.targets) { const t = opts.targets; if (t.peak) this.C.TARGET_PEAK = t.peak; if (t.up) this.C.TARGET_UP_S = t.up; if (t.down) this.C.TARGET_DOWN_S = t.down; }
    this.g = null; this.u0 = null; this.plane = null; this.t = 0;
    this.phase = "rest"; this.angle = 0; this.speed = 0; this.drift = 0;
    this.rep = null; this.reps = []; this.lastCueAt = -1e9; this.goodStreak = 0; this.calib = []; this.lastMoveAt = 0;
  }
  // During the countdown: collect gravity while the arm rests by the side
  Coach.prototype.calibrate = function (g) { this.calib.push(g.slice()); if (this.calib.length > 120) this.calib.shift(); };
  // Sets the start position. Returns how much the phone moved while it should have been still (degrees):
  // above CALIB_MAX_DEG the page asks the person to hold still again.
  Coach.prototype.finishCalibration = function () {
    const c = this.calib.length ? this.calib : [this.g || [0, -9.8, 0]];
    this.u0 = unit([0, 1, 2].map((i) => c.reduce((s, v) => s + v[i], 0) / c.length));
    const spread = c.length > 5 ? Math.max(...c.map((v) => angle(unit(v), this.u0))) : 0;
    this.calib = [];
    return spread;
  };
  Coach.prototype.cue = function (text, kind, force) {
    const now = this.t;
    if (!force && now - this.lastCueAt < this.C.CUE_GAP_S * 1000) return false;
    this.lastCueAt = now;
    if (this.o.onCue) this.o.onCue(text, kind);
    return true;
  };

  // One motion sample: accelerationIncludingGravity [x,y,z] in m/s², time in ms
  Coach.prototype.push = function (gRaw, tMs) {
    const C = this.C, dt = this.t ? Math.max(0.001, (tMs - this.t) / 1000) : 0.016;
    this.t = tMs;
    if (!this.g) this.g = gRaw.slice();
    const k = 1 - Math.exp(-dt / C.LP_S);
    for (let i = 0; i < 3; i++) this.g[i] += k * (gRaw[i] - this.g[i]);
    if (!this.u0) return;
    const u = unit(this.g);
    const a = angle(u, this.u0);
    this.speed += (1 - Math.exp(-dt / 0.2)) * ((a - this.angle) / dt - this.speed);
    this.angle = a;
    if (Math.abs(this.speed) > C.IDLE_DEG_S || !this.lastMoveAt) this.lastMoveAt = tMs;
    this.drift = this.plane ? Math.asin(Math.max(-1, Math.min(1, dot(u, this.plane)))) * DEG : 0;

    if (this.phase === "rest") {
      if (a > C.START_DEG) { this.phase = "up"; this.rep = { start: tMs, peak: a, peakAt: tMs, peakU: u, maxDrift: 0, liveCued: false }; }
    } else if (this.phase === "up" || this.phase === "down") {
      const r = this.rep;
      if (Math.abs(this.drift) > Math.abs(r.maxDrift)) r.maxDrift = this.drift;
      if (this.phase === "up") {
        if (a > r.peak) { r.peak = a; r.peakAt = tMs; r.peakU = u; }
        if (a < r.peak - C.TURN_DEG) { this.phase = "down"; r.upS = (r.peakAt - r.start) / 1000; }
        else if (this.speed > C.LIVE_FAST_DPS && this.cue("Slower", "fast")) r.liveCued = true;
      } else {
        if (a < C.REST_DEG) this.endRep(tMs);
        else if (a > r.peak - C.TURN_DEG / 2 && this.speed > 20) { this.phase = "up"; } // went back up without finishing
        else if (-this.speed > C.LIVE_FAST_DPS && this.cue("Lower slowly", "fast")) r.liveCued = true;
      }
      if (this.plane && a > 45 && Math.abs(this.drift) > C.DRIFT_DEG && this.cue("Keep your arm out to the side, in line with your shoulder", "drift")) r.liveCued = true;
    }
    if (this.o.onState) this.o.onState(this);
  };

  // seconds since the phone last moved (a phone left on the desk never moves)
  Coach.prototype.idleSeconds = function () { return this.lastMoveAt ? (this.t - this.lastMoveAt) / 1000 : 0; };

  Coach.prototype.endRep = function (tMs) {
    const C = this.C, r = this.rep; this.phase = "rest"; this.rep = null;
    r.downS = (tMs - r.peakAt) / 1000; if (r.upS == null) r.upS = (r.peakAt - r.start) / 1000;
    // learn the side plane from the first decent rep: the plane through the resting and the top positions
    if (!this.plane && r.peak > 60) { const n = cross(this.u0, r.peakU); if (norm(n) > 0.2) this.plane = unit(n); }
    // what happened in this rep (used for the cue and for the plain-language summary)
    r.horizontal = r.peak >= C.HORIZONTAL_DEG;
    r.full = r.peak >= C.LOW_PEAK * C.TARGET_PEAK;
    r.fastUp = r.upS < C.FAST * C.TARGET_UP_S; r.fastDown = r.downS < C.FAST * C.TARGET_DOWN_S;
    r.slow = r.upS > C.SLOW * C.TARGET_UP_S;
    r.drifted = Math.abs(r.maxDrift) > C.DRIFT_DEG;
    let cue, kind = "fix";
    if (!r.horizontal) cue = "Not even horizontal. Lift your arm at least to shoulder height";
    else if (!r.full) cue = "Not vertical enough. Reach straight up";
    else if (r.fastUp) cue = "Too fast. Slower on the way up";
    else if (r.fastDown) cue = "Too fast coming down. Lower it slowly";
    else if (r.slow) cue = "A bit slow. You can go a little quicker";
    else if (r.drifted) cue = "Keep your arm out to the side, not forward or back";
    else { kind = "good"; this.goodStreak++; cue = PRAISE[(this.goodStreak - 1) % PRAISE.length]; }
    if (kind !== "good") this.goodStreak = 0;
    r.cue = cue; r.kind = kind; r.peak = Math.round(r.peak); r.maxDrift = Math.round(r.maxDrift);
    this.reps.push(r);
    this.lastCueAt = this.t; // the page speaks "<count>. <cue>" for every rep
    if (this.o.onRep) this.o.onRep(r, this.reps.length);
  };

  root.ReachCoach = { Coach, COACH };
})(typeof window !== "undefined" ? window : globalThis);

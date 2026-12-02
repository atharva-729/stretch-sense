// Live coach for the seated overhead reach: turns the phone's motion into reps and short spoken cues.
// Phone in the RIGHT hand. The arm starts resting down by your side, rises out to the side to overhead, and comes back down.
//
// Two-point calibration: "arm down, hold still" captures where gravity points (in the phone's own axes) with the arm
// down, and "arm straight up, hold it" captures where it points with the arm up. Every reading after that is placed
// between those two: 0° = your arm down, 180° = your arm up. That makes it independent of HOW the phone is held:
// screen facing you, facing out, wrist bent or not, iPhone or Android, as long as you hold it the same way throughout.
// (Without the second point, the angle is how far the phone has turned from the resting position. That is only the arm
// angle if the phone is held rigidly along the arm; held "screen facing you", a full reach turns the phone just ~90°.)
//
//   angle = where the arm is between your own down (0°) and your own up (180°)
//   speed = how fast that angle changes (°/s)
// A rep is: rest -> up -> top -> down -> rest. Each rep gets one cue at the end. Live cues: "and down, slowly" once
// the arm is all the way up, "higher" if it stalls below the top, "slower" if it moves too fast.
// Forward/back drift is not coached: gravity alone can't tell an arm out to the side from one out in front.
//
// Whole arm or just the phone? Tilting the phone in your hand at desk level turns it as much as a real reach. What
// differs is the circle the phone travels on: about half a metre around the shoulder for an arm, a few centimetres for a
// wrist. For a point turning at rate w (rad/s) with angular acceleration al, the acceleration you feel is
// r * sqrt(w^4 + al^2), so the rotation rate (gyro) and the linear acceleration give the radius r of each rep.
// A rep with r below ARM_MIN_R is "just the phone tilting" and isn't counted. On the trainer's real recordings whole-arm
// moves come out at 0.3-0.6 m and a move with the phone held at the chest at 0.10-0.13 m. If the phone gives no gyro or
// linear acceleration, or the rep didn't turn fast enough to tell, the rep counts (fail open).
// Every threshold is in COACH below.
(function (root) {
  "use strict";
  const DEG = 180 / Math.PI;

  const COACH = {
    LP_S: 0.15,            // smoothing of gravity (s)
    REST_DEG: 25,          // below this the arm counts as resting
    START_DEG: 35,         // a rep starts once the arm passes this
    TURN_DEG: 12,          // coming down this far from the highest point ends the "up" phase
    NEAR_TOP_DEG: 8,       // within this of the highest point counts as "at the top" (a pause there isn't timed)
    TARGET_PEAK: 150,      // how high a full reach goes (°) without the "arm up" calibration
    CALIB_PEAK: 170,       // ...and with it (180 = exactly where you held your arm up)
    TARGET_UP_S: 2.5,      // how long the way up should take (s)
    TARGET_DOWN_S: 2.5,    // how long the way down should take (s)
    LOW_PEAK: 0.8,         // peak below this fraction of the target -> "not vertical enough"
    HORIZONTAL_DEG: 80,    // peak below this -> the arm didn't even reach shoulder height
    IDLE_DEG_S: 8,         // slower than this counts as not moving
    IDLE_S: 6,             // not moving for this long during the round -> "I can't feel any movement"
    FAST: 0.55,            // up/down faster than this fraction of the target time -> "slower"
    SLOW: 2.2,             // up slower than this multiple of the target time -> "a bit quicker"
    LIVE_FAST_DPS: 140,    // live: moving faster than this (°/s) -> "slower" straight away
    CUE_GAP_S: 2.5,        // never two cues closer than this
    CALIB_MAX_DEG: 15,     // moving more than this during "hold still" -> ask again (the start position would be wrong)
    TOP_MIN_DEG: 50,       // "arm up" must be at least this far (phone turn) from "arm down" to be believed
    TOP_STEADY_DEG: 12,    // ...and steady within this for TOP_HOLD_S
    TOP_HOLD_S: 1.0,
    TIMING_MIN_SPAN: 110,  // if the phone turns less than this from arm-down to arm-up (e.g. held "screen facing you"),
                           // it hardly moves for part of the reach, so the speed can't be judged: speed isn't coached then
    DOWN_DPS: 30,          // all the way up and slower than this (°/s) -> "and down, slowly" (once per rep)
    STALL_S: 1.2,          // stopped above shoulder height but below the top for this long -> "higher" (once per rep)
    STALL_DPS: 12,         // ..."stopped" = slower than this (°/s)
    ARM_CHECK: true,       // reject reps where only the phone tilted (see the top of this file)
    ARM_MIN_R: 0.18,       // m: rotation radius below this = the phone turned on the spot, not on the end of an arm
    ARM_LP_S: 0.2,         // smoothing of gyro and linear acceleration for the radius (s)
    ARM_MIN_W: 0.5,        // rad/s: only moments turning at least this fast are used for the radius...
    ARM_MIN_S: 0.4,        // ...and at least this many seconds of them are needed, else the rep counts unchecked
  };

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const angle = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b)) * DEG;
  const meanDir = (vs) => unit([0, 1, 2].map((i) => vs.reduce((s, v) => s + v[i], 0) / vs.length));
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  const PRAISE = ["Good", "Nice and smooth", "That's it", "Lovely, keep going", "Good one"];

  // opts: { targets: { peak, up, down } (optional), onCue(text, kind), onRep(rep, n), onReject(rep, n) (only the phone
  // tilted: not counted), onState(state), armCheck (false turns the whole-arm check off) }
  function Coach(opts = {}) {
    this.o = opts; this.C = Object.assign({}, COACH);
    if (opts.armCheck === false) this.C.ARM_CHECK = false;
    if (opts.targets) { const t = opts.targets; if (t.peak) this.C.TARGET_PEAK = t.peak; if (t.up) this.C.TARGET_UP_S = t.up; if (t.down) this.C.TARGET_DOWN_S = t.down; }
    this.g = null; this.u0 = null; this.uTop = null; this.span = null; this.t = 0;
    this.phase = "rest"; this.angle = 0; this.speed = 0; this.counting = true; this.timingOK = true;
    this.rep = null; this.reps = []; this.rejected = []; this.wf = null; this.af = null; this.lastCueAt = -1e9; this.goodStreak = 0; this.calib = []; this.calibT = []; this.lastMoveAt = 0;
    this.baseTarget = this.C.TARGET_PEAK;
  }
  // While the person holds a position: collect raw gravity readings (with their time, for the "steady for 1 s" check)
  Coach.prototype.calibrate = function (g, tMs) {
    this.calib.push(g.slice()); this.calibT.push(tMs != null ? tMs : this.t);
    if (this.calib.length > 240) { this.calib.shift(); this.calibT.shift(); }
  };
  const recent = (c, s) => { // readings from the last s seconds
    const tEnd = c.calibT[c.calibT.length - 1], out = [];
    for (let i = c.calib.length - 1; i >= 0 && tEnd - c.calibT[i] <= s * 1000; i--) out.push(c.calib[i]);
    return { vs: out, covered: out.length > 1 ? (tEnd - c.calibT[c.calib.length - out.length]) / 1000 : 0 };
  };
  // "Arm down, hold still": sets the start position. Returns how much the phone moved while it should have been
  // still (degrees): above CALIB_MAX_DEG the page asks the person to hold still again.
  Coach.prototype.finishCalibration = function () {
    const c = this.calib.length ? this.calib.slice(-120) : [this.g || [0, -9.8, 0]];
    this.u0 = meanDir(c);
    const spread = c.length > 5 ? Math.max(...c.map((v) => angle(unit(v), this.u0))) : 0;
    this.calib = []; this.calibT = [];
    return spread;
  };
  // "Arm straight up, hold it": is the arm up and steady right now? -> { from (° the phone turned from arm-down), steady, ready }
  Coach.prototype.topProbe = function () {
    const C = this.C;
    if (!this.u0 || this.calib.length < 5) return { from: 0, steady: false, ready: false };
    const { vs, covered } = recent(this, C.TOP_HOLD_S);
    if (vs.length < 5) return { from: 0, steady: false, ready: false };
    const m = meanDir(vs), from = angle(m, this.u0);
    const steady = covered >= 0.8 * C.TOP_HOLD_S && Math.max(...vs.map((v) => angle(unit(v), m))) <= C.TOP_STEADY_DEG;
    return { from, steady, ready: steady && from >= C.TOP_MIN_DEG };
  };
  // Keep the "arm up" position (call when topProbe says ready). Returns the phone's turn from down to up (degrees).
  Coach.prototype.finishTop = function () {
    const { vs } = recent(this, this.C.TOP_HOLD_S);
    this.calib = []; this.calibT = [];
    if (!this.u0 || vs.length < 5) return 0;
    const uTop = meanDir(vs), span = angle(uTop, this.u0);
    if (span < this.C.TOP_MIN_DEG) return span;
    this.uTop = uTop; this.span = span; this.C.TARGET_PEAK = this.C.CALIB_PEAK;
    this.timingOK = span >= this.C.TIMING_MIN_SPAN;
    return span;
  };
  // Forget the "arm up" position (to ask for it again)
  Coach.prototype.clearTop = function () { this.uTop = null; this.span = null; this.timingOK = true; this.C.TARGET_PEAK = this.baseTarget; };
  // Reps only count after this. If the arm is still up (straight after the "arm up" step), the first rep starts
  // only once it has come back down.
  Coach.prototype.startCounting = function () {
    this.reps = []; this.rep = null; this.goodStreak = 0; this.lastMoveAt = 0; this.counting = true; this.restAt = 0;
    this.phase = this.angle < this.C.REST_DEG ? "rest" : "wait";
  };
  Coach.prototype.cue = function (text, kind, force) {
    const now = this.t;
    if (!force && now - this.lastCueAt < this.C.CUE_GAP_S * 1000) return false;
    this.lastCueAt = now;
    if (this.o.onCue) this.o.onCue(text, kind);
    return true;
  };

  // Arm angle for a gravity direction u: how far the phone has turned from arm-down, as a share of how far it turned
  // when you held your arm up (= 180°). Not capped at 180, so reaching higher than in the arm-up step still times right.
  // Without the arm-up step: the phone's turn itself.
  Coach.prototype.armAngle = function (u) {
    const ar = angle(u, this.u0);
    return this.uTop ? Math.min(300, (180 * ar) / this.span) : ar;
  };

  // One motion sample: accelerationIncludingGravity [x,y,z] in m/s², time in ms, and when the phone has them:
  // rotation rate [x,y,z] in °/s and linear acceleration (gravity removed) [x,y,z] in m/s², for the whole-arm check
  Coach.prototype.push = function (gRaw, tMs, rot, lin) {
    const C = this.C, dt = this.t ? Math.max(0.001, (tMs - this.t) / 1000) : 0.016;
    this.t = tMs;
    if (!this.g) this.g = gRaw.slice();
    const k = 1 - Math.exp(-dt / C.LP_S);
    for (let i = 0; i < 3; i++) this.g[i] += k * (gRaw[i] - this.g[i]);
    // whole-arm check: smoothed rotation rate (rad/s), its change (angular acceleration) and the linear acceleration
    let armW = null, armS = null, armA = null;
    const okv = (v) => v && v.length === 3 && v.every((x) => x != null && isFinite(x));
    if (okv(rot) && okv(lin)) {
      const w = rot.map((x) => x / DEG), ka = 1 - Math.exp(-dt / C.ARM_LP_S);
      if (!this.wf) { this.wf = w.slice(); this.af = lin.slice(); }
      else {
        const prev = this.wf.slice();
        for (let i = 0; i < 3; i++) { this.wf[i] += ka * (w[i] - this.wf[i]); this.af[i] += ka * (lin[i] - this.af[i]); }
        armW = norm(this.wf); const al = norm([0, 1, 2].map((i) => (this.wf[i] - prev[i]) / dt));
        armS = Math.sqrt(armW ** 4 + al * al); armA = norm(this.af);
      }
    }
    if (!this.u0) return;
    const u = unit(this.g);
    const a = this.armAngle(u);
    this.speed += (1 - Math.exp(-dt / 0.2)) * ((a - this.angle) / dt - this.speed);
    this.angle = a;
    if (Math.abs(this.speed) > C.IDLE_DEG_S || !this.lastMoveAt) this.lastMoveAt = tMs;
    if (!this.counting) { if (this.o.onState) this.o.onState(this); return; }

    if (this.phase === "wait") {
      if (a < C.REST_DEG) { this.phase = "rest"; this.restAt = tMs; }
    } else if (this.phase === "rest") {
      if (a <= C.REST_DEG) this.restAt = tMs; // the way up is timed from here, the way down until the arm is back below REST_DEG
      if (a > C.START_DEG) { this.phase = "up"; this.rep = { start: this.restAt || tMs, peak: a, peakAt: tMs, liveCued: false, trace: [], rn: 0, rd: 0, rt: 0 }; }
    } else if (this.phase === "up" || this.phase === "down") {
      const r = this.rep;
      r.trace.push([tMs, a]);
      if (armW != null && armW >= C.ARM_MIN_W) { r.rn += armA * armS; r.rd += armS * armS; r.rt += dt; }
      if (this.phase === "up") {
        if (a > r.peak) { r.peak = a; r.peakAt = tMs; }
        const top = a >= C.LOW_PEAK * C.TARGET_PEAK;
        if (Math.abs(this.speed) < C.STALL_DPS && a >= C.HORIZONTAL_DEG && !top) { if (!r.stallAt) r.stallAt = tMs; } else r.stallAt = 0;
        if (top && !r.saidDown && this.speed < C.DOWN_DPS) { r.saidDown = true; this.cue("And down, slowly", "info", true); }
        else if (!top && !r.saidHigher && r.stallAt && tMs - r.stallAt > C.STALL_S * 1000) { r.saidHigher = true; this.cue("Higher, all the way up", "fix", true); }
        if (a < r.peak - C.TURN_DEG) this.phase = "down";
        else if (this.timingOK && this.speed > C.LIVE_FAST_DPS && this.cue("Slower", "fast")) r.liveCued = true;
      } else {
        if (a < C.REST_DEG) this.endRep(tMs);
        else if (a > r.peak - C.TURN_DEG / 2 && this.speed > 20) { this.phase = "up"; } // went back up without finishing
        else if (this.timingOK && -this.speed > C.LIVE_FAST_DPS && this.cue("Lower slowly", "fast")) r.liveCued = true;
      }
    }
    if (this.o.onState) this.o.onState(this);
  };

  // seconds since the phone last moved (a phone left on the desk never moves)
  Coach.prototype.idleSeconds = function () { return this.lastMoveAt ? (this.t - this.lastMoveAt) / 1000 : 0; };

  Coach.prototype.endRep = function (tMs) {
    const C = this.C, r = this.rep; this.phase = "rest"; this.rep = null;
    // up = until the arm first gets near its highest point, down = from when it last leaves it (a pause at the top is neither)
    const near = r.trace.filter((p) => p[1] >= r.peak - C.NEAR_TOP_DEG);
    const t1 = near.length ? near[0][0] : r.peakAt, t2 = near.length ? near[near.length - 1][0] : r.peakAt;
    r.upS = Math.max(0, (t1 - r.start) / 1000); r.downS = Math.max(0, (tMs - t2) / 1000);
    delete r.trace;
    // whole arm, or just the phone tilting? (radius of the circle the phone moved on, see the top of this file)
    r.radius = r.rt >= C.ARM_MIN_S && r.rd > 0 ? +(r.rn / r.rd).toFixed(2) : null;
    if (C.ARM_CHECK && r.radius != null && r.radius < C.ARM_MIN_R) {
      r.wristOnly = true; this.rejected.push(r); this.goodStreak = 0; this.lastCueAt = this.t;
      if (this.o.onReject) this.o.onReject(r, this.rejected.length);
      return;
    }
    // what happened in this rep (used for the cue and for the plain-language summary)
    r.horizontal = r.peak >= C.HORIZONTAL_DEG;
    r.full = r.peak >= C.LOW_PEAK * C.TARGET_PEAK;
    const tm = this.timingOK;
    r.fastUp = tm && r.upS < C.FAST * C.TARGET_UP_S; r.fastDown = tm && r.downS < C.FAST * C.TARGET_DOWN_S;
    r.slow = tm && r.upS > C.SLOW * C.TARGET_UP_S;
    r.drifted = false; // not coached (see the top of this file); kept so older summaries still read it
    let cue, kind = "fix";
    if (!r.horizontal) cue = "Not even shoulder height. Lift your arm higher";
    else if (!r.full) cue = "Not all the way up. Reach straight up";
    else if (r.fastUp) cue = "Too fast. Slower on the way up";
    else if (r.fastDown) cue = "Too fast coming down. Lower it slowly";
    else if (r.slow) cue = "A bit slow. You can go a little quicker";
    else { kind = "good"; this.goodStreak++; cue = PRAISE[(this.goodStreak - 1) % PRAISE.length]; }
    if (kind !== "good") this.goodStreak = 0;
    r.cue = cue; r.kind = kind; r.peak = Math.round(r.peak);
    this.reps.push(r);
    this.lastCueAt = this.t; // the page speaks "<count>. <cue>" for every rep
    if (this.o.onRep) this.o.onRep(r, this.reps.length);
  };

  // Score out of 100 from the reps themselves: 60 for height (shoulder height and below count little), 40 for speed
  // (20 up, 20 down; full marks between FAST and SLOW x the target time), averaged over the reps, scaled down if fewer
  // than `goal` reps were done. When the speed can't be judged (timingOK false) the score is height only.
  Coach.prototype.score = function (goal) {
    const C = this.C, n = this.reps.length;
    if (!n) return 0;
    const tempo = (s, target) => { const x = s / target; return x < C.FAST ? clamp01(x / C.FAST) : x > C.SLOW ? clamp01(1 - (x - C.SLOW) / C.SLOW) : 1; };
    const height = (p) => clamp01((p - 60) / (0.9 * C.TARGET_PEAK - 60));
    let sum = 0;
    for (const r of this.reps) sum += this.timingOK ? 0.6 * height(r.peak) + 0.2 * tempo(r.upS, C.TARGET_UP_S) + 0.2 * tempo(r.downS, C.TARGET_DOWN_S) : height(r.peak);
    return Math.round((100 * sum) / n * Math.min(1, n / (goal || n)));
  };

  root.ReachCoach = { Coach, COACH };
})(typeof window !== "undefined" ? window : globalThis);

// Stretch Sense core: preprocessing, rep counting and scoring for phone-motion stretches.
// Pure functions, no dependencies, no DOM. Runs in the phone browser and in the headless test page.
// Everything tunable is in CONFIG at the top. Nothing here is learned: it's filters, peaks, DTW and thresholds.
(function (root) {
  "use strict";
  const DEG = 180 / Math.PI;

  // ======================================================================================
  // CONFIG: every weight and threshold lives here
  // ======================================================================================
  const CONFIG = {
    RATE: 50,                 // Hz, every recording is resampled to this
    DURATION_S: 10,           // length of one recording
    COUNTDOWN_S: 3,
    GRAVITY_LP_HZ: 2.5,       // low-pass on accelerationIncludingGravity -> gravity (= tilt). Zero-phase.
    JERK_LP_HZ: 8,            // low-pass on linear acceleration before taking its derivative
    LIFT_LP_HZ: 2,            // stand_up: low-pass on vertical acceleration before integrating to speed
    LIFT_HP_HZ: 0.15,         // stand_up: drift below this is removed from the speed
    GYRO_LP_HZ: 3,            // low-pass on rotation rate (raw phone gyro is jittery) for twist and pattern matching
    GYRO_SCALE: 600,          // deg/s that counts as "1" when gyro and gravity are mixed for pattern matching (from real takes: a lighter gyro keeps same-move takes closer)
    SIGN_MIN_AGREE: 3,        // m/s²: gravity must point clearly against the orientation angles before it is flipped          // deg/s that counts as "1" when gyro and gravity are mixed for pattern matching

    // Activity check: the attempt counts as "didn't move" if BOTH are below their floor
    ACTIVITY_MIN_ROT_DPS: 6,  // mean rotation speed, deg/s
    ACTIVITY_MIN_LIN: 0.35,   // RMS of linear acceleration, m/s²

    // Rep detection on the main signal
    PEAK_PROM_FRAC: 0.35,     // a peak must stand out by this fraction of the signal's range...
    PEAK_PROM_MIN: 4,         // ...and by at least this much (degrees, or m/s² for stand_up)

    // Pattern match (DTW on single cycles)
    CYCLE_POINTS: 40,         // each cycle is resampled to this many points
    DTW_BAND: 0.2,            // Sakoe-Chiba band, fraction of the cycle
    PATTERN_D0: 0.6,          // DTW distance BEYOND the references' own spread at which the pattern score reaches 0
    PATTERN_BAR: 0.7,         // used instead of the references' own spread while a move has fewer than 2 takes
    CIRCLE_DEG: 300,          // a tilt that keeps turning past this many degrees is treated as circles
    LOOKS_BY_EXCESS: false,   // "looks most like": rank by raw DTW distance (false) or by distance beyond each move's spread (true)

    RANGE_FULL_AT: 0.85,      // reaching this fraction of the reference range already scores 1
    TEMPO_ZERO_RATIO: 2,      // a period 2x faster (or slower) than the reference scores 0 on tempo
    SMOOTH_TOL: 1.25,         // jerk up to 1.25x the reference still scores 1 on smoothness

    WEIGHTS: { pattern: 0.35, range: 0.25, rhythm: 0.2, smoothness: 0.2 },
  };

  // signal: which 1-D "main signal" the move is judged on
  //   tilt  = angle of gravity along its main direction of change (degrees)
  //   twist = rotation angle about the main gyro axis, integrated rotation rate (degrees)
  //   lift  = up/down speed: linear acceleration along gravity, integrated, slow drift removed (m/s). One peak per stand-up.
  // minPeriod: shortest believable time between two reps (s). startsLow: the move starts at its low point (see mainSignal). expect: used only until references exist.
  const MOVES = [
    { id: "overhead_reach", name: "Overhead reach", grip: "Phone in your right hand", how: "Arm from your side to overhead and back, slowly",
      signal: "tilt", minPeriod: 1.5, startsLow: true, expect: { range: 150, period: 4 } },
    { id: "elbow_circles", name: "Elbow circles", grip: "Phone in your right hand, fingertips on your shoulders", how: "Fingertips on your shoulders: draw big slow circles with your elbows",
      signal: "tilt", minPeriod: 0.8, expect: { range: 60, period: 2.5 } },
    { id: "torso_twist", name: "Torso twist", grip: "Phone in your right hand, at your chest (left hand on top of it)", how: "Twist left and right",
      signal: "twist", minPeriod: 1.0, expect: { range: 70, period: 3 } },
    { id: "side_bend", name: "Side bend", grip: "Phone in your right hand, right arm overhead", how: "Bend to the left and right",
      signal: "tilt", minPeriod: 1.2, expect: { range: 50, period: 4 } },
    { id: "arm_circles", name: "Arm circles", grip: "Phone in your right hand, arm straight", how: "Big arm circles",
      signal: "tilt", minPeriod: 0.5, expect: { range: 150, period: 1.5 } },
    { id: "stand_up", name: "Stand up and sit down", grip: "Phone in your right hand", how: "Stand up from the chair and sit back down, again and again",
      signal: "lift", minPeriod: 2, expect: { range: 1.2, period: 4 } },
  ];
  const MOVE = Object.fromEntries(MOVES.map((m) => [m.id, m]));

  const VARIANTS = [
    { id: "good", name: "Good", prompt: (m) => m.how },
    { id: "half_range", name: "Half range", prompt: (m) => m.how + ", but only HALF the range" },
    { id: "too_fast", name: "Too fast", prompt: (m) => m.how + ", but RUSHED, as fast as you can" },
    { id: "shake", name: "Shake", prompt: () => "Sit and shake the phone" },
    { id: "still", name: "Still", prompt: () => "Put the phone flat on the desk and don't touch it" },
  ];
  const kindOf = (variant, asReference) => (variant === "good" ? (asReference ? "reference" : "attempt") : "fake");

  // ======================================================================================
  // Small maths helpers
  // ======================================================================================
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
  const median = (xs) => { if (!xs.length) return NaN; const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const quantile = (xs, q) => { const s = xs.slice().sort((a, b) => a - b); if (!s.length) return NaN; const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  const std = (xs) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) * (x - m)))); };
  const col = (rows, i) => rows.map((r) => r[i]);

  // Zero-phase one-pole low-pass (forward then backward = 2nd order, no lag). Edges start from the edge value.
  function lowpass(x, fc, fs) {
    if (!x.length) return [];
    const a = 1 - Math.exp((-2 * Math.PI * fc) / fs);
    const y = x.slice();
    for (let i = 1; i < y.length; i++) y[i] = y[i - 1] + a * (y[i] - y[i - 1]);
    for (let i = y.length - 2; i >= 0; i--) y[i] = y[i + 1] + a * (y[i] - y[i + 1]);
    return y;
  }
  const lowpass3 = (rows, fc, fs) => { const c = [0, 1, 2].map((i) => lowpass(col(rows, i), fc, fs)); return rows.map((_, k) => [c[0][k], c[1][k], c[2][k]]); };

  // Top eigenvector of a symmetric 3x3 matrix (power iteration from its largest column)
  function topEigen(M) {
    let v = M.map((r, i) => [M[0][i], M[1][i], M[2][i]]).sort((a, b) => norm(b) - norm(a))[0];
    if (norm(v) < 1e-12) return [1, 0, 0];
    v = unit(v);
    for (let k = 0; k < 60; k++) v = unit([dot(M[0], v), dot(M[1], v), dot(M[2], v)]);
    return v;
  }
  function scatter(vs, center) {
    const c = center || [0, 0, 0], M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const v of vs) { const d = [v[0] - c[0], v[1] - c[1], v[2] - c[2]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += d[i] * d[j]; }
    return M;
  }
  function unwrap(x) { // remove ±360° jumps from an angle series
    const y = x.slice(); let off = 0;
    for (let i = 1; i < x.length; i++) { const d = x[i] - x[i - 1]; if (d > 180) off -= 360; else if (d < -180) off += 360; y[i] = x[i] + off; }
    return y;
  }
  function detrend(x) { // remove the least-squares line
    const n = x.length; if (n < 2) return x.slice();
    const tm = (n - 1) / 2, xm = mean(x); let num = 0, den = 0;
    for (let i = 0; i < n; i++) { num += (i - tm) * (x[i] - xm); den += (i - tm) * (i - tm); }
    const b = num / den; return x.map((v, i) => v - xm - b * (i - tm));
  }

  // ======================================================================================
  // Recording format
  //   rec = { id, move, variant, kind, t (ISO), ua, rate: raw, samples: [[tMs, gx,gy,gz, ax,ay,az, rx,ry,rz, oa,ob,og], ...] }
  //   g = accelerationIncludingGravity, a = acceleration (null when the device has none),
  //   r = rotationRate mapped to the phone axes (x = beta, y = gamma, z = alpha), o = deviceorientation alpha/beta/gamma
  // ======================================================================================

  // Resample raw rows onto a fixed RATE grid by linear interpolation.
  function resample(samples, rate = CONFIG.RATE) {
    const rows = samples.filter((r) => r && isFinite(r[0]) && isFinite(r[1]));
    if (rows.length < 2) return { t: [], g: [], a: null, r: [], o: [] };
    const t0 = rows[0][0], tEnd = rows[rows.length - 1][0];
    const n = Math.floor(((tEnd - t0) / 1000) * rate) + 1;
    const hasA = rows.every((r) => r[4] != null && isFinite(r[4]));
    const out = { t: [], g: [], a: hasA ? [] : null, r: [], o: [] };
    let j = 0;
    const at = (row, i) => (row[i] == null || !isFinite(row[i]) ? 0 : row[i]);
    for (let k = 0; k < n; k++) {
      const tk = t0 + (k * 1000) / rate;
      while (j < rows.length - 2 && rows[j + 1][0] < tk) j++;
      const A = rows[j], B = rows[j + 1], span = B[0] - A[0];
      const f = span > 0 ? Math.max(0, Math.min(1, (tk - A[0]) / span)) : 0;
      const L = (i) => at(A, i) + (at(B, i) - at(A, i)) * f;
      out.t.push(k / rate);
      out.g.push([L(1), L(2), L(3)]);
      if (hasA) out.a.push([L(4), L(5), L(6)]);
      out.r.push([L(7), L(8), L(9)]);
      out.o.push([L(10), L(11), L(12)]);
    }
    return out;
  }

  // iPhone and Android report accelerationIncludingGravity with opposite signs. The orientation angles (beta, gamma)
  // agree across platforms, so they say which way "up" is in the phone's axes: up = (-sin γ cos β, sin β, cos γ cos β).
  // If the gravity readings point the other way on average, the recording is flipped to the W3C convention
  // (phone flat, face up: z = +9.81). This lets references from one phone score attempts from another.
  function gravitySign(samples) {
    let sum = 0, n = 0;
    for (const r of samples) {
      const b = r[11], g = r[12];
      if (b == null || g == null || (b === 0 && g === 0) || r[1] == null) continue;
      const B = b / DEG, G = g / DEG;
      sum += -Math.sin(G) * Math.cos(B) * r[1] + Math.sin(B) * r[2] + Math.cos(G) * Math.cos(B) * r[3]; n++;
    }
    const m = n ? sum / n : 0;
    return { sign: n >= 10 && m < -CONFIG.SIGN_MIN_AGREE ? -1 : 1, agree: m, n };
  }

  // Everything derived from one recording that doesn't depend on which move it is judged as.
  function preprocess(rec) {
    const R = CONFIG.RATE, gs = gravitySign(rec.samples);
    const samples = gs.sign === 1 ? rec.samples : rec.samples.map((r) => r.map((v, i) => (i >= 1 && i <= 6 && v != null ? -v : v)));
    const rs = resample(samples, R);
    const n = rs.t.length;
    if (n < R) return { n, t: rs.t, ok: false };
    const grav = lowpass3(rs.g, CONFIG.GRAVITY_LP_HZ, R);
    const u = grav.map(unit);
    const lin = rs.a || rs.g.map((g, k) => [g[0] - grav[k][0], g[1] - grav[k][1], g[2] - grav[k][2]]);
    const gyro = rs.r, gyroS = lowpass3(gyro, CONFIG.GYRO_LP_HZ, R);
    // tilt angles from gravity (for display): pitch = forward/back, roll = left/right
    const pitch = u.map((v) => Math.atan2(v[1], Math.hypot(v[0], v[2])) * DEG);
    const roll = u.map((v) => Math.atan2(-v[0], v[2]) * DEG);
    // energy (activity check) and jerk (smoothness)
    const rotSpeed = mean(gyro.map(norm));
    const linRms = Math.sqrt(mean(lin.map((v) => dot(v, v))));
    const linS = lowpass3(lin, CONFIG.JERK_LP_HZ, R);
    const jerk = [];
    for (let k = 1; k < n; k++) jerk.push(norm([0, 1, 2].map((i) => (linS[k][i] - linS[k - 1][i]) * R)));
    const meanJerk = mean(jerk);
    return { ok: true, gsign: gs, n, t: rs.t, raw: rs.g, grav, u, lin, gyro, gyroS, pitch, roll, rotSpeed, linRms, meanJerk, hasLinear: !!rs.a };
  }

  // The 1-D main signal for a move (see MOVES.signal)
  function mainSignal(P, move) {
    const R = CONFIG.RATE;
    let s, axis;
    if (move.signal === "twist") {
      axis = topEigen(scatter(P.gyroS));
      const w = P.gyroS.map((g) => dot(g, axis));
      let acc = 0; const th = w.map((v) => (acc += v / R));
      s = detrend(th);
    } else if (move.signal === "lift") {
      // up is +u after the gravity sign fix, so standing up is a positive speed hump and sitting down a negative one
      const a = lowpass(P.lin.map((v, k) => dot(v, P.u[k])), CONFIG.LIFT_LP_HZ, R);
      let acc = 0; const v = a.map((x) => (acc += x / R));
      const slow = lowpass(v, CONFIG.LIFT_HP_HZ, R);
      s = v.map((x, k) => x - slow[k]);
      axis = null;
    } else {
      // tilt: direction in which gravity (as a unit vector) changes the most, made perpendicular to the mean direction
      const m = [0, 1, 2].map((i) => mean(P.u.map((v) => v[i])));
      let e = topEigen(scatter(P.u, m));
      axis = e; s = null;
      if (norm(m) > 0.2) {
        // angle in the plane (mean direction, main direction): no fold at 90°, so big arcs like overhead_reach stay intact
        const c = unit(m), d = dot(e, c); e = unit([e[0] - d * c[0], e[1] - d * c[1], e[2] - d * c[2]]); axis = e;
        s = unwrap(P.u.map((v) => Math.atan2(dot(v, e), dot(v, c)) * DEG));
        if (Math.max(...s) - Math.min(...s) > CONFIG.CIRCLE_DEG) s = null; // keeps turning one way: whole circles
      }
      if (!s) {
        // gravity sweeps whole circles (mean ~ 0): the sine-like projection gives one smooth cycle per circle
        s = P.u.map((v) => Math.asin(Math.max(-1, Math.min(1, dot(v, e)))) * DEG);
      }
    }
    // sign: put the big swings on the positive side, so a rep is a peak (a lopsided side bend, deep one way and
    // shallow the other, then counts its deep bends). lift keeps its physical sign: up is positive.
    // startsLow moves (overhead_reach: the arm starts at your side) use "the start of the recording is low" instead.
    if (move.startsLow) { if (mean(s.slice(0, Math.round(0.5 * R))) > median(s)) s = s.map((v) => -v); }
    else if (move.signal !== "lift") { const md = median(s); if (md - quantile(s, 0.05) > quantile(s, 0.95) - md) s = s.map((v) => -v); }
    return { s, axis };
  }

  // Local maxima that stand out (prominence) and are at least minDist samples apart
  function findPeaks(s, minDist, minProm) {
    const n = s.length, cand = [];
    for (let i = 1; i < n - 1; i++) {
      if (!(s[i] > s[i - 1] && s[i] >= s[i + 1])) continue;
      let l = s[i], r = s[i];
      for (let j = i - 1; j >= 0 && s[j] <= s[i]; j--) l = Math.min(l, s[j]);
      for (let j = i + 1; j < n && s[j] <= s[i]; j++) r = Math.min(r, s[j]);
      const prom = s[i] - Math.max(l, r);
      if (prom >= minProm) cand.push({ i, h: s[i], prom });
    }
    cand.sort((a, b) => b.h - a.h);
    const keep = [];
    for (const c of cand) if (keep.every((k) => Math.abs(k.i - c.i) >= minDist)) keep.push(c);
    return keep.sort((a, b) => a.i - b.i);
  }

  // Analyse one recording as a given move: main signal, reps, range, period, cycles for pattern matching.
  // periodHint (s) sizes the cycle window when there are fewer than 2 reps.
  function analyze(P, move, periodHint) {
    const R = CONFIG.RATE;
    const { s, axis } = mainSignal(P, move);
    const range = quantile(s, 0.95) - quantile(s, 0.05);
    const prom = Math.max(CONFIG.PEAK_PROM_FRAC * range, move.signal === "lift" ? 0.1 : CONFIG.PEAK_PROM_MIN);
    const peaks = findPeaks(s, Math.round(move.minPeriod * R), prom).map((p) => p.i);
    const intervals = [];
    for (let k = 1; k < peaks.length; k++) intervals.push((peaks[k] - peaks[k - 1]) / R);
    const period = intervals.length ? mean(intervals) : null;
    const cv = intervals.length >= 2 ? std(intervals) / mean(intervals) : null;
    // cycles: a window of one period centred on each peak, gravity (unit) + gyro/scale, resampled to CYCLE_POINTS
    const P0 = intervals.length ? median(intervals) : periodHint || move.expect.period || 2;
    const half = Math.round((P0 * R) / 2), cycles = [];
    for (const p of peaks) {
      const a = p - half, b = p + half;
      if (a < -half * 0.25 || b > P.n - 1 + half * 0.25) continue; // drop cycles cut off by the ends
      const lo = Math.max(0, a), hi = Math.min(P.n - 1, b), N = CONFIG.CYCLE_POINTS, cyc = [];
      for (let k = 0; k < N; k++) {
        const x = lo + ((hi - lo) * k) / (N - 1), i = Math.floor(x), f = x - i, j = Math.min(i + 1, P.n - 1);
        const v = (arr, d) => arr[i][d] + (arr[j][d] - arr[i][d]) * f;
        cyc.push([v(P.u, 0), v(P.u, 1), v(P.u, 2), v(P.gyroS, 0) / CONFIG.GYRO_SCALE, v(P.gyroS, 1) / CONFIG.GYRO_SCALE, v(P.gyroS, 2) / CONFIG.GYRO_SCALE]);
      }
      cycles.push(cyc);
    }
    return { s, axis, range, peaks, period, cv, intervals, cycles, reps: peaks.length };
  }

  // Multivariate DTW with a band, distance averaged over the path
  function dtw(A, B, band = CONFIG.DTW_BAND) {
    const n = A.length, m = B.length, w = Math.max(Math.ceil(band * Math.max(n, m)), Math.abs(n - m));
    const INF = 1e18, D = new Float64Array((n + 1) * (m + 1)).fill(INF), L = new Uint16Array((n + 1) * (m + 1));
    D[0] = 0;
    for (let i = 1; i <= n; i++) {
      for (let j = Math.max(1, i - w); j <= Math.min(m, i + w); j++) {
        const a = A[i - 1], b = B[j - 1]; let c = 0;
        for (let d = 0; d < a.length; d++) c += (a[d] - b[d]) * (a[d] - b[d]);
        c = Math.sqrt(c);
        const k = i * (m + 1) + j, up = k - (m + 1), left = k - 1, diag = up - 1;
        let best = diag; if (D[up] < D[best]) best = up; if (D[left] < D[best]) best = left;
        D[k] = c + D[best]; L[k] = L[best] + 1;
      }
    }
    return D[n * (m + 1) + m] / L[n * (m + 1) + m];
  }

  // Median over attempt cycles of the distance to the closest reference cycle
  function patternDistance(cycles, refCycles) {
    if (!cycles.length || !refCycles.length) return null;
    return median(cycles.map((c) => Math.min(...refCycles.map((r) => dtw(c, r)))));
  }

  // ======================================================================================
  // References: summary per move (built from recordings with kind "reference")
  // ======================================================================================
  function buildReferences(recs) {
    const out = {};
    for (const move of MOVES) {
      const mine = recs.filter((r) => r.kind === "reference" && r.move === move.id);
      const items = [];
      for (const r of mine) {
        const P = preprocess(r); if (!P.ok) continue;
        items.push({ id: r.id, P, A: analyze(P, move, move.expect.period) });
      }
      if (!items.length) continue;
      const periods = items.map((x) => x.A.period).filter((p) => p != null);
      const period = periods.length ? median(periods) : move.expect.period;
      // re-cut single-rep references with the reference period so their cycles are comparable
      for (const x of items) if (x.A.period == null) x.A = analyze(x.P, move, period);
      // how close the takes are to EACH OTHER (each take vs the other takes); the bar for "same pattern"
      const self = items.length < 2 ? [] : items.map((x) => patternDistance(x.A.cycles, items.filter((y) => y !== x).flatMap((y) => y.A.cycles))).filter((d) => d != null);
      out[move.id] = {
        n: items.length, ids: items.map((x) => x.id), selfDist: self.length ? median(self) : CONFIG.PATTERN_BAR,
        range: median(items.map((x) => x.A.range)), period, jerk: median(items.map((x) => x.P.meanJerk)),
        reps: items.map((x) => x.A.reps), cycles: items.flatMap((x) => x.A.cycles),
      };
    }
    return out;
  }

  // ======================================================================================
  // Scoring
  // ======================================================================================
  function score(rec, moveId, refs) {
    const move = MOVE[moveId], ref = refs[moveId] || null, W = CONFIG.WEIGHTS;
    const P = preprocess(rec);
    const res = { move: moveId, hasRef: !!ref, notes: [], parts: {}, P };
    if (!P.ok) { res.total = 0; res.moved = false; res.notes.push("recording too short"); return res; }
    const refPeriod = ref ? ref.period : move.expect.period;
    const A = analyze(P, move, refPeriod);
    res.A = A;

    // 1. Activity check
    res.energy = { rotSpeed: P.rotSpeed, linRms: P.linRms };
    res.moved = P.rotSpeed >= CONFIG.ACTIVITY_MIN_ROT_DPS || P.linRms >= CONFIG.ACTIVITY_MIN_LIN;
    res.looksLike = looksLike(P, refs);
    if (!res.moved) { res.total = 0; res.notes.push("didn't move"); res.looksLike.unshift({ move: "still", dist: 0 }); return res; }

    // 2. Pattern match
    if (ref) {
      const d = patternDistance(A.cycles, ref.cycles);
      res.parts.pattern = d == null
        ? { score: 0, dist: null, why: A.reps ? "reps cut off at the edges" : "no reps found" }
        : { score: clamp01(1 - Math.max(0, d - ref.selfDist) / CONFIG.PATTERN_D0), dist: d, self: ref.selfDist, cycles: A.cycles.length, refCycles: ref.cycles.length };
    } else res.parts.pattern = { score: null, why: "no references yet" };

    // 3. Range
    const refRange = ref ? ref.range : move.expect.range;
    res.parts.range = { score: clamp01(A.range / (CONFIG.RANGE_FULL_AT * refRange)), amp: A.range, ref: refRange, fromRef: !!ref,
      unit: move.signal === "lift" ? " m/s" : "°" };

    // 4. Rhythm: steadiness (1 - CV of rep intervals) and tempo vs the reference period
    if (move.rhythm === false) res.parts.rhythm = { score: null, why: "single movement" };
    else {
      const steady = A.cv == null ? null : clamp01(1 - A.cv);
      const tempo = A.period && refPeriod ? clamp01(1 - Math.abs(Math.log(A.period / refPeriod)) / Math.log(CONFIG.TEMPO_ZERO_RATIO)) : null;
      const avail = [steady, tempo].filter((x) => x != null);
      res.parts.rhythm = { score: avail.length ? mean(avail) : 0, reps: A.reps, period: A.period, steady, tempo, refPeriod,
        why: avail.length ? "" : "fewer than 2 reps" };
    }

    // 5. Smoothness: mean jerk against the reference (lower is better)
    res.parts.smoothness = ref
      ? { score: clamp01((CONFIG.SMOOTH_TOL * ref.jerk) / P.meanJerk), jerk: P.meanJerk, ref: ref.jerk }
      : { score: null, jerk: P.meanJerk, why: "no references yet" };

    // Final: weighted sum of the parts that could be computed, renormalised
    let sum = 0, wsum = 0;
    for (const k of Object.keys(W)) { const p = res.parts[k]; if (p && p.score != null) { sum += W[k] * p.score; wsum += W[k]; } }
    res.total = wsum ? Math.round((sum / wsum) * 100) : 0;
    if (!ref) res.notes.push("no references for this move: range uses the expected value, pattern and smoothness are skipped");
    return res;
  }

  // Which move's references does this recording look most like? (each move judged with its own main signal)
  function looksLike(P, refs) {
    const out = [];
    for (const move of MOVES) {
      const ref = refs[move.id]; if (!ref) continue;
      const A = analyze(P, move, ref.period);
      const d = patternDistance(A.cycles, ref.cycles);
      if (d != null) out.push({ move: move.id, dist: d, excess: d - ref.selfDist });
    }
    return out.sort((a, b) => (CONFIG.LOOKS_BY_EXCESS ? a.excess - b.excess : a.dist - b.dist));
  }

  // Trainer quality check for a new reference take, against the takes already kept for that move.
  // -> { checks: [{ name, ok, text }], verdict: "good" | "check" | "redo", A, P }
  function checkReference(rec, moveId, others) {
    const move = MOVE[moveId], P = preprocess(rec), checks = [];
    if (!P.ok) return { verdict: "redo", checks: [{ name: "Recording", ok: false, text: "too short" }], P };
    const moved = P.rotSpeed >= CONFIG.ACTIVITY_MIN_ROT_DPS || P.linRms >= CONFIG.ACTIVITY_MIN_LIN;
    checks.push({ name: "Moved", ok: moved, text: moved ? `rotation ${P.rotSpeed.toFixed(0)} °/s` : "hardly any motion" });
    const prev = others.length ? buildReferences(others.map((r) => ({ ...r, kind: "reference", move: moveId })))[moveId] : null;
    const A = analyze(P, move, prev ? prev.period : move.expect.period);
    const wantReps = move.rhythm === false ? 1 : 2;
    checks.push({ name: "Reps", ok: A.reps >= wantReps, text: `${A.reps} found${A.reps < wantReps ? `, need at least ${wantReps} in ${CONFIG.DURATION_S} s` : ""}` });
    const unit = move.signal === "lift" ? " m/s" : "°", d = move.signal === "lift" ? 2 : 0;
    if (prev) {
      const rr = A.range / prev.range;
      checks.push({ name: "Range", ok: rr > 0.7 && rr < 1.4, text: `${A.range.toFixed(d)}${unit} vs ${prev.range.toFixed(d)}${unit} in your other takes` });
      if (A.period && prev.period) { const pr = A.period / prev.period; checks.push({ name: "Tempo", ok: pr > 0.7 && pr < 1.4, text: `${A.period.toFixed(1)} s per rep vs ${prev.period.toFixed(1)} s` }); }
      const dist = patternDistance(A.cycles, prev.cycles);
      const sim = dist == null ? 0 : clamp01(1 - dist / CONFIG.PATTERN_D0);
      checks.push({ name: "Same shape", ok: sim >= 0.5, text: dist == null ? "no full cycles to compare" : `${Math.round(sim * 100)}% match with your other takes` });
    } else checks.push({ name: "Range", ok: true, text: `${A.range.toFixed(d)}${unit} (first take sets the bar)` });
    const bad = checks.filter((c) => !c.ok).length;
    const verdict = !moved || A.reps < wantReps ? "redo" : bad ? "check" : "good";
    return { verdict, checks, A, P };
  }

  // ======================================================================================
  // Reference files: everything in references/. On GitHub Pages the folder is listed through the GitHub API and the
  // files are read straight from the repo, so a file uploaded to references/ counts at once (no index edit, no
  // deploy wait). references/index.json (kept up to date by a GitHub Action) is the fallback, e.g. when the API's
  // hourly limit is used up or the page is opened locally.
  // -> [{ name, url }]
  // ======================================================================================
  async function referenceFiles(base = "") {
    const out = new Map();
    const m = typeof location !== "undefined" && location.hostname.match(/^([\w-]+)\.github\.io$/);
    if (m) {
      const repo = location.pathname.split("/").filter(Boolean)[0];
      try {
        const list = await (await fetch(`https://api.github.com/repos/${m[1]}/${repo}/contents/references`, { cache: "no-store" })).json();
        if (Array.isArray(list)) for (const x of list) if (/\.json$/i.test(x.name) && x.name !== "index.json") out.set(x.name, x.download_url);
      } catch {}
    }
    try {
      const idx = await (await fetch(base + "references/index.json", { cache: "no-store" })).json();
      for (const f of idx.files || []) if (!out.has(f)) out.set(f, base + "references/" + f);
    } catch {}
    return [...out].map(([name, url]) => ({ name, url }));
  }
  // Load every reference recording from those files (duplicates by id dropped)
  async function loadReferenceFiles(base = "") {
    const files = await referenceFiles(base), seen = new Set(), recs = [];
    for (const f of files) {
      try {
        const d = await (await fetch(f.url, { cache: "no-store" })).json();
        for (const r of Array.isArray(d) ? d : d.recordings || []) if (r && r.kind === "reference" && !seen.has(r.id)) { seen.add(r.id); recs.push({ ...r, file: f.name }); }
      } catch (e) { if (typeof console !== "undefined") console.warn("reference file failed", f.name, e); }
    }
    return { files, recs };
  }

  const api = { CONFIG, MOVES, MOVE, VARIANTS, kindOf, resample, preprocess, mainSignal, findPeaks, analyze, dtw, patternDistance,
    buildReferences, score, looksLike, checkReference, gravitySign, referenceFiles, loadReferenceFiles, lowpass, median, quantile };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.StretchCore = api;
})(typeof self !== "undefined" ? self : this);

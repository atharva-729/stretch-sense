// Synthetic phone-motion recordings, ONLY for testing the pipeline (tests/test.html and lab.html?sim).
// They are idealised (pure rotations plus noise). Real findings must come from real phone recordings.
(function (root) {
  "use strict";
  const RAD = Math.PI / 180;
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  // Rodrigues rotation of v about unit axis k by angle a (rad)
  function rot(v, k, a) {
    const c = Math.cos(a), s = Math.sin(a), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    const x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * d * (1 - c));
  }
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

  // Each move: base gravity (phone frame, m/s²) and a list of [axis, angle(t) in degrees] rotations
  function spec(move, A, P) {
    const w = (2 * Math.PI) / P;
    switch (move) {
      case "overhead_reach": return { g0: [0, 9.81, 0], rots: [[X, (t) => (A / 2) * (1 - Math.cos(w * t))]] };
      case "shoulder_roll_hand": return { g0: [0, 9.81, 0], rots: [[X, (t) => (A / 2) * Math.sin(w * t)], [Z, (t) => (A / 2) * Math.cos(w * t)]] };
      case "elbow_circles": return { g0: [0, 6.9, 6.9], rots: [[X, (t) => (A / 2) * Math.sin(w * t)], [Z, (t) => (A / 2) * Math.cos(w * t)]] }; // phone at the shoulder tilts in a cone
      case "torso_twist": return { g0: [0, 6.9, 6.9], rots: [[[0, Math.SQRT1_2, Math.SQRT1_2], (t) => (A / 2) * Math.sin(w * t)]] };
      case "side_bend": return { g0: [0, 9.81, 0], rots: [[Z, (t) => (A / 2) * Math.sin(w * t)]] };
      case "arm_circles": return A >= 300 ? { g0: [0, 9.81, 0], rots: [[X, (t) => (360 * t) / P]] }
        : { g0: [0, 9.81, 0], rots: [[X, (t) => (A / 4) * Math.sin(w * t)], [Z, (t) => (A / 4) * Math.cos(w * t)]] }; // smaller cone
      case "stand_up": return { g0: [0, 9.81, 0], rots: [[X, (t) => 5 * Math.sin(w * t)]], bump: A / 100 };
    }
  }
  const BASE = { overhead_reach: [160, 4.5], shoulder_roll_hand: [16, 2], elbow_circles: [60, 2.5], torso_twist: [80, 3],
    side_bend: [55, 4], arm_circles: [360, 1.6], stand_up: [100, 4] };

  // -> recording with raw ~60 Hz rows, in the lab's format
  function make(move, variant, seed = 1, durS = 10) {
    const r = rng(seed * 7919 + move.length * 31 + variant.length);
    let [A, P] = BASE[move];
    A *= 0.9 + 0.2 * r(); P *= 0.9 + 0.2 * r();
    if (variant === "half_range") A *= 0.5;
    if (variant === "too_fast") P /= 2.2;
    const sp = spec(move, A, P), phase = 0.3 * r();
    const rows = [], dt = 1 / 60;
    let prev = null;
    for (let t = 0; t <= durS; t += dt * (0.9 + 0.2 * r())) {
      let g = sp.g0.slice(), gyro = [0, 0, 0], lin = [0, 0, 0];
      if (variant === "still") { g = [0, 0, 9.81]; }
      else if (variant === "shake") {
        g = rot([0, 6.9, 6.9], X, 6 * RAD * Math.sin(2 * Math.PI * 6 * t + r()));
        const f = 5 + 2 * Math.sin(t);
        lin = [7 * Math.sin(2 * Math.PI * f * t) + gauss(r), 4 * Math.sin(2 * Math.PI * f * t + 1) + gauss(r), 2 * gauss(r)];
        gyro = [200 * Math.sin(2 * Math.PI * f * t), 80 * Math.cos(2 * Math.PI * f * t), 40 * gauss(r)];
      } else {
        const tt = Math.max(0, t - phase);
        for (const [k, ang] of sp.rots) {
          g = rot(g, k, ang(tt) * RAD);
          const dA = (ang(tt + 0.005) - ang(tt - 0.005)) / 0.01; // deg/s
          gyro = gyro.map((v, i) => v + k[i] * dA);
        }
        const speed = Math.hypot(...gyro) * RAD; // rad/s; arm ~0.6 m -> centripetal-ish wobble
        const jitter = variant === "too_fast" ? 0.6 : 0.12;
        lin = [0.6 * speed * speed * 0.3 + jitter * gauss(r), jitter * gauss(r), jitter * gauss(r)];
        if (sp.bump) { // repeated stand up (up then brake) and sit down (down then brake), one cycle per P seconds
          const ph = (tt % P) / P, pulse = (c) => Math.exp(-(((ph - c) * P) ** 2) / 0.08);
          const b = 3 * (pulse(0.1) - pulse(0.25) - pulse(0.6) + pulse(0.75)); lin = lin.map((v, i) => v + (sp.g0[i] / 9.81) * b * sp.bump); gyro = gyro.map((v) => v * 0.2); }
      }
      const gi = g.map((v, i) => v + lin[i] + 0.03 * gauss(r));
      const ro = gyro.map((v) => v + 0.3 * gauss(r));
      rows.push([Math.round(t * 1000 * 10) / 10, ...gi, ...lin, ...ro, null, null, null]); // no orientation angles
      prev = g;
    }
    return { id: `sim-${move}-${variant}-${seed}`, move, variant, kind: variant === "good" ? "attempt" : "fake", t: new Date(0).toISOString(), ua: "synthetic", sim: true, samples: rows };
  }
  const api = { make, BASE };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Synth = api;
})(typeof self !== "undefined" ? self : this);

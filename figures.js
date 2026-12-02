// Stick-figure animations of each move, drawn on a canvas. No images or videos.
// Mirror view (like an instructor facing you): the phone hand is on the right of the screen. Do what you see.
// Usage: const stop = StickFigure.play(canvas, "overhead_reach");  ...  stop();
(function (root) {
  "use strict";
  const RAD = Math.PI / 180;
  const ease = (p) => (1 - Math.cos(2 * Math.PI * p)) / 2;          // 0 -> 1 -> 0 over one cycle
  const swing = (p) => Math.sin(2 * Math.PI * p);                   // 0 -> 1 -> 0 -> -1 -> 0
  const PERIOD = { overhead_reach: 4, elbow_circles: 2.5, torso_twist: 3, side_bend: 4, arm_circles: 1.6, stand_up: 4 };

  // Front-view pose. Units: torso is 50 long. Angles of arms are from straight down, positive = outwards/up.
  // Returns points to draw.
  function frontPose({ lean = 0, shoulderDx = 0, shoulderDy = 0, width = 1, armL = 10, armR = 10, elbowL = 0, elbowR = 0, handR = null, handL = null }) {
    const hip = [0, 0];
    const up = [Math.sin(lean * RAD), -Math.cos(lean * RAD)], side = [Math.cos(lean * RAD), Math.sin(lean * RAD)];
    const at = (o, a, b) => [o[0] + up[0] * a + side[0] * b, o[1] + up[1] * a + side[1] * b];
    const neck = at(hip, 50, 0), head = at(hip, 63, 0);
    const shR = at(neck, -4 + shoulderDy, 18 * width + shoulderDx), shL = at(neck, -4 + shoulderDy, -18 * width + shoulderDx);
    const limb = (sh, ang, bend, dir) => { // ang from "down", measured outwards (dir = +1 right, -1 left), in the body's frame
      const a1 = (ang * dir - lean) * RAD, el = [sh[0] + Math.sin(a1) * 28, sh[1] + Math.cos(a1) * 28];
      const a2 = a1 + bend * dir * RAD; return [el, [el[0] + Math.sin(a2) * 26, el[1] + Math.cos(a2) * 26]];
    };
    const [elR, hR] = handR ? [[(shR[0] + handR[0]) / 2 + 8, (shR[1] + handR[1]) / 2 + 8], handR] : limb(shR, armR, elbowR, 1);
    const [elL, hL] = handL ? [[(shL[0] + handL[0]) / 2 - 8, (shL[1] + handL[1]) / 2 + 8], handL] : limb(shL, armL, elbowL, -1);
    return { head, neck, hip, shR, shL, elR, elL, hR, hL, legs: [[[-9, 0], [-12, 38], [-13, 76]], [[9, 0], [12, 38], [13, 76]]], phone: hR };
  }

  function pose(move, p) {
    switch (move) {
      case "overhead_reach": { const a = 8 + 167 * ease(p); return frontPose({ armR: a, elbowR: a > 60 ? 0 : 6 }); }
      case "elbow_circles": {
        const th = 2 * Math.PI * p;
        return { ...frontPose({ shoulderDx: 0, shoulderDy: -4 * Math.sin(th), width: 1 + 0.06 * Math.cos(th), handR: [10, -40 - 4 * Math.sin(th)] }), roll: th };
      }
      case "torso_twist": { const t = swing(p); return { ...frontPose({ width: 0.55 + 0.45 * Math.cos(t * 1.1), shoulderDx: 10 * t, handR: [8 + 14 * t, -32], handL: [-2 + 14 * t, -32] }), twist: t }; }
      case "side_bend": { const l = 28 * swing(p); return frontPose({ lean: l, armR: 172, elbowR: -10, armL: 12, elbowL: 10 }); }
      case "arm_circles": { return frontPose({ armR: 360 * p + 20 }); }
      default: return null;
    }
  }

  // stand_up: side view, chair on the left, facing right. 0 = sitting, 1 = standing. Legs are 38 + 38 long.
  function sidePose(p) {
    const s = ease(p), mix = (a, b) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
    const hip = mix([-14, 38], [4, 0]), knee = mix([24, 38], [8, 38]), ankle = [22, 76];
    const lean = 12 + 30 * Math.sin(Math.PI * s) - 12 * s;   // lean forward while rising
    const neck = [hip[0] + Math.sin(lean * RAD) * 50, hip[1] - Math.cos(lean * RAD) * 50];
    const head = [hip[0] + Math.sin(lean * RAD) * 63, hip[1] - Math.cos(lean * RAD) * 63];
    return { hip, knee, ankle, neck, head, el: [neck[0] + 12, neck[1] + 24], hand: [neck[0] + 32, neck[1] + 20] };
  }

  function draw(g, W, H, move, p, opts) {
    g.clearRect(0, 0, W, H);
    const sc = Math.min(W, H) / 190, cx = W / 2, cy = H * 0.52;
    const X = (pt) => cx + pt[0] * sc, Y = (pt) => cy + pt[1] * sc;
    g.lineCap = "round"; g.lineJoin = "round";
    const line = (pts, color, w = 5) => { g.strokeStyle = color; g.lineWidth = w * sc; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q)))); g.stroke(); };
    const ink = opts.ink || "#eef0f6", accent = opts.accent || "#5aa8ff", dim = "#444a5c";
    const phone = (pt, ang = 0) => { g.save(); g.translate(X(pt), Y(pt)); g.rotate(ang); g.fillStyle = accent; g.fillRect(-5 * sc, -9 * sc, 10 * sc, 18 * sc); g.restore(); };
    // floor
    g.strokeStyle = dim; g.lineWidth = 2 * sc; g.beginPath(); g.moveTo(X([-80, 77]), Y([0, 77])); g.lineTo(X([80, 77]), Y([0, 77])); g.stroke();
    if (move === "stand_up") {
      const q = sidePose(p);
      line([[-44, 40], [-6, 40]], dim, 4); line([[-42, 40], [-42, 77]], dim, 4); line([[-8, 40], [-8, 77]], dim, 4); line([[-44, 40], [-48, -4]], dim, 4); // chair
      line([q.hip, q.knee, q.ankle, [q.ankle[0] + 10, 77]], ink);
      line([q.hip, q.neck], ink, 6); line([q.neck, q.el, q.hand], accent);
      g.fillStyle = ink; g.beginPath(); g.arc(X(q.head), Y(q.head), 10 * sc, 0, 7); g.fill();
      phone(q.hand, 0.3);
      return;
    }
    const q = pose(move, p); if (!q) return;
    for (const leg of q.legs) line(leg.map((pt) => [pt[0] + q.hip[0], pt[1] + q.hip[1]]), ink);
    line([q.hip, q.neck], ink, 6);
    line([q.shL, q.shR], ink, 5);
    line([q.shL, q.elL, q.hL], ink);
    line([q.shR, q.elR, q.hR], accent);
    g.fillStyle = ink; g.beginPath(); g.arc(X(q.head), Y(q.head), 10 * sc, 0, 7); g.fill();
    phone(q.phone, Math.atan2(q.hR[0] - q.elR[0], q.elR[1] - q.hR[1]) + Math.PI);
    // hints: rolling shoulders get a little circle, twists a curved arrow
    g.strokeStyle = accent; g.lineWidth = 2 * sc;
    if (q.roll != null) { g.beginPath(); g.arc(X(q.shL), Y(q.shL) - 12 * sc, 6 * sc, q.roll, q.roll + 4.5); g.stroke(); g.beginPath(); g.arc(X(q.shR), Y(q.shR) - 12 * sc, 6 * sc, q.roll, q.roll + 4.5); g.stroke(); }
    if (q.twist != null) { g.beginPath(); g.ellipse(X([0, -42]), Y([0, -42]), 34 * sc, 8 * sc, 0, Math.PI * 0.1, Math.PI * 0.9 + 0); g.stroke();
      const tip = q.twist > 0 ? [-31, -38] : [31, -38]; g.beginPath(); g.arc(X(tip), Y(tip), 3 * sc, 0, 7); g.fillStyle = accent; g.fill(); }
  }

  // Start a looping animation; returns a stop function. Canvas is sized to its CSS box.
  function play(canvas, move, opts = {}) {
    const dpr = root.devicePixelRatio || 1, W = canvas.clientWidth || 160, H = canvas.clientHeight || 160;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const T = (PERIOD[move] || 3) * 1000, t0 = performance.now();
    let raf = 0, alive = true;
    const tick = () => { if (!alive) return; draw(g, W, H, move, ((performance.now() - t0) % T) / T, opts); raf = requestAnimationFrame(tick); };
    tick();
    return () => { alive = false; cancelAnimationFrame(raf); };
  }

  // Real stock video for the moves that a 2D figure can't show well (Pexels, see CREDITS.md). Others use the figure.
  const VIDEO = { overhead_reach: "media/moves/overhead_reach.mp4", elbow_circles: "media/moves/elbow_circles.mp4",
    side_bend: "media/moves/side_bend.mp4", arm_circles: "media/moves/arm_circles.mp4" };
  // Show the guide for a move inside a box (a div): looping silent video, or the stick figure. Returns a stop function.
  function guide(box, move) {
    box.innerHTML = "";
    if (!move) return () => {};
    if (VIDEO[move]) {
      const v = document.createElement("video");
      v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
      v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("preload", "auto");
      v.src = (root.STRETCH_BASE || "") + VIDEO[move]; box.appendChild(v);
      const p = v.play(); if (p && p.catch) p.catch(() => {});
      return () => { try { v.pause(); } catch {} box.innerHTML = ""; };
    }
    const c = document.createElement("canvas"); box.appendChild(c);
    const stop = play(c, move);
    return () => { stop(); box.innerHTML = ""; };
  }

  root.StickFigure = { play, draw, guide, PERIOD, VIDEO };
})(typeof window !== "undefined" ? window : globalThis);

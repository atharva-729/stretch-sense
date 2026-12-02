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
    if (move === "seated_reach") { const c = document.createElement("canvas"); c.style.aspectRatio = "1"; box.appendChild(c); const stop = playSeated(c); return () => { stop(); box.innerHTML = ""; }; }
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

  // ---------------- Seated overhead reach (the demo) ----------------
  // Front view, mirror view (copy what you see): the phone arm is on the RIGHT of the screen and holds a phone.
  // angle: 0 = arm resting down by the side, 90 = out to the side at shoulder height, 180 = straight up.
  // opts.target: draw a faint dashed arm at the target angle; opts.label: show "phone in RIGHT hand".
  // How the phone is held: opts.upright = the WRONG way (phone stays upright whatever the arm does); opts.markTop = the
  // top end of the phone in yellow; opts.ray = a dashed arrow showing where the top of the phone points; opts.bigPhone.
  function drawSeated(g, W, H, angle, opts = {}) {
    g.clearRect(0, 0, W, H);
    const sc = Math.min(W / 200, H / 225), cx = W / 2, cy = H * 0.55;
    const X = (p) => cx + p[0] * sc, Y = (p) => cy + p[1] * sc;
    const ink = "#eef0f6", accent = "#5aa8ff", dim = "#444a5c", ok = "#3dd6a3";
    g.lineCap = "round"; g.lineJoin = "round";
    const line = (pts, color, w = 5, dash) => { g.setLineDash(dash || []); g.strokeStyle = color; g.lineWidth = w * sc; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q)))); g.stroke(); g.setLineDash([]); };
    // chair + floor
    line([[-34, 4], [34, 4]], dim, 5); line([[-30, 4], [-30, 52]], dim, 4); line([[30, 4], [30, 52]], dim, 4);
    line([[-34, 4], [-34, -46]], dim, 4); line([[-90, 53], [90, 53]], dim, 2);
    // body: hips on the seat, thighs towards you (short), shins down
    const hip = [0, 0], neck = [0, -52], head = [0, -66];
    line([[-10, 0], [-16, 10], [-17, 50], [-24, 52]], ink); line([[10, 0], [16, 10], [17, 50], [24, 52]], ink);
    line([hip, neck], ink, 6);
    const shL = [-19, -48], shR = [19, -48];
    line([shL, shR], ink, 5);
    line([shL, [-26, -22], [-14, 2]], ink);               // left hand resting on the thigh
    const arm = (a) => { const r = (a * Math.PI) / 180; const el = [shR[0] + Math.sin(r) * 30, shR[1] + Math.cos(r) * 30]; return [el, [el[0] + Math.sin(r) * 27, el[1] + Math.cos(r) * 27]]; };
    if (opts.target != null) { const [te, th] = arm(opts.target); line([shR, te, th], ok, 3, [5 * sc, 5 * sc]); }
    const [el, hand] = arm(Math.max(0, Math.min(185, angle)));
    line([shR, el, hand], accent, 6);
    g.fillStyle = ink; g.beginPath(); g.arc(X(head), Y(head), 11 * sc, 0, 7); g.fill();
    // the phone, held in the right hand
    // held right, the top of the phone points along the arm (where the fingers point); held upright it never turns
    const k = opts.bigPhone ? 1.6 : 1, rot = opts.upright ? 0 : -(Math.max(0, Math.min(185, angle)) * Math.PI) / 180 + Math.PI;
    g.save(); g.translate(X(hand), Y(hand)); g.rotate(rot);
    g.fillStyle = opts.upright ? "#ff5a6a" : accent; g.fillRect(-6 * k * sc, -11 * k * sc, 12 * k * sc, 22 * k * sc);
    g.fillStyle = "#14151a"; g.fillRect(-4 * k * sc, -8 * k * sc, 8 * k * sc, 15 * k * sc);
    if (opts.markTop) { g.fillStyle = "#ffc23d"; g.fillRect(-6 * k * sc, -11 * k * sc, 12 * k * sc, 4 * k * sc); }
    g.restore();
    if (opts.ray) { // dashed arrow out of the top of the phone
      const d = [Math.sin(rot), -Math.cos(rot)], h = [X(hand), Y(hand)], a0 = 13 * k * sc, L = 30 * sc;
      const p1 = [h[0] + d[0] * a0, h[1] + d[1] * a0], p2 = [h[0] + d[0] * (a0 + L), h[1] + d[1] * (a0 + L)];
      g.strokeStyle = "#ffc23d"; g.lineWidth = 2.5 * sc; g.setLineDash([4 * sc, 4 * sc]); g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke(); g.setLineDash([]);
      const n = [-d[1], d[0]], s5 = 6 * sc; g.fillStyle = "#ffc23d"; g.beginPath(); g.moveTo(p2[0] + d[0] * s5, p2[1] + d[1] * s5);
      g.lineTo(p2[0] + n[0] * s5, p2[1] + n[1] * s5); g.lineTo(p2[0] - n[0] * s5, p2[1] - n[1] * s5); g.closePath(); g.fill();
    }
    if (opts.label) {
      g.font = `600 ${Math.round(12 * sc)}px -apple-system, system-ui, sans-serif`; g.fillStyle = "#ffc23d"; g.textAlign = "center";
      g.fillText("phone in your RIGHT hand", cx, Y([0, 70]));
    }
  }
  // Looping guide animation: rest 0.8 s, up 3 s, hold 0.6 s, down 3 s
  function playSeated(canvas, opts = {}) {
    const dpr = root.devicePixelRatio || 1, W = canvas.clientWidth || 220, H = canvas.clientHeight || 220;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t0 = performance.now(); let raf = 0, alive = true;
    const curve = (t) => { const T = t % 7.4; if (T < 0.8) return 0; if (T < 3.8) return 170 * ease((T - 0.8) / 6); if (T < 4.4) return 170; return 170 * ease(0.5 + (T - 4.4) / 6); };
    const tick = () => { if (!alive) return; drawSeated(g, W, H, curve((performance.now() - t0) / 1000), { label: true, markTop: true, ray: true, ...opts }); raf = requestAnimationFrame(tick); };
    tick();
    return () => { alive = false; cancelAnimationFrame(raf); };
  }
  // A canvas that shows the arm at whatever angle you give it (the live "this is you" view)
  function liveSeated(canvas) {
    const dpr = root.devicePixelRatio || 1, W = canvas.clientWidth || 220, H = canvas.clientHeight || 220;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return (angle, target) => drawSeated(g, W, H, angle, { target, label: false, markTop: true });
  }
  // How to hold the phone, animated: good = the phone tilts with the arm (✓), else it stays upright (✗)
  const gripDemo = (canvas, good) => playSeated(canvas, { label: false, bigPhone: true, upright: !good });

  root.StickFigure = { play, draw, guide, PERIOD, VIDEO, drawSeated, playSeated, liveSeated, gripDemo };
})(typeof window !== "undefined" ? window : globalThis);

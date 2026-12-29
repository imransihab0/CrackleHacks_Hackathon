/* Leaflight — procedural canvas renderer.
 * Everything the viewer sees is derived from simulated state: stem height from
 * stem mass, leaf size from leaf area per leaf, root reach from root mass,
 * colour from health, droop from water stress. */
(function () {
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
  const rgb = (c, a) => a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const YELLOW = [200, 182, 74];
  const BROWN = [126, 84, 46];
  const DEAD = [120, 96, 70];

  function foliage(sp, rec, extraAge) {
    let c = sp.leaf.slice();
    c = mix(c, YELLOW, clamp((1 - rec.health) * 0.9 + (extraAge || 0), 0, 1));
    c = mix(c, BROWN, clamp(rec.scorch * 0.8, 0, 0.85));
    if (rec.dead) c = DEAD;
    return c;
  }

  /* ---------- roots (generated once per species, revealed as they grow) ---------- */
  const rootCache = {};
  function rootsFor(sp) {
    if (rootCache[sp.key]) return rootCache[sp.key];
    const r = mulberry32(sp.key.length * 977 + 13);
    const segs = [];
    function grow(x, y, ang, len, gen, path, width) {
      const steps = 6;
      let px = x, py = y, a = ang;
      for (let s = 0; s < steps; s++) {
        a += (r() - 0.5) * 0.35;
        // Gravitropism: roots bend back toward straight down.
        a = lerp(a, Math.PI / 2, sp.key === 'opuntia' ? 0.02 : 0.08);
        const l = len / steps;
        const nx = px + Math.cos(a) * l, ny = py + Math.sin(a) * l;
        path += l;
        segs.push({ x1: px, y1: py, x2: nx, y2: ny, gen, path, w: width * (1 - s / steps * 0.5) });
        if (gen < 3 && r() < (gen === 0 ? 0.75 : 0.45)) {
          const side = r() < 0.5 ? -1 : 1;
          grow(nx, ny, a + side * (0.7 + r() * 0.7), len * (0.35 + r() * 0.25), gen + 1, path, width * 0.55);
        }
        px = nx; py = ny;
      }
    }
    if (sp.key === 'sunflower') {
      grow(0, 0, Math.PI / 2, 1.0, 0, 0, 3.2);           // taproot
    } else if (sp.key === 'maize') {
      for (let i = 0; i < 7; i++) grow(0, 0, Math.PI / 2 + (i - 3) * 0.28, 0.85, 0, 0, 2.0); // fibrous
    } else if (sp.key === 'opuntia') {
      for (let i = 0; i < 6; i++) grow(0, 0, Math.PI / 2 + (i < 3 ? -1 : 1) * (0.9 + (i % 3) * 0.25), 0.9, 1, 0, 1.6); // shallow, wide
    } else {
      for (let i = 0; i < 9; i++) grow(0, 0, Math.PI / 2 + (i - 4) * 0.22, 0.8, 1, 0, 1.2);
    }
    let maxPath = 0, maxDepth = 0;
    for (const s of segs) { maxPath = Math.max(maxPath, s.path); maxDepth = Math.max(maxDepth, s.y2); }
    for (const s of segs) s.birth = s.path / maxPath;
    rootCache[sp.key] = { segs, maxDepth };
    return rootCache[sp.key];
  }

  function drawRoots(ctx, sp, rec, cx, groundY, pxPerM) {
    const R = rootsFor(sp);
    const frac = clamp((rec.rootDepth - 0.05) / sp.maxRoot, 0.02, 1);
    const scale = (sp.maxRoot / R.maxDepth) * pxPerM;
    ctx.lineCap = 'round';
    const col = rec.dead ? [150, 120, 90] : mix([238, 226, 196], [200, 170, 120], clamp(1 - rec.health, 0, 1));
    for (const s of R.segs) {
      if (s.birth > frac) continue;
      ctx.strokeStyle = rgb(col, 0.55 + 0.35 * (1 - s.gen / 4));
      ctx.lineWidth = Math.max(0.6, s.w * (0.5 + 0.5 * frac));
      ctx.beginPath();
      ctx.moveTo(cx + s.x1 * scale, groundY + s.y1 * scale);
      ctx.lineTo(cx + s.x2 * scale, groundY + s.y2 * scale);
      ctx.stroke();
    }
  }

  /* ---------- leaf shapes ---------- */
  function leafPath(ctx, len, wid, shape) {
    ctx.beginPath();
    if (shape === 'heart') {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.15, -wid * 0.9, len * 0.75, -wid * 0.7, len, 0);
      ctx.bezierCurveTo(len * 0.75, wid * 0.7, len * 0.15, wid * 0.9, 0, 0);
    } else {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
      ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
    }
    ctx.closePath();
  }

  function drawLeaf(ctx, x, y, ang, len, wid, col, shape) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    leafPath(ctx, len, wid, shape);
    const g = ctx.createLinearGradient(0, -wid, 0, wid);
    g.addColorStop(0, rgb(mix(col, [255, 255, 220], 0.18)));
    g.addColorStop(1, rgb(mix(col, [0, 30, 0], 0.25)));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgb(mix(col, [20, 40, 10], 0.45), 0.7);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // midrib
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.92, 0);
    ctx.strokeStyle = rgb(mix(col, [255, 255, 230], 0.35), 0.7);
    ctx.lineWidth = Math.max(0.5, wid * 0.08);
    ctx.stroke();
    ctx.restore();
  }

  /* Build a bending stem as a polyline: base → top, bending under wilt. */
  function stemPoints(cx, groundY, hPx, wilt, sway, n) {
    const pts = [[cx, groundY]];
    let x = cx, y = groundY, a = -Math.PI / 2;
    const seg = hPx / n;
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      a = -Math.PI / 2 + sway * f + wilt * 1.25 * f * f * f;
      x += Math.cos(a) * seg; y += Math.sin(a) * seg;
      pts.push([x, y, a]);
    }
    pts[0][2] = -Math.PI / 2;
    return pts;
  }

  function strokeStem(ctx, pts, w0, w1, col) {
    for (let i = 1; i < pts.length; i++) {
      const f = i / pts.length;
      ctx.strokeStyle = rgb(col);
      ctx.lineWidth = lerp(w0, w1, f);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
  }

  
  /* Filled, tapered blade along a quadratic curve (maize leaves, fern pinnae). */
  function blade(ctx, x0, y0, cx, cy, x1, y1, W, col, taperPow) {
    const N = 16, L = [], R = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      const px = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const py = u * u * y0 + 2 * u * t * cy + t * t * y1;
      const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx);
      const dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
      const d = Math.hypot(dx, dy) || 1;
      const w = W * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15)), taperPow || 0.7) * (1 - t * 0.6);
      L.push([px - dy / d * w, py + dx / d * w]);
      R.push([px + dy / d * w, py - dx / d * w]);
    }
    ctx.beginPath();
    ctx.moveTo(L[0][0], L[0][1]);
    for (const p of L) ctx.lineTo(p[0], p[1]);
    for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath();
    ctx.fillStyle = rgb(col); ctx.fill();
    ctx.strokeStyle = rgb(mix(col, [20, 50, 10], 0.45), 0.55); ctx.lineWidth = 0.7; ctx.stroke();
    // midrib
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = rgb(mix(col, [255, 255, 220], 0.35), 0.6); ctx.lineWidth = Math.max(0.5, W * 0.15); ctx.stroke();
  }

  /* ---------- species ---------- */
  function drawSunflower(ctx, sp, rec, cx, gy, ppc, t) {
    const hPx = Math.max(4, rec.height * ppc);
    const sway = Math.sin(t * 1.1) * 0.035;
    const pts = stemPoints(cx, gy, hPx, rec.wilt, sway, 24);
    const stemCol = rec.dead ? DEAD : mix([96, 132, 58], YELLOW, (1 - rec.health) * 0.5);
    const w0 = clamp(1.5 + Math.sqrt(rec.stem) * 0.9, 1.5, 13);
    strokeStem(ctx, pts, w0, w0 * 0.45, stemCol);

    const n = clamp(rec.nodes, 2, 14);
    const sizeCm = Math.sqrt(Math.max(0, rec.leaf * sp.sla / n)) * 100;
    for (let j = 0; j < n; j++) {
      const f = (j + 1) / (n + 0.6);
      const p = pts[Math.round(f * (pts.length - 1))];
      const side = j % 2 ? 1 : -1;
      const youth = j === n - 1 ? 0.45 : j === n - 2 ? 0.7 : 1;
      const age = rec.stage >= 3 ? clamp((1 - f) * 1.2, 0, 1) : clamp((1 - f) * (1 - rec.health) * 1.4, 0, 1);
      const len = Math.max(3, sizeCm * ppc * youth * (0.8 + 0.35 * Math.sin(f * Math.PI)));
      // elevation above horizontal: young top leaves rise, old low ones droop, wilting pulls all down
      const elev = 0.15 + f * 0.45 - (1 - f) * 0.25 - rec.wilt * 1.3 + sway;
      const ang = side < 0 ? Math.PI + elev : -elev;
      const col = foliage(sp, rec, age * 0.6);
      const pl = len * 0.3;
      const px = p[0] + Math.cos(ang) * pl, py = p[1] + Math.sin(ang) * pl;
      ctx.strokeStyle = rgb(stemCol); ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(px, py); ctx.stroke();
      const leafAng = side < 0 ? Math.PI + elev - 0.25 - rec.wilt * 0.4 : -elev + 0.25 + rec.wilt * 0.4;
      drawLeaf(ctx, px, py, leafAng, len, len * 0.42 * (1 - rec.wilt * 0.25), col, 'heart');
    }

    // flower head
    const top = pts[pts.length - 1];
    const ang = top[2];
    const headCm = 4 + 24 * (1 - Math.exp(-rec.repro / 35));
    const r = Math.max(3, headCm * ppc * 0.5);
    ctx.save();
    ctx.translate(top[0], top[1]);
    ctx.rotate(ang + Math.PI / 2);
    if (rec.stage < 2) {
      const br = Math.max(2.5, (2 + rec.thermal / sp.gddFlower * 5) * ppc * 0.5);
      ctx.fillStyle = rgb(foliage(sp, rec));
      for (let k = 0; k < 7; k++) {
        ctx.save(); ctx.rotate((k / 7) * TAU);
        ctx.beginPath(); ctx.ellipse(0, -br * 0.6, br * 0.35, br * 0.7, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    } else {
      const fade = rec.stage >= 3 ? clamp((rec.thermal - sp.gddSeed) / 300, 0, 1) : 0;
      const petal = rec.dead ? DEAD : mix([248, 196, 34], [190, 130, 50], clamp(fade + (1 - rec.health) * 0.5, 0, 1));
      const nP = 21;
      for (let k = 0; k < nP; k++) {
        if (fade > 0.6 && k % 3) continue;
        ctx.save(); ctx.rotate((k / nP) * TAU);
        ctx.beginPath(); ctx.ellipse(0, -r * 1.2, r * 0.2, r * 0.55 * (1 - fade * 0.4), 0, 0, TAU);
        ctx.fillStyle = rgb(petal); ctx.fill();
        ctx.restore();
      }
      const disc = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      disc.addColorStop(0, '#3b2414'); disc.addColorStop(1, fade > 0.3 ? '#2a1a0e' : '#6b3e1c');
      ctx.fillStyle = disc;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, TAU); ctx.fill();
      // seeds in a golden-angle (Fibonacci) spiral
      ctx.fillStyle = 'rgba(255,220,150,0.3)';
      const nS = Math.min(160, Math.floor(r * 5));
      for (let k = 0; k < nS; k++) {
        const rr = Math.sqrt(k / nS) * r * 0.7, th = k * 2.39996;
        ctx.fillRect(Math.cos(th) * rr - 0.5, Math.sin(th) * rr - 0.5, 1.2, 1.2);
      }
    }
    ctx.restore();
  }

  function drawMaize(ctx, sp, rec, cx, gy, ppc, t) {
    const hPx = Math.max(4, rec.height * ppc);
    const sway = Math.sin(t * 0.9) * 0.03;
    const pts = stemPoints(cx, gy, hPx, rec.wilt * 0.4, sway, 20);
    const stemCol = rec.dead ? DEAD : mix([110, 150, 70], YELLOW, (1 - rec.health) * 0.6);
    const w0 = clamp(1.5 + Math.sqrt(rec.stem) * 0.8, 1.5, 11);
    const n = clamp(rec.nodes, 2, 13);
    const area = rec.leaf * sp.sla / n;
    const lenCm = clamp(area / 0.075 * 100, 4, 100);
    const leaves = [];
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / (n + 0.3);
      const p = pts[Math.round(f * (pts.length - 1))];
      const side = j % 2 ? 1 : -1;
      const youth = j === n - 1 ? 0.5 : j === n - 2 ? 0.75 : 1;
      const age = rec.stage >= 3 ? clamp((1 - f) * 1.3, 0, 1) : clamp((1 - f) * (1 - rec.health) * 1.5, 0, 1);
      const L = lenCm * ppc * youth * (0.6 + 0.5 * Math.sin(f * Math.PI * 0.9 + 0.2));
      // Maize rolls its leaves under drought: narrower blades.
      const W = Math.max(1, 4.2 * ppc * (1 - rec.wilt * 0.6));
      const droop = clamp(0.35 + (1 - f) * 0.35 + rec.wilt * 0.6, 0, 1.2);
      const col = foliage(sp, rec, age * 0.7);
      const c1x = p[0] + side * L * 0.22, c1y = p[1] - L * (0.55 - droop * 0.2);
      const tx = p[0] + side * L * (0.62 + droop * 0.15), ty = p[1] - L * (0.35 - droop * 0.75) + sway * L;
      leaves.push([p[0], p[1], c1x, c1y, tx, ty, W, col]);
    }
    strokeStem(ctx, pts, w0, w0 * 0.6, stemCol);
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / (n + 0.3);
      const p = pts[Math.round(f * (pts.length - 1))];
      ctx.fillStyle = rgb(mix(stemCol, [60, 80, 30], 0.35));
      ctx.fillRect(p[0] - w0 * 0.6, p[1] - 1, w0 * 1.2, 2);
    }
    for (const l of leaves) blade(ctx, l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], 0.5);
    const top = pts[pts.length - 1];
    if (rec.stage >= 2) {
      const tc = rec.dead ? DEAD : [214, 184, 112];
      ctx.strokeStyle = rgb(tc); ctx.lineWidth = 1.3; ctx.lineCap = 'round';
      const tl = clamp(22 * ppc, 8, 44);
      ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(top[0], top[1] - tl); ctx.stroke();
      for (let k = 1; k <= 4; k++) for (const s of [-1, 1]) {
        const y = top[1] - tl * (0.25 + k * 0.12);
        ctx.beginPath(); ctx.moveTo(top[0], y);
        ctx.quadraticCurveTo(top[0] + s * tl * 0.3, y - tl * 0.1, top[0] + s * tl * (0.45 - k * 0.05), y + tl * 0.25);
        ctx.stroke();
      }
      const cp = pts[Math.round(pts.length * 0.48)];
      const cobCm = 6 + 16 * (1 - Math.exp(-rec.repro / 60));
      const cl = cobCm * ppc, cw = Math.max(3, cl * 0.24);
      ctx.save(); ctx.translate(cp[0] + w0 * 0.5, cp[1]); ctx.rotate(0.35);
      ctx.fillStyle = rgb(rec.dead ? DEAD : mix([132, 168, 78], [206, 186, 116], rec.stage >= 3 ? 0.75 : 0));
      ctx.beginPath(); ctx.ellipse(cw * 0.7, -cl * 0.5, cw, cl * 0.5, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(40,60,20,0.4)'; ctx.lineWidth = 0.7; ctx.stroke();
      ctx.strokeStyle = '#b5653a'; ctx.lineWidth = 0.9;
      for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.moveTo(cw * 0.7, -cl); ctx.quadraticCurveTo(cw * 0.7 + (k - 3) * 1.5, -cl - 5, cw * 0.7 + (k - 3) * 2.4, -cl - 3); ctx.stroke(); }
      ctx.restore();
    }
  }

  // Hand-tuned branching layout for prickly-pear pads: [parent, angle offset, slot on parent's rim]
  const PADS = [
    [-1, 0, 0], [0, -0.55, -0.7], [0, 0.5, 0.7], [1, -0.3, -0.3], [2, 0.55, 0.5], [1, 0.5, 0.75],
    [3, -0.55, -0.6], [4, 0.15, -0.2], [2, -0.35, -0.6], [5, 0.35, 0.4], [6, 0.35, 0.6],
    [7, -0.55, -0.6], [3, 0.5, 0.7], [8, -0.4, -0.3], [9, -0.3, 0.2], [4, 0.85, 0.8]
  ];

  function drawOpuntia(ctx, sp, rec, cx, gy, ppc, t) {
    const mass = rec.leaf + rec.repro;
    const grown = Math.sqrt(Math.max(0, mass - 25)) * 0.8;
    const nVis = clamp(1 + Math.floor(grown), 1, PADS.length);
    const L0 = clamp(11 + Math.sqrt(mass) * 0.8, 11, 30) * ppc;
    const shrivel = 1 - rec.wilt * 0.35;
    const stressCol = mix(sp.leaf, [146, 92, 130], clamp((1 - rec.health) * 0.9, 0, 0.8)); // cacti blush purple under stress
    const geo = [];
    for (let i = 0; i < nVis; i++) {
      const [parent, off, slot] = PADS[i];
      const youth = i === nVis - 1 && i > 0 ? clamp(grown % 1, 0.35, 1) : 1;
      const L = L0 * (i === 0 ? 1 : 0.85) * youth;
      const W = L * 0.66 * shrivel;
      let ax, ay, ang;
      if (parent < 0) { ax = cx; ay = gy + 2; ang = -Math.PI / 2 + Math.sin(t * 0.6) * 0.01; }
      else {
        const q = geo[parent];
        const along = 0.38 - Math.abs(slot) * 0.12;
        ax = q.cx + Math.cos(q.ang) * q.L * along + Math.cos(q.ang + Math.PI / 2) * q.W * 0.42 * slot;
        ay = q.cy + Math.sin(q.ang) * q.L * along + Math.sin(q.ang + Math.PI / 2) * q.W * 0.42 * slot;
        ang = clamp(q.ang + off, -Math.PI + 0.35, -0.35);
      }
      geo.push({ cx: ax + Math.cos(ang) * L * 0.47, cy: ay + Math.sin(ang) * L * 0.47, ang, L, W });
    }
    geo.forEach((g, i) => {
      const col = rec.dead ? DEAD : mix(i === geo.length - 1 && i ? mix(stressCol, [140, 190, 90], 0.25) : stressCol, BROWN, clamp(rec.scorch * 0.7, 0, 0.7));
      ctx.save(); ctx.translate(g.cx, g.cy); ctx.rotate(g.ang);
      const grad = ctx.createRadialGradient(-g.L * 0.1, -g.W * 0.15, 1, 0, 0, g.L * 0.6);
      grad.addColorStop(0, rgb(mix(col, [255, 255, 220], 0.22)));
      grad.addColorStop(1, rgb(mix(col, [10, 30, 10], 0.3)));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(0, 0, g.L / 2, g.W / 2, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgb(mix(col, [20, 40, 10], 0.5), 0.6); ctx.lineWidth = 0.9; ctx.stroke();
      // areoles with tiny spines
      ctx.strokeStyle = 'rgba(250,240,210,0.8)'; ctx.lineWidth = 0.6;
      for (let a = -3; a <= 3; a++) for (let b = -2; b <= 2; b++) {
        const x = a * g.L * 0.12 + (b % 2 ? g.L * 0.06 : 0), y = b * g.W * 0.18;
        if ((x * x) / (g.L * g.L / 4) + (y * y) / (g.W * g.W / 4) > 0.72) continue;
        ctx.beginPath(); ctx.moveTo(x - 1.2, y - 1.2); ctx.lineTo(x + 1.2, y + 1.2); ctx.moveTo(x + 1.2, y - 1.2); ctx.lineTo(x - 1.2, y + 1.2); ctx.stroke();
      }
      ctx.restore();
    });
    if (rec.stage >= 2 && !rec.dead) {
      const nF = clamp(Math.round(rec.repro / 5), 1, 12);
      const tips = geo.slice(Math.max(0, geo.length - 6));
      for (let k = 0; k < nF; k++) {
        const g = tips[k % tips.length];
        const s = (((k * 0.618) % 1) - 0.5) * 1.4;
        const ex = g.cx + Math.cos(g.ang) * g.L * 0.45 + Math.cos(g.ang + Math.PI / 2) * g.W * 0.45 * s;
        const ey = g.cy + Math.sin(g.ang) * g.L * 0.45 + Math.sin(g.ang + Math.PI / 2) * g.W * 0.45 * s;
        const fr = clamp(2.8 * ppc, 3, 8);
        if (rec.stage >= 3) {
          ctx.fillStyle = '#b0325a';
          ctx.beginPath(); ctx.ellipse(ex, ey, fr * 0.7, fr, g.ang + Math.PI / 2, 0, TAU); ctx.fill();
        } else {
          ctx.fillStyle = '#f2c94c';
          for (let q = 0; q < 6; q++) {
            ctx.beginPath(); ctx.ellipse(ex + Math.cos(q) * fr * 0.5, ey + Math.sin(q) * fr * 0.5 - fr * 0.3, fr * 0.45, fr * 0.7, q, 0, TAU); ctx.fill();
          }
          ctx.fillStyle = '#d98b2b'; ctx.beginPath(); ctx.arc(ex, ey - fr * 0.3, fr * 0.3, 0, TAU); ctx.fill();
        }
      }
    }
  }

  function drawFern(ctx, sp, rec, cx, gy, ppc, t) {
    const n = clamp(rec.nodes, 2, 12);
    const frondPx = Math.max(8, rec.frondLen * ppc);
    const droop = 0.2 + rec.wilt * 1.1;
    // Older fronds sit on the outside of the vase; the newest unfurls in the middle.
    for (let j = 0; j < n; j++) {
      const newest = j === n - 1;
      const rank = (n - 1 - j) / Math.max(1, n - 1);         // 1 = oldest
      const side = j % 2 ? 1 : -1;
      const spread = side * (0.12 + rank * 0.95);              // radians off vertical
      const a0 = -Math.PI / 2 + spread + Math.sin(t * 0.8 + j) * 0.02;
      const unfurl = newest ? clamp((rec.thermal % sp.phyllo) / sp.phyllo, 0.2, 1) : 1;
      const L = frondPx * (newest ? 0.8 : 0.85 + 0.15 * (1 - rank));
      const age = clamp(rank * (rec.stage >= 3 ? 0.7 : 0.25) + (1 - rec.health) * 0.6, 0, 1);
      const col = foliage(sp, rec, age * 0.5);
      const N = 22;
      const visN = Math.max(2, Math.round(N * unfurl));
      const P = [];
      let x = cx, y = gy, a = a0;
      const bend = side * (0.25 + rank * 0.5 + droop * 1.2);
      for (let i = 0; i <= visN; i++) {
        P.push([x, y, a]);
        const f = i / N;
        a = a0 + bend * Math.pow(f, 1.6);
        x += Math.cos(a) * L / N; y += Math.sin(a) * L / N;
      }
      ctx.strokeStyle = rgb(mix(col, [80, 70, 35], 0.4)); ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
      for (let i = 3; i < P.length - 1; i++) {
        const f = i / N;
        const pl = L * 0.2 * Math.sin(Math.PI * Math.pow(f, 0.75)) * (1 - rec.wilt * 0.35);
        if (pl < 1.5) continue;
        for (const s of [-1, 1]) {
          const pa = P[i][2] + s * (1.05 + droop * 0.25) - s * 0.15;
          const ex = P[i][0] + Math.cos(pa) * pl, ey = P[i][1] + Math.sin(pa) * pl;
          const mx = P[i][0] + Math.cos(pa - s * 0.15) * pl * 0.55, my = P[i][1] + Math.sin(pa - s * 0.15) * pl * 0.55;
          blade(ctx, P[i][0], P[i][1], mx, my, ex, ey, Math.max(0.8, pl * 0.16), col, 0.9);
          if (rec.stage >= 2 && i % 2 === 0 && !rec.dead) {
            ctx.fillStyle = 'rgba(122,72,30,0.8)';
            ctx.beginPath(); ctx.arc(P[i][0] + Math.cos(pa) * pl * 0.45, P[i][1] + Math.sin(pa) * pl * 0.45 + 1, 0.9, 0, TAU); ctx.fill();
          }
        }
      }
      if (newest && unfurl < 1) {
        const tip = P[P.length - 1];
        const cr = clamp((1 - unfurl) * L * 0.1, 2, 10);
        ctx.strokeStyle = rgb(mix(col, [150, 180, 90], 0.35)); ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let k = 0; k < 44; k++) {
          const th = tip[2] - Math.PI / 2 * side + k * 0.3 * side, rr = cr * (1 - k / 44);
          const px = tip[0] + Math.cos(th) * rr, py = tip[1] + Math.sin(th) * rr;
          k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.stroke();
      }
    }
  }

  const DRAW = { sunflower: drawSunflower, maize: drawMaize, opuntia: drawOpuntia, fern: drawFern };

  /* ---------- scene ---------- */
  function drawScene(canvas, sp, rec, o) {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t = o.t;
    const gy = Math.round(H * 0.64);
    const cx = W * 0.5;
    const ppc = (gy - (o.mini ? 3 : 34)) / sp.maxH; // px per cm above ground
    const pxPerM = (H - gy - 14) / 1.7;     // px per metre below ground

    // sky
    const sun = clamp(rec.sw / (o.swMax || 25), 0, 1);
    const warm = clamp((o.warming || 0) / 4, 0, 1);
    let top = mix([128, 138, 148], [86, 152, 214], sun);
    let bot = mix([196, 198, 198], [204, 230, 238], sun);
    top = mix(top, [214, 140, 96], warm * 0.45);
    bot = mix(bot, [246, 206, 160], warm * 0.5);
    if (rec.tmin < 0) { top = mix(top, [170, 200, 230], 0.4); bot = mix(bot, [235, 242, 250], 0.5); }
    const sky = ctx.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, rgb(top)); sky.addColorStop(1, rgb(bot));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, gy);

    // sun
    const sx = W * 0.84, sy = H * 0.12, sr = o.mini ? 6 : 12 + sun * 10;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 4);
    glow.addColorStop(0, `rgba(255,240,180,${0.25 + 0.5 * sun})`); glow.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = glow; ctx.fillRect(sx - sr * 4, sy - sr * 4, sr * 8, sr * 8);
    ctx.fillStyle = rgb(mix([240, 236, 220], [255, 214, 92], sun), 0.5 + sun * 0.5);
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();

    // clouds
    const cr = mulberry32((rec.i + 1) * 31);
    const nClouds = Math.round((1 - sun) * 6) + (rec.rain > 0.5 ? 2 : 0);
    for (let k = 0; k < nClouds; k++) {
      const x = ((cr() * W + t * (6 + k * 2)) % (W + 160)) - 80;
      const y = 18 + cr() * gy * 0.32;
      const s = 18 + cr() * 22;
      const shade = rec.rain > 0.5 ? 150 : 236;
      ctx.fillStyle = `rgba(${shade},${shade},${shade + 6},0.85)`;
      for (let b = 0; b < 4; b++) { ctx.beginPath(); ctx.arc(x + b * s * 0.55, y + (b % 2) * 4, s * (0.5 + 0.18 * (b % 3)), 0, TAU); ctx.fill(); }
    }

    // heat shimmer
    if (rec.tmax >= sp.heatCrit - 1) {
      ctx.fillStyle = `rgba(255,120,40,${clamp((rec.tmax - sp.heatCrit + 1) / 10, 0.06, 0.25)})`;
      ctx.fillRect(0, 0, W, gy);
    }

    // soil
    const soil = ctx.createLinearGradient(0, gy, 0, H);
    soil.addColorStop(0, '#7a5a3c'); soil.addColorStop(1, '#3e2b1d');
    ctx.fillStyle = soil; ctx.fillRect(0, gy, W, H - gy);
    // moisture in root zone
    const zone = Math.max(12, rec.rootDepth * pxPerM);
    const wet = ctx.createLinearGradient(0, gy, 0, gy + zone);
    wet.addColorStop(0, `rgba(30,40,70,${0.15 + rec.theta * 0.4})`);
    wet.addColorStop(1, `rgba(30,40,70,${rec.theta * 0.25})`);
    ctx.fillStyle = wet; ctx.fillRect(0, gy, W, zone);
    // specks
    const sr2 = mulberry32(7);
    ctx.fillStyle = 'rgba(255,230,190,0.08)';
    for (let k = 0; k < 140; k++) ctx.fillRect(sr2() * W, gy + sr2() * (H - gy), 2, 2);
    if (!o.mini) {
    // depth ruler
    ctx.fillStyle = 'rgba(255,240,220,0.45)'; ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    for (const m of [0.5, 1, 1.5]) {
      const y = gy + m * pxPerM;
      if (y > H - 4) continue;
      ctx.fillRect(6, y, 8, 1);
      ctx.fillText(m < 1 ? '50 cm' : m + ' m', 17, y + 3);
    }
    // soil water gauge
    ctx.textAlign = 'right';
    ctx.fillText(`soil water ${Math.round(rec.theta * 100)}%`, W - 10, H - 10);
    }

    // grass line
    ctx.fillStyle = rec.tmin < 0 ? '#c9d6dc' : rgb(mix([96, 128, 60], [168, 150, 82], clamp(1 - rec.theta * 1.4, 0, 1)));
    ctx.fillRect(0, gy - 2, W, 5);

    if (!o.mini) drawRoots(ctx, sp, rec, cx, gy + 2, pxPerM);
    DRAW[sp.key](ctx, sp, rec, cx, gy, ppc, t);

    // rain
    if (rec.rain > 0.5) {
      const nDrops = Math.min(160, Math.round(rec.rain * 7));
      const rr = mulberry32(99);
      ctx.strokeStyle = 'rgba(200,220,255,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k < nDrops; k++) {
        const x = rr() * W, y = (rr() * gy + t * 420) % gy;
        ctx.moveTo(x, y); ctx.lineTo(x - 2, y + 9);
      }
      ctx.stroke();
    }

    // frost sparkle
    if (rec.tmin < sp.frost) {
      ctx.fillStyle = 'rgba(230,245,255,0.18)'; ctx.fillRect(0, 0, W, gy);
    }

    // watering can splash
    if (rec.watered > 0) {
      ctx.fillStyle = 'rgba(120,180,255,0.9)';
      const rr = mulberry32(5);
      for (let k = 0; k < 18; k++) {
        const x = cx - 40 + rr() * 80, y = gy - 8 - ((rr() * 30 + t * 120) % 30);
        ctx.fillRect(x, y, 1.5, 4);
      }
    }

    // height marker
    if (!rec.dead && !o.mini) {
      const hy = gy - rec.height * ppc;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(cx + 60, hy); ctx.lineTo(W - 14, hy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20,40,25,0.75)'; ctx.textAlign = 'right'; ctx.font = '11px ui-monospace, Menlo, monospace';
      ctx.fillText(`${Math.round(rec.height)} cm`, W - 14, hy - 4);
    }

    if (rec.dead) {
      ctx.fillStyle = 'rgba(40,24,16,0.35)'; ctx.fillRect(0, 0, W, gy);
    }
  }

  window.Render = { drawScene };
})();

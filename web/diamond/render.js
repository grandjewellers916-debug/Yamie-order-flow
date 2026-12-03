/* =====================================================================
   Yamie Diamond Size Calculator — renderer
   Builds a real faceted 3D mesh for every shape (girdle outline from the
   master, crown / table / pavilion / culet or keel per cutting style) and
   paints it on a 2D canvas in true millimetre scale.
   This is a facet model, not a photographic render. When photoreal assets
   are added to GEM.ASSETS, drawAsset() takes over for that shape/view.
   ===================================================================== */
(function (root) {
  'use strict';
  const G = root.GEM;
  const VIEWS = { top: 0, '45': 45, side: 90, pavilion: 180 };
  const cache = new Map();

  // ---------- mesh ----------
  function mesh(shapeId, L, W, D, style) {
    const s = G.BY[shapeId]; style = style || s.style;
    const key = [shapeId, L.toFixed(4), W.toFixed(4), D.toFixed(4), style].join('|');
    if (cache.has(key)) return cache.get(key);
    const step = style === 'step', rose = style === 'rose', old = style === 'old';
    const N = step ? (s.outline === 'halfmoon' ? 28 : 24) : rose ? 24 : 32;
    const A0 = G.outline(s, L, W, N);
    const kx = Math.max(0, (W - L) / W), ky = Math.max(0, (L - W) / L); // keel along the longer axis
    const ring = (pts, sc, z) => pts.map(([x, y]) => [x * (sc + (1 - sc) * kx), y * (sc + (1 - sc) * ky), z]);
    const mid = A0.map((p, i) => { const q = A0[(i + 1) % N]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; });
    const g = D * (rose ? 0.04 : 0.03);
    const crown = rose ? D - g : D * (step ? 0.22 : old ? 0.30 : 0.25);
    const pav = rose ? 0 : D - g - crown;
    const zg = g / 2, zt = zg + crown, zb = -zg, zc = zb - pav;
    const F = [];
    const add = (v, kind) => F.push({ v, kind });
    const quad = (a, b, c, d, kind) => { add([a, b, c], kind); add([a, c, d], kind); };
    const A = ring(A0, 1, zg), Ab = ring(A0, 1, zb);
    for (let i = 0; i < N; i++) quad(A[i], A[(i + 1) % N], Ab[(i + 1) % N], Ab[i], 'girdle');

    if (step) {
      const cr = [[0.86, 0.42], [0.75, 0.78], [0.66, 1]].map(([sc, h]) => ring(A0, sc, zg + crown * h));
      let prev = A; cr.forEach((r) => { for (let i = 0; i < N; i++) quad(prev[i], prev[(i + 1) % N], r[(i + 1) % N], r[i], 'crown'); prev = r; });
      add(prev.slice(), 'table');
      const pr = [[0.80, 0.28], [0.56, 0.58], [0.30, 0.84], [0, 1]].map(([sc, h]) => ring(A0, sc, zb - pav * h));
      prev = Ab; pr.forEach((r) => { for (let i = 0; i < N; i++) quad(prev[(i + 1) % N], prev[i], r[i], r[(i + 1) % N], 'pav'); prev = r; });
    } else {
      const tf = rose ? 0 : old ? 0.46 : 0.56;
      const B = ring(mid, 0.80, zg + crown * (rose ? 0.45 : 0.55));
      const T = rose ? null : ring(A0, tf, zt);
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; add([A[i], A[j], B[i]], 'crown'); add([B[i], B[j], A[j]], 'crown'); }
      if (rose) {
        const R2 = ring(A0, 0.42, zg + crown * 0.82), apex = [0, 0, zt];
        for (let i = 0; i < N; i++) { const j = (i + 1) % N; add([B[i], R2[j], R2[i]].reverse(), 'crown'); add([B[i], B[j], R2[j]], 'crown'); add([R2[i], R2[j], apex], 'crown'); }
        add(Ab.slice().reverse(), 'base');
      } else {
        for (let i = 0; i < N; i++) { const j = (i + 1) % N; add([T[i], T[j], B[i]].reverse(), 'crown'); add([B[i], B[j], T[j]], 'crown'); }
        add(T.slice(), 'table');
        const P = ring(mid, 0.46, zb - pav * 0.58);
        const C = ring(mid, old ? 0.07 : 0, zc);
        for (let i = 0; i < N; i++) { const j = (i + 1) % N;
          add([Ab[j], Ab[i], P[i]], 'pav'); add([P[j], Ab[j], P[i]], 'pav');
          quad(P[(i + N - 1) % N], P[i], C[i], C[(i + N - 1) % N], 'pav'); }
        if (old) add(C.slice().reverse(), 'culet');
      }
    }
    // outward normals (flip faces whose normal points to the centre)
    const zm = (zt + zc) / 2;
    F.forEach((f) => {
      const n = normal(f.v); const c = centroid(f.v);
      if (n[0] * c[0] + n[1] * c[1] + n[2] * (c[2] - zm) < 0) f.v.reverse();
      f.n = normal(f.v); f.c = centroid(f.v);
    });
    const m = { faces: F.filter((f) => area3(f.v) > 1e-9), outline: A0, L, W, D, zt, zc, style };
    if (cache.size > 400) cache.clear();
    cache.set(key, m); return m;
  }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function normal(v) { let n = [0, 0, 0]; for (let i = 1; i < v.length - 1; i++) { const c = cross(sub(v[i], v[0]), sub(v[i + 1], v[0])); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; } return norm(n); }
  function area3(v) { let n = [0, 0, 0]; for (let i = 1; i < v.length - 1; i++) { const c = cross(sub(v[i], v[0]), sub(v[i + 1], v[0])); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; } return Math.hypot(n[0], n[1], n[2]) / 2; }
  function centroid(v) { const c = [0, 0, 0]; v.forEach((p) => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }); return c.map((x) => x / v.length); }

  // ---------- camera ----------
  // orient = spin about the stone's vertical axis (deg); tilt = 0 top … 90 side … 180 pavilion
  function rotator(orient, tilt) {
    const a = orient * Math.PI / 180, b = tilt * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    return (p) => { const x = p[0] * ca - p[1] * sa, y = p[0] * sa + p[1] * ca, z = p[2];
      return [x, y * cb + z * sb, -y * sb + z * cb]; }; // tilt about screen x-axis: crown turns up toward the top of the screen
  }
  // studio environment seen in view space (viewer on +z)
  function env(d) {
    const el = d[2], az = Math.atan2(d[1], d[0]);
    let v = 0.16 + 0.3 * Math.max(0, el);
    v += 0.95 * Math.pow(Math.max(0, Math.cos(az * 4 + 0.6)), 10) * Math.max(0, 1 - Math.abs(el - 0.35) * 1.6);   // softbox strips
    v += 0.6 * Math.pow(Math.max(0, el), 30);                                                                        // overhead light
    if (el > 0.9 && el < 0.985) v *= 0.35;                                                                            // viewer's own reflection
    const h = Math.sin(Math.round(az * 5) * 12.9898 + Math.round(el * 6) * 78.233) * 43758.5453; v += 0.35 * (h - Math.floor(h)) - 0.12;
    return Math.max(0, Math.min(1.15, v));
  }
  const reflect = (n) => [2 * n[2] * n[0], 2 * n[2] * n[1], 2 * n[2] * n[2] - 1];

  /** draw one stone centred at (cx, cy) with px per mm; returns projected outline (screen) for overlays */
  function draw(ctx, o, cx, cy, ppm) {
    const m = mesh(o.shape, o.L, o.W, o.D, o.style);
    const R = rotator(o.orient || 0, o.tilt || 0);
    const tint = o.tint || [1, 1, 1];
    const P = (p) => { const q = R(p); return [cx + q[0] * ppm, cy - q[1] * ppm, q[2]]; };
    const faces = m.faces.map((f) => { const n = R(f.n); return { f, n, s: f.v.map(P), z: R(f.c)[2] }; });
    const back = faces.filter((x) => x.n[2] <= 0).sort((a, b) => a.z - b.z);
    const front = faces.filter((x) => x.n[2] > 0).sort((a, b) => a.z - b.z);
    if (o.shadow) shadow(ctx, m, R, cx, cy, ppm, o);
    ctx.save(); ctx.lineJoin = 'round';
    const col = (v, a) => `rgba(${Math.round(255 * Math.min(1, tint[0] * v))},${Math.round(255 * Math.min(1, tint[1] * v))},${Math.round(255 * Math.min(1, tint[2] * v * 1.02))},${a})`;
    const path = (s) => { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
    const lw = Math.max(0.35, Math.min(1.1, ppm / 40));
    // light returning through the stone: far-side facets seen through the near side
    back.forEach(({ n, s }) => { const v = env(reflect([-n[0], -n[1], -n[2]])); path(s); ctx.fillStyle = col(0.42 + 0.75 * v, 1); ctx.fill(); ctx.strokeStyle = col(0.3 + 0.5 * v, 0.5); ctx.lineWidth = lw; ctx.stroke(); });
    front.forEach(({ f, n, s }) => {
      const v = env(reflect(n)); const big = f.kind === 'table' || f.kind === 'culet' || f.kind === 'base';
      path(s); ctx.fillStyle = col(0.5 + 0.7 * v, big ? 0.12 : f.kind === 'girdle' ? 0.8 : 0.36); ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${big ? 0.75 : 0.5})`; ctx.lineWidth = lw; ctx.stroke();
      ctx.strokeStyle = 'rgba(40,40,52,0.28)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
    });
    ctx.restore();
    // projected silhouette bounds (for dimension overlays)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    faces.forEach(({ s }) => s.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    return { x0, x1, y0, y1, mesh: m, R };
  }
  function shadow(ctx, m, R, cx, cy, ppm, o) {
    ctx.save();
    if ((o.tilt || 0) < 30) { // drop shadow under the outline
      ctx.translate(ppm * 0.25, ppm * 0.35); ctx.filter = `blur(${Math.max(2, ppm * 0.35)}px)`; ctx.fillStyle = 'rgba(60,40,40,0.22)';
      ctx.beginPath(); m.outline.forEach(([x, y], i) => { const q = R([x, y, 0]); const X = cx + q[0] * ppm, Y = cy - q[1] * ppm; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fill();
    } else { // contact shadow on the table surface
      const w = Math.max(m.L, m.W) * ppm * 0.5; ctx.filter = `blur(${Math.max(2, ppm * 0.4)}px)`; ctx.fillStyle = 'rgba(60,40,40,0.18)';
      ctx.beginPath(); ctx.ellipse(cx, cy + m.D * ppm * 0.62, w, Math.max(2, ppm * 0.35), 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- overlays ----------
  function grid(ctx, w, h, cx, cy, ppm, colour) {
    ctx.save(); ctx.lineWidth = 1;
    const x0 = cx - Math.ceil(cx / ppm) * ppm, y0 = cy - Math.ceil(cy / ppm) * ppm;
    for (let i = 0, x = x0; x <= w; x += ppm, i++) { const k = Math.round((x - cx) / ppm); ctx.strokeStyle = k % 5 === 0 ? (colour || 'rgba(143,29,44,0.16)') : 'rgba(143,29,44,0.07)'; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); ctx.stroke(); }
    for (let y = y0; y <= h; y += ppm) { const k = Math.round((y - cy) / ppm); ctx.strokeStyle = k % 5 === 0 ? (colour || 'rgba(143,29,44,0.16)') : 'rgba(143,29,44,0.07)'; ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke(); }
    ctx.restore();
  }
  function ruler(ctx, w, h, cx, ppm) {
    const y = h - 26; ctx.save();
    ctx.fillStyle = 'rgba(253,248,246,0.92)'; ctx.fillRect(0, y - 6, w, 32);
    ctx.strokeStyle = '#3a2a2c'; ctx.fillStyle = '#3a2a2c'; ctx.lineWidth = 1; ctx.font = '10px system-ui,sans-serif'; ctx.textAlign = 'center';
    const n0 = Math.floor(-cx / ppm), n1 = Math.ceil((w - cx) / ppm);
    const every = ppm < 4 ? 5 : 1;
    for (let k = n0; k <= n1; k++) { if (k % every) continue; const x = Math.round(cx + k * ppm) + 0.5; const t = k % 10 === 0 ? 14 : k % 5 === 0 ? 10 : 6;
      ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x, y - 6 + t); ctx.stroke();
      if (k % (ppm < 8 ? 10 : 5) === 0) ctx.fillText(String(k), x, y + 19); }
    ctx.textAlign = 'right'; ctx.fillText('mm', w - 4, y + 19); ctx.restore();
  }
  function crosshair(ctx, w, h, cx, cy) {
    ctx.save(); ctx.strokeStyle = 'rgba(143,29,44,0.45)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, cy + 0.5); ctx.lineTo(w, cy + 0.5); ctx.moveTo(cx + 0.5, 0); ctx.lineTo(cx + 0.5, h); ctx.stroke(); ctx.restore();
  }
  function girdle(ctx, info, cx, cy, ppm) {
    if (info.noGirdle) return;
    const { mesh: m, R } = info; ctx.save(); ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1.4; ctx.setLineDash([5, 3]);
    ctx.beginPath(); m.outline.forEach(([x, y], i) => { const q = R([x, y, 0]); const X = cx + q[0] * ppm, Y = cy - q[1] * ppm; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.stroke(); ctx.restore();
  }
  function arrowLine(ctx, x1, y1, x2, y2, label, side) {
    ctx.save(); ctx.strokeStyle = '#8f1d2c'; ctx.fillStyle = '#8f1d2c'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    const a = Math.atan2(y2 - y1, x2 - x1), hd = 7;
    [[x1, y1, a], [x2, y2, a + Math.PI]].forEach(([x, y, t]) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + hd * Math.cos(t + 0.4), y + hd * Math.sin(t + 0.4)); ctx.lineTo(x + hd * Math.cos(t - 0.4), y + hd * Math.sin(t - 0.4)); ctx.closePath(); ctx.fill(); });
    ctx.font = '600 12px system-ui,sans-serif'; const tw = ctx.measureText(label).width;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    let lx = mx, ly = my; if (side === 'below') ly += 15; else if (side === 'above') ly -= 9; else if (side === 'right') { lx += tw / 2 + 8; ly += 4; } else { lx -= tw / 2 + 8; ly += 4; }
    ctx.fillStyle = 'rgba(253,248,246,0.9)'; ctx.fillRect(lx - tw / 2 - 3, ly - 11, tw + 6, 15);
    ctx.fillStyle = '#8f1d2c'; ctx.textAlign = 'center'; ctx.fillText(label, lx, ly); ctx.restore();
  }
  function dims(ctx, info, o, cx, cy, ppm) {
    const gap = 14, b = info;
    const tilt = o.tilt || 0, orient = o.orient || 0;
    if (tilt < 30 && Math.abs(((orient % 180) + 180) % 180) < 1) {
      arrowLine(ctx, cx - o.W * ppm / 2, b.y1 + gap, cx + o.W * ppm / 2, b.y1 + gap, `W ${G.fmtMM(o.W)} mm`, 'below');
      arrowLine(ctx, b.x1 + gap, cy - o.L * ppm / 2, b.x1 + gap, cy + o.L * ppm / 2, `L ${G.fmtMM(o.L)} mm`, 'right');
    } else if (tilt > 60 && tilt < 120) {
      arrowLine(ctx, b.x0, b.y1 + gap, b.x1, b.y1 + gap, `${Math.abs(((orient % 180) + 180) % 180 - 90) < 1 ? 'L ' + G.fmtMM(o.L) : 'W ' + G.fmtMM(o.W)} mm`, 'below');
      arrowLine(ctx, b.x1 + gap, b.y0, b.x1 + gap, b.y1, `D ${G.fmtMM(o.D)} mm`, 'right');
    } else {
      arrowLine(ctx, b.x0, b.y1 + gap, b.x1, b.y1 + gap, `${((b.x1 - b.x0) / ppm).toFixed(2)} mm`, 'below');
      if (!b.noHeight) arrowLine(ctx, b.x1 + gap, b.y0, b.x1 + gap, b.y1, `${((b.y1 - b.y0) / ppm).toFixed(2)} mm`, 'right');
    }
  }

  // ---------- render library (AI photoreal-style illustrations from assets/manifest.json) ----------
  const imgs = new Map();            // url → { im, ok, err, waiters }
  function img(url, cb) {
    let e = imgs.get(url);
    if (!e) {
      e = { im: new Image(), ok: false, err: false, waiters: [] }; imgs.set(url, e);
      e.im.crossOrigin = 'anonymous'; e.im.decoding = 'async';
      e.im.onload = () => { e.ok = true; e.waiters.splice(0).forEach((f) => f(true)); };
      e.im.onerror = () => { e.err = true; e.waiters.splice(0).forEach((f) => f(false)); };
      e.im.src = url;
    }
    if (cb && !e.ok && !e.err) e.waiters.push(cb);
    return e;
  }
  /** resolves when the image is decoded (true) or failed (false) */
  const imgReady = (url) => new Promise((res) => { const e = img(url, res); if (e.ok) res(true); else if (e.err) res(false); });
  const tinted = new Map();
  function tintOf(e, url, tint) {    // colour the colourless render for fancy colours (multiply, alpha kept)
    if (!tint || (tint[0] > 0.995 && tint[1] > 0.995 && tint[2] > 0.995)) return e.im;
    const key = url + '|' + tint.join(','); let c = tinted.get(key); if (c) return c;
    const im = e.im, sc = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight));
    c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc); c.sc = sc;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${tint.map((v) => Math.round(255 * Math.min(1, v))).join(',')})`; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0, c.width, c.height);
    if (tinted.size > 40) tinted.clear(); tinted.set(key, c); return c;
  }
  /** which render (if any) can show this stone exactly as asked — returns { a } or { why } */
  function pickAsset(o) {
    const s = G.BY[o.shape], set = G.ASSETS[o.shape]; if (!set) return { why: 'missing' };
    const view = o.view || 'top', a = set[view];
    if (!a || a.status !== 'available') return { why: 'missing', view };
    if ((o.style || s.style) !== s.style) return { why: 'style', view };
    if (Math.abs((o.tilt || 0) - VIEWS[view]) > 3) return { why: 'angle', view };
    const round = s.outline === 'ellipse' && Math.abs(o.L / o.W - 1) < 0.01;
    if (view !== 'top' && !round && Math.abs(Math.sin((o.orient || 0) * Math.PI / 180)) > 0.03) return { why: 'angle', view };
    const f = G.assetFits(a, o.L, o.W); if (!f.ok) return Object.assign({ view }, f);
    return { a, view };
  }
  /**
   * Draw a stone: the render when one fits, otherwise the 3D facet model. Never stretches a render:
   * one uniform scale from the silhouette bounding box (top: geometric mean of L and W; other views: girdle width).
   * opt.png → use the PNG master (exports); falls back to WebP if the PNG cannot be loaded.
   */
  function drawStone(ctx, o, cx, cy, ppm, opt) {
    opt = opt || {};
    const p = o.noAsset ? { why: 'off' } : pickAsset(o);
    if (p.a) {
      const a = p.a; let url = a.webp, e = null;
      if (opt.png && a.png) { const pe = img(a.png); if (pe.ok) { url = a.png; e = pe; } }
      if (!e) e = img(url, opt.onload);
      if (e.ok) {
        const [bx, by, bw, bh] = a.bbox, r90 = a.rotate % 180 !== 0;
        const dw = r90 ? bh : bw, dh = r90 ? bw : bh;  // silhouette as displayed
        const k = p.view === 'top' ? Math.sqrt(o.W * o.L / (dw * dh)) * ppm : o.W * ppm / dw;
        const src = tintOf(e, url, o.tint), ss = src === e.im ? 1 : src.sc;
        const rot = (a.rotate - (p.view === 'top' ? (o.orient || 0) : 0)) * Math.PI / 180;
        const m = mesh(o.shape, o.L, o.W, o.D, o.style), Rr = rotator(o.orient || 0, o.tilt || 0);
        let mx0 = Infinity, mx1 = -Infinity, my0 = Infinity, my1 = -Infinity;
        if (p.view !== 'top') m.faces.forEach((f) => f.v.forEach((q) => { const r = Rr(q); mx0 = Math.min(mx0, cx + r[0] * ppm); mx1 = Math.max(mx1, cx + r[0] * ppm); my0 = Math.min(my0, cy - r[1] * ppm); my1 = Math.max(my1, cy - r[1] * ppm); }));
        const ox = p.view === 'top' ? cx : (mx0 + mx1) / 2, oy = p.view === 'top' ? cy : (my0 + my1) / 2; // side views: centre on the calculated stone
        ctx.save(); ctx.translate(ox, oy); ctx.rotate(rot);
        if (o.shadow) { ctx.shadowColor = 'rgba(60,40,40,0.28)'; ctx.shadowBlur = Math.max(4, ppm * 0.6); ctx.shadowOffsetY = Math.max(2, ppm * 0.25); }
        ctx.drawImage(src, bx * ss, by * ss, bw * ss, bh * ss, -bw * k / 2, -bh * k / 2, bw * k, bh * k);
        ctx.restore();
        const c = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot)), hw = (bw * k * c + bh * k * sn) / 2, hh = (bw * k * sn + bh * k * c) / 2;
        const info = { x0: ox - hw, x1: ox + hw, y0: oy - hh, y1: oy + hh, mesh: m, R: Rr, source: 'asset', asset: a, png: url === a.png, view: p.view };
        if (p.view !== 'top') { // illustrative projection: dimension arrows follow the calculated stone, not the picture
          Object.assign(info, { x0: mx0, x1: mx1, y0: my0, y1: my1, noGirdle: true, noHeight: p.view === '45' });
        }
        return info;
      }
      if (e.err) p.why = 'load';
      else p.why = 'loading';
    }
    const info = draw(ctx, o, cx, cy, ppm);
    info.source = '3d'; info.why = p.why; info.fit = p; return info;
  }
  function drawAsset(ctx, o, cx, cy, ppm, onload) { const i = drawStone(ctx, o, cx, cy, ppm, { onload }); return i.source === 'asset'; }

  /** small top-view icon for the shape picker: library thumbnail if present, else the 3D model */
  function thumb(canvas, shapeId) {
    const s = G.BY[shapeId], dpr = Math.min(2, root.devicePixelRatio || 1), size = canvas.clientWidth || 48;
    canvas.width = size * dpr; canvas.height = size * dpr; const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t = G.ASSETS[shapeId] && G.ASSETS[shapeId].thumb;
    const paint3d = () => { ctx.clearRect(0, 0, size, size); draw(ctx, { shape: s.id, L: s.L, W: s.W, D: s.D, tilt: 0, orient: 0 }, size / 2, size / 2, size * 0.8 / Math.max(s.L, s.W)); };
    if (!t) return paint3d();
    const e = img(t, (ok) => (ok ? paintImg() : paint3d()));
    function paintImg() { const im = e.im, a = G.ASSETS[shapeId].top, rot = a && a.rotate ? a.rotate * Math.PI / 180 : 0;
      ctx.clearRect(0, 0, size, size); ctx.save(); ctx.translate(size / 2, size / 2); ctx.rotate(rot);
      const f = size * 1.04 / Math.max(im.naturalWidth, im.naturalHeight);
      ctx.drawImage(im, -im.naturalWidth * f / 2, -im.naturalHeight * f / 2, im.naturalWidth * f, im.naturalHeight * f); ctx.restore(); }
    if (e.ok) paintImg(); else if (e.err) paint3d(); else paint3d();
  }

  root.GEMR = { VIEWS, mesh, draw, drawStone, pickAsset, imgReady, grid, ruler, crosshair, girdle, dims, arrowLine, drawAsset, thumb, env };
})(typeof window !== 'undefined' ? window : globalThis);

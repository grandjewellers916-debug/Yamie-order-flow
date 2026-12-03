/* =====================================================================
   Yamie Diamond Size Calculator — gemstone master + calculation engine
   Shared by Yamie Service Desk (/diamond/) and Yamie Price Check (/diamond/).
   Same file in both apps: edit here (orders-repairs branch) and copy to price-check.

   Units: millimetres, carats. Full precision inside; rounding only for display.
   Gemstone master = data (GEM.SHAPES). Calculator state lives in the UI (app.js).
   ===================================================================== */
(function (root) {
  'use strict';
  const VERSION = '1.1.0';

  // ---------------------------------------------------------------------------
  // Gemstone master. One record per shape. Extend by adding records.
  //   L, W        reference length / width (mm) at refCt
  //   dp          reference depth % (depth / width × 100); D = W × dp / 100
  //   style       default cutting style: brilliant | step | rose | old | mixed
  //   outline     outline generator id (see OUTLINES) and its options
  //   k           weight coefficient for ct = L × W × D × k (round: avg diameter² × D × k)
  //               'industry' = published trade coefficient; 'calibrated' = k = refCt / (L × W × D)
  //   status      'preset'  — one-carat preset from the Yamie specification (dimensions as given)
  //               'estimate' — Yamie working estimate, to be verified against measured stones
  //   ratio       supported L/W range, depthR supported depth % range
  // Nothing here is certified data. See the disclaimer.
  // ---------------------------------------------------------------------------
  const S = [
    // id, name, code, style, outline, L, W, dp, ratio range, depth range, status, extra
    ['round', 'Round Brilliant', 'RB', 'brilliant', 'ellipse', 6.50, 6.50, 59.7, [1, 1], [56, 65], 'preset', { method: 'industry', k: 0.0061 }],
    ['oval', 'Oval', 'OV', 'brilliant', 'ellipse', 8.00, 5.50, 60, [1.2, 1.8], [55, 66], 'preset'],
    ['pear', 'Pear', 'PS', 'brilliant', 'pear', 8.60, 5.50, 60, [1.3, 1.9], [55, 66], 'preset'],
    ['marquise', 'Marquise', 'MQ', 'brilliant', 'marquise', 10.40, 5.20, 60, [1.7, 2.3], [55, 66], 'preset'],
    ['princess', 'Princess', 'PR', 'brilliant', 'rect', 5.50, 5.50, 72, [1, 1.1], [64, 78], 'preset', { c: 0.02 }],
    ['cushion', 'Square Cushion', 'CU', 'brilliant', 'cushion', 5.80, 5.80, 64, [1, 1.08], [58, 72], 'preset', { n: 2.7 }],
    ['cushion-e', 'Elongated Cushion', 'CE', 'brilliant', 'cushion', 7.00, 5.30, 64, [1.15, 1.6], [58, 72], 'preset', { n: 2.7 }],
    ['emerald', 'Emerald', 'EM', 'step', 'rect', 7.00, 5.00, 66, [1.25, 1.6], [60, 72], 'preset', { c: 0.16 }],
    ['asscher', 'Asscher', 'AS', 'step', 'rect', 5.60, 5.60, 67, [1, 1.05], [60, 72], 'preset', { c: 0.22 }],
    ['radiant', 'Square Radiant', 'RA', 'brilliant', 'rect', 5.80, 5.80, 66, [1, 1.08], [60, 72], 'preset', { c: 0.12 }],
    ['radiant-r', 'Rectangular Radiant', 'RR', 'brilliant', 'rect', 7.00, 5.00, 66, [1.2, 1.6], [60, 72], 'preset', { c: 0.12 }],
    ['heart', 'Heart', 'HS', 'brilliant', 'heart', 6.50, 6.50, 60, [0.9, 1.1], [55, 66], 'preset'],
    ['trillion', 'Trillion', 'TR', 'brilliant', 'trillion', 6.06, 7.00, 48, [0.82, 0.92], [40, 56], 'preset', { side: 7.0, note: '7.00 mm nominal side; length = bounding height' }],
    ['baguette', 'Straight Baguette', 'BG', 'step', 'rect', 7.50, 3.50, 70, [1.6, 3.5], [60, 80], 'preset', { c: 0.0 }],
    ['baguette-t', 'Tapered Baguette', 'TB', 'step', 'taper', 7.00, 3.60, 70, [1.6, 3.5], [60, 80], 'estimate', { minW: 2.60 }],
    ['square-step', 'Square Step Cut', 'SQ', 'step', 'rect', 5.40, 5.40, 70, [1, 1.05], [62, 78], 'estimate', { c: 0.0 }],
    ['hexagon', 'Hexagon', 'HX', 'step', 'hexagon', 6.40, 5.55, 62, [1.1, 1.2], [55, 70], 'estimate'],
    ['hexagon-e', 'Elongated Hexagon', 'HE', 'step', 'hexagon', 8.50, 5.00, 62, [1.3, 2.2], [55, 70], 'estimate'],
    ['kite', 'Kite', 'KT', 'step', 'kite', 8.60, 5.60, 58, [1.3, 1.9], [50, 66], 'estimate'],
    ['shield', 'Shield', 'SH', 'step', 'shield', 6.60, 6.20, 58, [0.95, 1.3], [50, 66], 'estimate'],
    ['halfmoon', 'Half Moon', 'HM', 'step', 'halfmoon', 4.30, 8.20, 55, [0.45, 0.6], [48, 64], 'estimate'],
    ['trapezoid', 'Trapezoid', 'TZ', 'step', 'trapezoid', 4.80, 8.00, 55, [0.5, 0.75], [48, 64], 'estimate', { minW: 5.20 }],
    ['bullet', 'Bullet', 'BU', 'step', 'bullet', 8.80, 5.00, 60, [1.5, 2.2], [52, 68], 'estimate'],
    ['lozenge', 'Lozenge', 'LZ', 'step', 'lozenge', 10.20, 5.60, 58, [1.6, 2.4], [50, 66], 'estimate'],
    ['pentagon', 'Pentagon', 'PG', 'step', 'polygon', 6.30, 6.60, 60, [0.95, 1.0], [52, 68], 'estimate', { sides: 5 }],
    ['octagon', 'Octagon', 'OC', 'step', 'rect', 6.00, 6.00, 64, [1, 1.05], [56, 72], 'estimate', { c: 0.293 }],
    ['star', 'Star', 'ST', 'brilliant', 'star', 8.00, 8.40, 48, [0.92, 1.0], [42, 56], 'estimate'],
    ['rose', 'Rose Cut', 'RC', 'rose', 'ellipse', 7.40, 7.40, 38, [1, 1.5], [30, 50], 'estimate'],
    ['oldmine', 'Old Mine Cut', 'OM', 'old', 'cushion', 6.10, 6.10, 66, [1, 1.1], [60, 72], 'estimate', { n: 2.3 }],
    ['oldeuro', 'Old European Cut', 'OE', 'old', 'ellipse', 6.30, 6.30, 63, [1, 1], [58, 68], 'estimate'],
  ];
  const SHAPES = S.map(([id, name, code, style, outline, L, W, dp, ratio, depthR, status, x]) => {
    const D = Math.min(L, W) * dp / 100;  // depth % is measured against the narrower face-up dimension
    const rec = Object.assign({
      id, name, code, style, outline, refCt: 1, L, W, D, dp, refRatio: L / W, ratio, depthR, status,
      gemstone: 'Lab-Grown Diamond',
      source: status === 'preset' ? 'Yamie spec — representative 1 ct preset' : 'Yamie working estimate — verify with measured stones',
      views: ['top', '45', 'side', 'pavilion'], active: true,
    }, x || {});
    if (!rec.method) { rec.method = 'calibrated'; rec.k = rec.refCt / (L * W * D); }
    if (id === 'round') rec.D = rec.refCt / (rec.k * L * W); // D such that 6.50² × D × 0.0061 = 1.00 ct → 59.7 %
    rec.dp = rec.D / Math.min(L, W) * 100;
    return rec;
  });
  const BY = Object.fromEntries(SHAPES.map((s) => [s.id, s]));

  const STYLES = { brilliant: 'Brilliant', step: 'Step cut', rose: 'Rose cut', old: 'Antique (old cut)', mixed: 'Mixed cut' };
  const COLOURS = [
    ['D', 'Colourless (D–F)', [1, 1, 1]], ['G', 'Near colourless (G–J)', [1, 0.985, 0.95]], ['K', 'Faint (K–M)', [1, 0.96, 0.86]],
    ['FY', 'Fancy yellow', [1, 0.86, 0.45]], ['FP', 'Fancy pink', [1, 0.78, 0.84]], ['FB', 'Fancy blue', [0.72, 0.84, 1]],
    ['CH', 'Champagne', [0.93, 0.82, 0.66]], ['BK', 'Black', [0.28, 0.28, 0.3]],
  ];

  // ---------------------------------------------------------------------------
  // Render library (assets/manifest.json). Pure data: the calculator reads it at start-up.
  // Add renders by dropping files in assets/<folder>/ and rebuilding manifest.json
  // (tools/diamond-assets.py) — no calculator or screen changes needed.
  //   ASSET_IDS   library folder name → shape id in this master
  //   VIEW_KEYS   library view name   → calculator view
  //   ASSETS[shapeId][view] = { status:'available', webp, png, thumb, bbox:[x,y,w,h], canvas:[w,h], rotate, quality, … } | missing
  // ---------------------------------------------------------------------------
  const ASSET_IDS = { 'round-brilliant': 'round', oval: 'oval', pear: 'pear', marquise: 'marquise', princess: 'princess', 'square-cushion': 'cushion',
    'elongated-cushion': 'cushion-e', emerald: 'emerald', asscher: 'asscher', 'square-radiant': 'radiant', 'rectangular-radiant': 'radiant-r', heart: 'heart',
    trillion: 'trillion', 'straight-baguette': 'baguette', 'tapered-baguette': 'baguette-t', 'square-step': 'square-step', hexagon: 'hexagon',
    'elongated-hexagon': 'hexagon-e', kite: 'kite', shield: 'shield', 'half-moon': 'halfmoon', trapezoid: 'trapezoid', bullet: 'bullet', lozenge: 'lozenge',
    pentagon: 'pentagon', octagon: 'octagon', star: 'star', 'rose-cut': 'rose', 'old-mine': 'oldmine', 'old-european': 'oldeuro' };
  Object.keys(ASSET_IDS).forEach((k) => { ASSET_IDS[ASSET_IDS[k]] = ASSET_IDS[k]; });            // own ids also accepted
  const VIEW_KEYS = { top: 'top', 'three-quarter': '45', '45': '45', side: 'side', pavilion: 'pavilion', bottom: 'pavilion' };
  const VIEW_LIST = ['top', '45', 'side', 'pavilion'];
  /** top-view renders are used only when their silhouette ratio is within this tolerance of the calculated L/W (never stretched) */
  const ASSET_RATIO_TOL = 0.045;
  const ASSETS = {};
  const missingSlot = (s, v) => ({ shapeId: s.id, view: v, status: 'missing' });
  SHAPES.forEach((s) => { ASSETS[s.id] = {}; VIEW_LIST.forEach((v) => { ASSETS[s.id][v] = missingSlot(s, v); }); });
  const ASSET_INFO = { loaded: false, error: null, unknown: [], note: '' };
  /** read assets/manifest.json (list of library records, or { png_base, shapes:[…] }) and fill ASSETS */
  async function loadAssets(base) {
    base = base || 'assets/';
    try {
      const r = await fetch(base + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const m = await r.json(); const list = Array.isArray(m) ? m : (m.shapes || []);
      const pngBase = (!Array.isArray(m) && m.png_base) || base;
      list.forEach((rec) => {
        const id = ASSET_IDS[rec.shape]; const s = BY[id];
        if (!s) { ASSET_INFO.unknown.push(rec.shape); return; }
        const dir = encodeURIComponent(rec.shape) + '/';
        Object.entries(rec.views || {}).forEach(([vk, v]) => {
          const view = VIEW_KEYS[vk]; if (!view || !v || v.status !== 'available' || !v.webp || !Array.isArray(v.bbox_px)) return;
          const [l, t, rr, b] = v.bbox_px;
          ASSETS[id][view] = { shapeId: id, view, libraryId: rec.shape, status: 'available', webp: base + dir + v.webp, png: v.file ? pngBase + dir + v.file : null,
            bbox: [l, t, rr - l, b - t], canvas: v.canvas_px || null, rotate: +v.display_rotate_deg || 0, quality: v.quality || '', projection: v.projection || '',
            assetType: v.asset_type || rec.asset_type || '', refCt: rec.reference_carat || s.refCt };
        });
        if (rec.thumbnail) ASSETS[id].thumb = base + dir + rec.thumbnail;
        ASSETS[id].note = rec.asset_type || '';
      });
      ASSET_INFO.loaded = true;
    } catch (e) { ASSET_INFO.error = String(e && e.message || e); }
    return ASSET_INFO;
  }
  /** silhouette ratio of an available render after its display rotation (length / width as drawn) */
  function assetRatio(a) { const [, , w, h] = a.bbox; return (a.rotate % 180) ? w / h : h / w; }
  /** can this render stand in for the stone at L × W? (top view: proportions must agree; side views: width-scaled) */
  function assetFits(a, L, W) {
    if (!a || a.status !== 'available') return { ok: false, why: 'missing' };
    if (a.view !== 'top') return { ok: true };
    const want = L / W, have = assetRatio(a), d = Math.abs(have - want) / want;
    return d <= ASSET_RATIO_TOL ? { ok: true, d } : { ok: false, why: 'ratio', have, want, d };
  }

  // ---------------------------------------------------------------------------
  // Outlines (top view). Return [[x, y], …] in mm, centred, y = length axis (positive = top).
  // ---------------------------------------------------------------------------
  const TAU = Math.PI * 2;
  function sample(fn, n) { const p = []; for (let i = 0; i < n; i++) p.push(fn(i / n)); return p; }
  function polyN(verts, n) {           // resample a closed polygon to n points evenly by perimeter
    const seg = []; let tot = 0;
    for (let i = 0; i < verts.length; i++) { const a = verts[i], b = verts[(i + 1) % verts.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push([a, b, l]); tot += l; }
    const out = []; let si = 0, acc = 0;
    for (let k = 0; k < n; k++) {
      const d = (k / n) * tot;
      while (si < seg.length - 1 && acc + seg[si][2] < d) { acc += seg[si][2]; si++; }
      const [a, b, l] = seg[si], t = l ? (d - acc) / l : 0;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  }
  function dedupe(v) { return v.filter((p, i) => { const q = v[(i + v.length - 1) % v.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; }); }
  function polySub(verts, n) {         // keep corners; split each edge in proportion to its length
    verts = dedupe(verts); const len = verts.map((a, i) => { const b = verts[(i + 1) % verts.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
    const tot = len.reduce((a, b) => a + b, 0), out = [];
    verts.forEach((a, i) => { const b = verts[(i + 1) % verts.length], m = Math.max(1, Math.round(n * len[i] / tot));
      for (let k = 0; k < m; k++) out.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); });
    return out;
  }
  function profile(wfn, y0, y1, n) {   // symmetric outline from a half-width function w(y), y1 = top
    const m = 240, r = [];
    for (let i = 0; i <= m; i++) { const y = y1 - (y1 - y0) * i / m; r.push([Math.max(0, wfn(y)), y]); }
    const l = []; for (let i = m - 1; i > 0; i--) l.push([-r[i][0], r[i][1]]);
    return polyN(r.concat(l), n);
  }
  function fit(pts, L, W) {            // scale points to exactly W × L bounding box, centred
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    pts.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const sx = W / (x1 - x0 || 1), sy = L / (y1 - y0 || 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return pts.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
  }
  const OUTLINES = {
    ellipse: (o, n) => sample((t) => [Math.sin(t * TAU), Math.cos(t * TAU)], n),
    rect: (o, n) => { const c = o.c || 0; return polySub([[-1 + c, 1], [1 - c, 1], [1, 1 - c], [1, -1 + c], [1 - c, -1], [-1 + c, -1], [-1, -1 + c], [-1, 1 - c]], n); },
    cushion: (o, n) => { const e = 2 / (o.n || 2.7); return sample((t) => { const a = t * TAU, s = Math.sin(a), c = Math.cos(a); return [Math.sign(s) * Math.abs(s) ** e, Math.sign(c) * Math.abs(c) ** e]; }, n); },
    marquise: (o, n) => profile((y) => Math.pow(Math.cos(Math.PI / 2 * y), 1.1), -1, 1, n),
    pear: (o, n) => profile((y) => (y >= 0 ? Math.pow(Math.cos(Math.PI / 2 * y / 1.55), 1.15) : Math.sqrt(Math.max(0, 1 - y * y))), -1, 1.55, n),
    heart: (o, n) => sample((t) => { const a = t * TAU; return [16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)]; }, n),
    trillion: (o, n) => { const v = [0, 1, 2].map((i) => { const a = -Math.PI / 2 + i * TAU / 3 + Math.PI; return [Math.cos(a), Math.sin(a)]; });
      const pts = []; const per = Math.round(n / 3);
      for (let i = 0; i < 3; i++) { const a = v[i], b = v[(i + 1) % 3], m = [(a[0] + b[0]) / 2 * 1.12, (a[1] + b[1]) / 2 * 1.12];
        for (let k = 0; k < per; k++) { const t = k / per, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]]); } }
      return pts; },
    taper: (o, n) => { const r = (o.minW || 2.6) / (o.W || 3.6); return polySub([[-1, 1], [1, 1], [r, -1], [-r, -1]], n); },
    trapezoid: (o, n) => { const r = (o.minW || 5.2) / (o.W || 8); return polySub([[-r, 1], [r, 1], [1, -1], [-1, -1]], n); },
    hexagon: (o, n) => polySub([0, 1, 2, 3, 4, 5].map((i) => [Math.sin(i * TAU / 6), Math.cos(i * TAU / 6)]), n),
    kite: (o, n) => polySub([[0, 1], [1, 0.35], [0, -1], [-1, 0.35]], n),
    shield: (o, n) => polySub([[-0.8, 1], [0.8, 1], [1, 0.2], [0, -1], [-1, 0.2]], n),
    halfmoon: (o, n) => { const p = [[-1, -1], [1, -1]]; for (let k = 1; k < 24; k++) { const a = Math.PI * k / 24; p.push([Math.cos(a), -1 + 2 * Math.sin(a)]); } return polyN(p, n); },
    bullet: (o, n) => polySub([[0, 1], [1, 0.55], [1, -1], [-1, -1], [-1, 0.55]], n),
    lozenge: (o, n) => polySub([[0, 1], [1, 0], [0, -1], [-1, 0]], n),
    polygon: (o, n) => polySub(Array.from({ length: o.sides || 5 }, (_, i) => [Math.sin(i * TAU / (o.sides || 5)), Math.cos(i * TAU / (o.sides || 5))]), n),
    star: (o, n) => polySub(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.45 : 1; return [r * Math.sin(i * TAU / 10), r * Math.cos(i * TAU / 10)]; }), n),
  };
  function outline(shape, L, W, n) {
    const s = typeof shape === 'string' ? BY[shape] : shape;
    const gen = OUTLINES[s.outline] || OUTLINES.ellipse;
    return fit(gen(s, n || 96), L, W);
  }
  function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; }
  /** face-up area (mm²) from the real outline geometry — not L × W */
  function faceArea(shape, L, W) { return polyArea(outline(shape, L, W, 360)); }

  // ---------------------------------------------------------------------------
  // Calculation engine
  // ---------------------------------------------------------------------------
  const MIN_CT = 0.001, MAX_CT = 10;
  const ok = (v) => typeof v === 'number' && isFinite(v);
  /** ct → dims at the shape's proportions (or the given ratio / depth %) — volume follows ct */
  function dimsFromCarat(shape, ct, ratio, dp) {
    const s = BY[shape]; if (!s || !ok(ct) || ct <= 0) return null;
    ratio = ok(ratio) && ratio > 0 ? ratio : s.refRatio; dp = ok(dp) && dp > 0 ? dp : s.dp;
    // volume model: ct = L × W × D × k, with L = r W, D = min(L, W) × dp/100
    const m = Math.min(1, ratio);                 // narrower dimension as a multiple of W
    const W = Math.cbrt(ct / (s.k * ratio * m * dp / 100));
    const L = W * ratio, D = W * m * dp / 100;
    return result(s, ct, L, W, D);
  }
  /** pure scaling of the 1 ct preset (spec §06): factor = cbrt(ct / refCt) */
  function scaleFactor(shape, ct) { const s = BY[shape]; return Math.cbrt(ct / s.refCt); }
  /** dims → ct. Round: average diameter² × depth × k. Others: L × W × D × k. */
  function caratFromDims(shape, L, W, D) {
    const s = BY[shape]; if (!s || !(L > 0 && W > 0 && D > 0)) return null;
    const ct = s.id === 'round' ? ((L + W) / 2) ** 2 * D * s.k : L * W * D * s.k;
    return result(s, ct, L, W, D);
  }
  function result(s, ct, L, W, D) {
    const area = faceArea(s, L, W);
    return { shape: s.id, name: s.name, ct, cents: ct * 100, mg: ct * 200, L, W, D, ratio: L / W, dp: D / Math.min(L, W) * 100, area,
      minW: s.minW ? s.minW / s.W * W : null, side: s.outline === 'trillion' ? W : null, status: s.status, method: s.method, k: s.k };
  }
  /** checks proportions against the shape master; returns warnings (strings) */
  function validate(r) {
    const w = []; if (!r) return ['Invalid values'];
    const s = BY[r.shape];
    if (!(r.L > 0 && r.W > 0 && r.D > 0)) w.push('Dimensions must be greater than zero');
    if (r.ct < MIN_CT || r.ct > MAX_CT) w.push(`Carat outside ${MIN_CT}–${MAX_CT} ct`);
    if (r.ratio < s.ratio[0] - 0.005 || r.ratio > s.ratio[1] + 0.005) w.push(`Length-to-width ${r.ratio.toFixed(2)} is outside the usual ${s.ratio[0]}–${s.ratio[1]} for ${s.name}`);
    if (r.dp < s.depthR[0] - 0.05 || r.dp > s.depthR[1] + 0.05) w.push(`Depth ${r.dp.toFixed(1)}% is outside the usual ${s.depthR[0]}–${s.depthR[1]}% for ${s.name}`);
    if (r.D > Math.min(r.L, r.W) * 1.2) w.push('Depth larger than width — impossible proportions for this cut');
    if (s.status !== 'preset') w.push(`${s.name}: proportions are a working estimate, not verified reference data`);
    return w;
  }
  const clampCt = (ct) => Math.min(MAX_CT, Math.max(MIN_CT, ct));
  /** display formats: dimensions 2 dp; small weights 4 dp */
  const fmtMM = (v) => (ok(v) ? v.toFixed(2) : '—');
  const fmtCt = (v) => (!ok(v) ? '—' : v < 0.1 ? v.toFixed(4) : v < 1 ? v.toFixed(3) : v.toFixed(2));

  /** spec text (copy) */
  function specText(r, extra) {
    const s = BY[r.shape]; extra = extra || {};
    const lines = ['Gemstone: Lab-Grown Diamond', `Shape: ${s.name}${s.style === 'brilliant' && !/Brilliant/.test(s.name) ? ' Brilliant' : ''}`, `Cutting style: ${STYLES[extra.style || s.style]}`,
      `Carat: ${fmtCt(r.ct)} ct (${(r.cents).toFixed(r.ct < 0.1 ? 2 : 1)} cents, ${(r.mg).toFixed(1)} mg)`,
      `Length: ${fmtMM(r.L)} mm`, `Width: ${fmtMM(r.W)} mm${r.minW ? ` (narrow end ${fmtMM(r.minW)} mm)` : ''}`, `Depth: ${fmtMM(r.D)} mm (${r.dp.toFixed(1)}%)`,
      `Ratio: ${r.ratio.toFixed(2)}`, `Face-up area: ${r.area.toFixed(2)} mm²`, `Quantity: ${extra.qty || 1}`];
    if ((extra.qty || 1) > 1) lines.push(`Total carat weight: ${fmtCt(r.ct * extra.qty)} ct`);
    lines.push(`Orientation: ${Math.round(extra.orient || 0)}°`, `Colour: ${extra.colourName || 'Colourless'}`, '', 'Estimate based on representative cutting proportions. Actual measurements may vary.');
    return lines.join('\n');
  }
  function promptText(r, extra) {
    const s = BY[r.shape]; extra = extra || {};
    return `Photorealistic studio macro render of a single loose ${extra.colourName ? extra.colourName.toLowerCase() + ' ' : ''}lab-grown diamond, ${s.name.toLowerCase()} ${STYLES[extra.style || s.style].toLowerCase()}, `
      + `${fmtCt(r.ct)} ct, ${fmtMM(r.L)} × ${fmtMM(r.W)} × ${fmtMM(r.D)} mm (length-to-width ${r.ratio.toFixed(2)}, depth ${r.dp.toFixed(1)}%), ${extra.view === 'side' ? 'side profile' : extra.view === '45' ? '45° three-quarter view' : extra.view === 'pavilion' ? 'pavilion view from below' : 'straight top view'}, orthographic, `
      + 'accurate shape-specific facet geometry with sharp facet junctions, crisp table, crown, girdle and pavilion, refractive index 2.417, controlled brilliance, restrained dispersion, natural contrast facets, flawless polish, consistent neutral studio lighting, transparent background, 2000 × 2000 px, no text, no watermark, no shadow, no reflection, no jewellery setting.';
  }

  /** reference acceptance table (spec §19) */
  const ACCEPT_ROUND = [[0.01, 1.40], [0.05, 2.39], [0.10, 3.02], [0.25, 4.09], [0.50, 5.16], [1.00, 6.50], [2.00, 8.19], [3.00, 9.37], [5.00, 11.11], [10.00, 14.00]];
  const PRESETS = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.60, 0.70, 0.75, 0.80, 0.90, 1.00, 1.25, 1.50, 1.75, 2.00, 2.50, 3.00, 3.50, 4.00, 4.50, 5.00, 5.50, 6.00, 6.50, 7.00, 7.50, 8.00, 8.50, 9.00, 9.50, 10.00];
  const CMP_PRESETS = [[0.10, 0.25, 0.50, 0.75, 1.00], [1, 2, 3, 4, 5], [2, 4, 6, 8, 10]];
  const DISCLAIMER = 'Diamond dimensions are estimates based on representative cutting proportions. Actual gemstone measurements may vary.';

  root.GEM = { VERSION, SHAPES, BY, STYLES, COLOURS, ASSETS, ASSET_IDS, VIEW_KEYS, ASSET_INFO, ASSET_RATIO_TOL, loadAssets, assetFits, assetRatio, outline, polyArea, faceArea, dimsFromCarat, caratFromDims, scaleFactor, validate, clampCt, fmtMM, fmtCt,
    specText, promptText, ACCEPT_ROUND, PRESETS, CMP_PRESETS, DISCLAIMER, MIN_CT, MAX_CT };
})(typeof window !== 'undefined' ? window : globalThis);

/* =====================================================================
   Yamie Diamond Size Calculator — UI / state / comparison / calibration / export
   One-way flow: input event → state → compute() → paint outputs (inputs the user is
   typing in are never rewritten) → draw(). No circular updates.
   ===================================================================== */
(function () {
  'use strict';
  const G = window.GEM, R = window.GEMR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } };
  const toast = (t) => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2400); };
  const MAIN = ['round', 'oval', 'pear', 'marquise', 'princess', 'cushion', 'cushion-e', 'emerald', 'asscher', 'radiant', 'radiant-r', 'heart', 'trillion', 'baguette'];
  const SLOT_COL = ['#8f1d2c', '#2f6db5', '#3f8a5a', '#b5651d', '#7b4fa0'];
  const BASE_PPM = 20;                  // spec default: 20 px per mm (CSS px)
  const DEF_CAL = 96 / 25.4;            // CSS reference pixel when the screen is not calibrated

  // ---------------- state ----------------
  const DEF = () => ({ mode: 'A', shape: 'round', ct: 1, qty: 1, ratio: null, dp: null, L: 6.5, W: 6.5, D: 3.88, colour: 'D', style: '', orient: 0, view: 'top', tilt: 0,
    scale: 'fixed', zoom: 1, pan: [0, 0], bg: 'none', ov: { dims: true, grid: true, ruler: true, cross: false, girdle: false, shadow: true },
    cmp: [{ shape: 'round', ct: 0.5 }, { shape: 'round', ct: 1 }, { shape: 'oval', ct: 1 }], overlap: false, useRenders: true });
  let st = Object.assign(DEF(), load('yd_state', {}));
  st.ov = Object.assign(DEF().ov, st.ov || {});
  if (!G.BY[st.shape]) st.shape = 'round';
  let res = null, tool = 'rotate', showAll = false, last = [];
  let cal = load('yd_cal', null);
  // customer view: opened from a link a shop sent (#…&cv=1&shop=…) — staff-only tools hidden
  const CV = (() => { try { const p = new URLSearchParams(location.hash.slice(1)); return p.get('cv') === '1' ? { shop: (p.get('shop') || '').slice(0, 60) } : null; } catch (e) { return null; } })();
  const PUBLIC_URL = 'https://yamie-orders-repairs.netlify.app/diamond/';       // { ppm: CSS px per real mm, method, at }

  // ---------------- compute ----------------
  function compute() {
    const s = G.BY[st.shape];
    if (st.mode === 'B') res = G.caratFromDims(st.shape, st.L, st.W, st.D);
    else if (st.mode === 'C') res = G.dimsFromCarat(st.shape, st.ct, st.ratio || s.refRatio, st.dp || s.dp);
    else res = G.dimsFromCarat(st.shape, st.ct);
    return res;
  }
  const qtyNow = () => Math.max(1, Math.round(st.qty || 1));
  const colourRec = () => G.COLOURS.find((c) => c[0] === st.colour) || G.COLOURS[0];
  const styleNow = () => st.style || G.BY[st.shape].style;

  // ---------------- carat slider (log scale, adaptive) ----------------
  const LMIN = Math.log10(G.MIN_CT), LMAX = Math.log10(G.MAX_CT);
  const ct2s = (ct) => Math.round((Math.log10(ct) - LMIN) / (LMAX - LMIN) * 1000);
  const s2ct = (v) => { const ct = Math.pow(10, LMIN + (LMAX - LMIN) * v / 1000); return snap(ct); };
  const stepFor = (ct) => (ct < 0.1 ? 0.005 : ct < 1 ? 0.01 : ct < 3 ? 0.05 : 0.1);
  function snap(ct) { const s = ct < 0.01 ? 0.001 : ct < 0.1 ? 0.005 : ct < 1 ? 0.01 : ct < 3 ? 0.05 : 0.1; return +G.clampCt(Math.round(ct / s) * s).toFixed(4); }

  // ---------------- paint (outputs only) ----------------
  const focused = (el) => document.activeElement === el;
  const setV = (el, v) => { if (!focused(el)) el.value = v; };
  function paint() {
    compute();
    const s = G.BY[st.shape];
    document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.m === st.mode));
    $('caratCard').hidden = !(st.mode === 'A' || st.mode === 'C');
    $('dimCard').hidden = st.mode !== 'B'; $('propCard').hidden = st.mode !== 'C'; $('cmpCard').hidden = st.mode !== 'D';
    $('shapeCard').hidden = st.mode === 'D';
    $('shapeName').textContent = s.name + (s.status === 'preset' ? '' : ' · estimate');
    document.querySelectorAll('.shp').forEach((b) => b.classList.toggle('on', b.dataset.s === st.shape));
    if (st.mode === 'A' || st.mode === 'C') {
      setV($('ct'), +st.ct.toFixed(4)); setV($('ctSlider'), ct2s(st.ct)); setV($('cents'), +(st.ct * 100).toFixed(2)); setV($('qty'), qtyNow());
      $('preset').value = G.PRESETS.includes(+st.ct.toFixed(2)) && Math.abs(st.ct - +st.ct.toFixed(2)) < 1e-9 ? String(+st.ct.toFixed(2)) : '';
      document.querySelectorAll('#quick button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.c - st.ct) < 1e-9));
    }
    if (st.mode === 'B' && res) { setV($('inL'), +st.L.toFixed(3)); setV($('inW'), +st.W.toFixed(3)); setV($('inD'), +st.D.toFixed(3)); setV($('inDp'), +res.dp.toFixed(1)); setV($('qtyB'), qtyNow()); $('roundHint').hidden = st.shape !== 'round'; }
    if (st.mode === 'C') {
      const r = $('ratio'), d = $('dp');
      r.min = s.ratio[0]; r.max = s.ratio[1]; r.disabled = s.ratio[0] === s.ratio[1];
      d.min = s.depthR[0]; d.max = s.depthR[1];
      setV(r, (st.ratio || s.refRatio).toFixed(2)); setV(d, (st.dp || s.dp).toFixed(1));
      $('ratioV').textContent = (st.ratio || s.refRatio).toFixed(2); $('dpV').textContent = (st.dp || s.dp).toFixed(1) + '%';
    }
    setV($('colour'), st.colour); $('style').value = st.style || ''; setV($('orient'), Math.round(st.orient)); $('orientV').textContent = Math.round(st.orient) + '°';
    $('scale').value = st.scale; $('bg').value = st.bg; $('overlap').checked = !!st.overlap;
    document.querySelectorAll('#ovs input').forEach((i) => { i.checked = !!st.ov[i.dataset.k]; });
    document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === viewName()));
    $('zV').textContent = Math.round(st.zoom * 100) + '%'; $('tool').textContent = tool === 'rotate' ? '⟲ Rotate' : '✥ Pan';
    if (st.mode === 'D') paintSlots(); else paintResults();
    draw();
    if (!CV) store('yd_state', st);
    try { history.replaceState(null, '', '#' + toHash()); } catch (e) { /* sandboxed */ }
  }
  const viewName = () => { const t = ((st.tilt % 360) + 360) % 360; return t < 22 ? 'top' : t < 67 ? '45' : t < 135 ? 'side' : t < 225 ? 'pavilion' : t < 292 ? 'side' : t < 337 ? '45' : 'top'; };
  function paintResults() {
    const r = res, q = qtyNow();
    if (!r || !isFinite(r.ct)) { $('res').innerHTML = '<div class="warns">Enter valid dimensions</div>'; return; }
    const sc = G.scaleFactor(st.shape, r.ct), cell = (l, v, hl) => `<div class="${hl ? 'hl' : ''}"><span>${l}</span><b>${v}</b></div>`;
    const w = G.validate(r);
    $('res').innerHTML = cell('Carat', G.fmtCt(r.ct) + ' ct', 1) + cell('Length', G.fmtMM(r.L) + ' mm', 1) + cell('Width', G.fmtMM(r.W) + ' mm', 1) + cell('Depth', G.fmtMM(r.D) + ' mm')
      + (r.minW ? cell('Narrow end', G.fmtMM(r.minW) + ' mm') : '') + (r.side ? cell('Side (nominal)', G.fmtMM(r.side) + ' mm') : '')
      + cell('Ratio L/W', r.ratio.toFixed(2)) + cell('Depth %', r.dp.toFixed(1) + '%') + cell('Cents', r.cents.toFixed(r.ct < 0.1 ? 2 : 1))
      + cell('Milligrams', r.mg.toFixed(r.ct < 0.1 ? 2 : 1) + ' mg') + cell('Face-up area', r.area.toFixed(2) + ' mm²') + cell('Size vs 1 ct', '×' + (sc).toFixed(3) + ' linear')
      + (q > 1 ? cell('Quantity', q) + cell('Total weight', G.fmtCt(r.ct * q) + ' ct', 1) : '')
      + (w.length ? `<div class="warns">${w.map((x) => '⚠ ' + esc(x)).join('<br>')}</div>` : '');
  }
  function paintSlots() {
    $('slots').innerHTML = st.cmp.map((c, i) => `<div class="slot"><span class="dot" style="background:${SLOT_COL[i]}"></span>
      <select data-i="${i}" data-f="shape">${G.SHAPES.map((s) => `<option value="${s.id}"${s.id === c.shape ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      <input data-i="${i}" data-f="ct" type="number" inputmode="decimal" step="0.01" min="0.001" max="10" value="${+c.ct}" aria-label="Carat">
      <button data-i="${i}" data-f="del" title="Remove"${st.cmp.length < 2 ? ' disabled' : ''}>✕</button></div>`).join('');
    $('cmpAdd').hidden = st.cmp.length >= 5;
    const rs = st.cmp.map((c) => G.dimsFromCarat(c.shape, c.ct));
    $('res').innerHTML = rs.map((r, i) => `<div><span style="color:${SLOT_COL[i]}">● ${esc(G.BY[r.shape].name)}</span><b>${G.fmtCt(r.ct)} ct · ${G.fmtMM(r.L)} × ${G.fmtMM(r.W)} mm</b><small class="muted">Face-up ${r.area.toFixed(2)} mm² · depth ${G.fmtMM(r.D)} mm · ${(r.area / rs[0].area * 100).toFixed(0)}% of first</small></div>`).join('');
  }

  // ---------------- drawing ----------------
  const cv = $('cv');
  function ppmFor(w, h, list) {
    const z = st.zoom;
    if (st.scale === 'actual') return (cal ? cal.ppm : DEF_CAL) * z;
    if (st.scale === 'fit') {
      if (st.mode === 'D' && !st.overlap) { const tw = list.reduce((a, r) => a + Math.max(r.L, r.W), 0) + 1.5 * (list.length + 1); return Math.min(w / tw, (h - 90) / Math.max(...list.map((r) => Math.max(r.L, r.W, r.D)))) * z; }
      const m = Math.max(...list.map((r) => Math.max(r.L, r.W, r.D))); return Math.min(w, h - 70) * 0.62 / m * z;
    }
    return BASE_PPM * z;
  }
  function scene(ctx, w, h, opt) {
    opt = opt || {};
    ctx.clearRect(0, 0, w, h);
    const tint = colourRec()[2];
    const list = st.mode === 'D' ? st.cmp.map((c) => G.dimsFromCarat(c.shape, c.ct)) : res && isFinite(res.ct) ? [res] : [];
    if (!list.length) return;
    const ppm = ppmFor(w, h, list);
    const cx = w / 2 + st.pan[0], cy = h / 2 - 8 + st.pan[1];
    if (!opt.transparent) {
      if (opt.export) { ctx.fillStyle = '#fdf8f6'; ctx.fillRect(0, 0, w, h); }
      if (st.ov.grid && !opt.clean) R.grid(ctx, w, h, cx, cy, ppm);
    }
    if (st.bg !== 'none' && st.mode !== 'D' && !opt.transparent) body(ctx, w, h, cx, cy, ppm);
    const base = { tilt: st.tilt, orient: st.orient, tint, style: st.mode === 'D' ? '' : styleNow(), shadow: st.ov.shadow && !opt.transparent, noAsset: !st.useRenders };
    const sopt = { png: !!opt.png, onload: () => draw() };
    if (st.mode !== 'D') {
      const r = list[0], o = Object.assign({}, base, { shape: r.shape, L: r.L, W: r.W, D: r.D, view: viewName() });
      const info = R.drawStone(ctx, o, cx, cy, ppm, sopt); last = [info];
      if (info && st.ov.girdle) R.girdle(ctx, info, cx, cy, ppm);
      if (info && (st.ov.dims || opt.dims) && !opt.clean) R.dims(ctx, info, o, cx, cy, ppm);
    } else if (st.overlap) {
      const order = list.map((r, i) => [r, i]).sort((a, b) => b[0].area - a[0].area);
      order.forEach(([r, i], k) => { if (k === 0) last = [R.drawStone(ctx, Object.assign({}, base, { shape: r.shape, L: r.L, W: r.W, D: r.D, view: viewName() }), cx, cy, ppm, sopt)]; });
      order.forEach(([r, i]) => outline(ctx, r, cx, cy, ppm, SLOT_COL[i]));
      ctx.save(); ctx.font = '600 12px system-ui,sans-serif'; ctx.textAlign = 'left';
      list.forEach((r, i) => { ctx.fillStyle = SLOT_COL[i]; ctx.fillText(`● ${G.fmtCt(r.ct)} ct ${G.BY[r.shape].name} — ${G.fmtMM(r.L)} × ${G.fmtMM(r.W)} mm · ${r.area.toFixed(1)} mm²`, 12, 60 + i * 18); });
      ctx.restore();
    } else {
      const gap = 1.5 * ppm, widths = list.map((r) => Math.max(r.L, r.W) * ppm), total = widths.reduce((a, b) => a + b, 0) + gap * (list.length - 1);
      let x = cx - total / 2; last = [];
      list.forEach((r, i) => {
        const x0 = x + widths[i] / 2; x += widths[i] + gap;
        last.push(R.drawStone(ctx, Object.assign({}, base, { shape: r.shape, L: r.L, W: r.W, D: r.D, view: viewName() }), x0, cy, ppm, sopt));
        ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = SLOT_COL[i]; ctx.font = '700 13px system-ui,sans-serif';
        const yb = cy + Math.max(r.L, r.W, r.D) * ppm / 2 + 18;
        ctx.fillText(`${G.fmtCt(r.ct)} ct`, x0, yb); ctx.font = '11px system-ui,sans-serif'; ctx.fillStyle = '#5d4a4c';
        ctx.fillText(`${G.fmtMM(r.L)}×${G.fmtMM(r.W)} mm`, x0, yb + 15); ctx.fillText(`${r.area.toFixed(1)} mm²`, x0, yb + 29); ctx.restore();
      });
    }
    if (!opt.transparent && !opt.clean) { if (st.ov.cross) R.crosshair(ctx, w, h, cx, cy); if (st.ov.ruler) R.ruler(ctx, w, h, cx, ppm); }
    if (opt.caption) caption(ctx, w, h, list);
    return ppm;
  }
  function outline(ctx, r, cx, cy, ppm, col) {
    const rot = (x, y) => { const a = st.orient * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath();
    G.outline(r.shape, r.L, r.W, 120).forEach(([x, y], i) => { const [X, Y] = rot(x, y); i ? ctx.lineTo(cx + X * ppm, cy - Y * ppm) : ctx.moveTo(cx + X * ppm, cy - Y * ppm); });
    ctx.closePath(); ctx.stroke(); ctx.restore(); return true;
  }
  function body(ctx, w, h, cx, cy, ppm) {
    ctx.save();
    if (st.bg === 'finger') { // ~18 mm wide finger with a band — illustrative
      const fw = 18 * ppm; const g = ctx.createLinearGradient(cx - fw / 2, 0, cx + fw / 2, 0);
      g.addColorStop(0, '#c99a82'); g.addColorStop(0.5, '#efcfb9'); g.addColorStop(1, '#c39079');
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(cx - fw / 2, -10, fw, h + 20, fw / 2); ctx.fill();
      ctx.fillStyle = 'rgba(212,175,95,.95)'; ctx.fillRect(cx - fw / 2, cy - 1 * ppm, fw, 2 * ppm);
    } else if (st.bg === 'ear') {
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 16 * ppm); g.addColorStop(0, '#f1d3bf'); g.addColorStop(1, '#c89a83');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx + 2 * ppm, cy - 2 * ppm, 11 * ppm, 14 * ppm, -0.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(93,74,76,.85)'; ctx.font = '11px system-ui,sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('Illustrative background — not exact anatomy', 12, h - 40); ctx.restore();
  }
  function caption(ctx, w, h, list) {
    ctx.save(); const fs = Math.max(12, Math.round(w / 70)); ctx.fillStyle = '#2b2224'; ctx.font = `600 ${fs}px system-ui,sans-serif`; ctx.textAlign = 'left';
    const t = st.mode === 'D' ? `Comparison · ${list.map((r) => G.fmtCt(r.ct) + ' ct ' + G.BY[r.shape].name).join(' · ')}`
      : `${G.BY[list[0].shape].name} · ${G.fmtCt(list[0].ct)} ct · ${G.fmtMM(list[0].L)} × ${G.fmtMM(list[0].W)} × ${G.fmtMM(list[0].D)} mm`;
    ctx.fillText(t, fs, fs * 1.8); ctx.font = `${Math.round(fs * 0.75)}px system-ui,sans-serif`; ctx.fillStyle = '#7d6a6c';
    ctx.fillText('Yamie · lab-grown diamond · ' + (last.some((i) => i && i.source === 'asset') ? 'AI-generated illustration scaled to calculated size' : '3D facet model') + ', not a photograph. ' + G.DISCLAIMER, fs, h - fs * 0.9); ctx.restore();
  }
  const WHY = { missing: 'no render for this view yet', style: 'render shows the shape’s standard cut', angle: 'renders exist only for straight views', loading: 'render loading', load: 'render could not be loaded', off: 'renders switched off' };
  function sourceText() {
    const n = last.filter((i) => i && i.source === 'asset').length;
    if (!last.length) return '';
    if (n === last.length) return 'AI-generated illustration (not a photograph), scaled to the calculated size';
    const i = last.find((x) => x && x.source !== 'asset') || {};
    const why = i.why === 'ratio' ? `render proportions ${i.fit.have.toFixed(2)} ≠ ${i.fit.want.toFixed(2)}` : WHY[i.why] || '';
    return (n ? `${n} of ${last.length} illustrated · ` : '') + '3D facet model — not a photographic render' + (why && !n ? ` (${why})` : '');
  }
  let raf = 0;
  function draw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(drawNow); }
  function drawNow() {
    const dpr = Math.min(3, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ppm = scene(ctx, w, h);
    cv.dataset.ppm = ppm ? ppm.toFixed(4) : '';
    const sm = st.scale === 'actual' ? (cal ? 'actual size (calibrated)' : 'actual size — not calibrated, tap the ruler icon') : st.scale === 'fit' ? 'fit to screen' : `${BASE_PPM} px/mm`;
    $('badge').textContent = `${sourceText()} · ${st.scale === 'fixed' ? '' : (ppm ? ppm.toFixed(1) : '–') + ' px/mm · '}${sm}${st.zoom !== 1 ? ' · zoom ' + Math.round(st.zoom * 100) + '%' : ''}`;
  }

  // ---------------- build controls ----------------
  function buildShapes() {
    const ids = showAll ? G.SHAPES.map((s) => s.id) : MAIN.concat(MAIN.includes(st.shape) ? [] : [st.shape]);
    $('shapes').innerHTML = ids.map((id) => { const s = G.BY[id]; return `<button class="shp" data-s="${id}" title="${esc(s.name)}"><canvas></canvas>${esc(s.name)}${s.status === 'preset' ? '' : '<i>estimate</i>'}</button>`; }).join('');
    $('moreShapes').textContent = showAll ? 'Fewer shapes' : `More shapes (${G.SHAPES.length - MAIN.length})`;
    requestAnimationFrame(() => document.querySelectorAll('.shp').forEach((b) => R.thumb(b.querySelector('canvas'), b.dataset.s)));
    document.querySelectorAll('.shp').forEach((b) => b.classList.toggle('on', b.dataset.s === st.shape));
  }
  function build() {
    buildShapes();
    $('preset').innerHTML = '<option value="">—</option>' + G.PRESETS.map((p) => `<option value="${p}">${p.toFixed(2)} ct</option>`).join('');
    $('quick').innerHTML = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5].map((c) => `<button data-c="${c}">${c} ct</button>`).join('');
    $('cmpPresets').innerHTML = G.CMP_PRESETS.map((p, i) => `<button data-p="${i}">${p.join(' / ')} ct</button>`).join('');
    $('colour').innerHTML = G.COLOURS.map((c) => `<option value="${c[0]}">${esc(c[1])}</option>`).join('');
    $('style').innerHTML = '<option value="">Shape default</option>' + Object.entries(G.STYLES).filter(([k]) => k !== 'mixed').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    $('ovs').innerHTML = [['dims', 'Dimensions'], ['grid', 'Grid'], ['ruler', 'Ruler'], ['cross', 'Crosshair'], ['girdle', 'Girdle outline'], ['shadow', 'Shadow']]
      .map(([k, l]) => `<label><input type="checkbox" data-k="${k}">${l}</label>`).join('');
    $('disc').textContent = G.DISCLAIMER;
    paintAssets(); paintSaved();
  }
  function paintAssets() {
    const I = G.ASSET_INFO, V = [['top', 'Top'], ['45', '45°'], ['side', 'Side'], ['pavilion', 'Pavilion']];
    let have = 0, total = 0; const rows = [];
    G.SHAPES.forEach((s) => {
      const set = G.ASSETS[s.id];
      const cells = V.map(([k]) => { total++; const a = set[k]; if (!a || a.status !== 'available') return '<td class="miss">3D model</td>'; have++;
        const low = /low native|contact-sheet/i.test(a.quality) ? ' <small title="' + esc(a.quality) + '">low-res</small>' : '';
        const f = k === 'top' ? G.assetFits(a, s.L, s.W) : { ok: true };
        return `<td>${f.ok ? '✓' : `<span class="miss" title="Render ${f.have.toFixed(2)} vs preset ${f.want.toFixed(2)} — 3D model used">✓ ratio ≠</span>`}${low}</td>`; });
      rows.push(`<tr><td>${esc(s.name)}</td>${cells.join('')}</tr>`);
    });
    $('assets').innerHTML = `<div class="asset">${I.error ? `<p class="miss">Render library not loaded (${esc(I.error)}) — showing the 3D facet model.</p>` : ''}
      <p><b>${have} of ${total}</b> views have a render. Renders are AI-generated photoreal-style illustrations, not photographs or measured stones; each is scaled from its silhouette bounding box to the calculated size, never stretched. A top-view render is used only when its length-to-width is within ${Math.round(G.ASSET_RATIO_TOL * 1000) / 10}% of the calculated stone; otherwise, and for every view marked “3D model”, the true-scale 3D facet model is shown.</p>
      <label class="tg"><input type="checkbox" id="useRenders"${st.useRenders ? ' checked' : ''}> Use renders where available</label>
      <table><tr><th>Shape</th>${V.map(([, l]) => `<th>${l}</th>`).join('')}</tr>${rows.join('')}</table>
      <p class="hint">Previews use WebP; exports use the PNG masters.</p></div>`;
    $('useRenders').onchange = (e) => { st.useRenders = e.target.checked; paint(); };
  }

  // ---------------- events ----------------
  const setCt = (ct) => { if (!(ct > 0) || !isFinite(ct)) return; st.ct = +G.clampCt(ct).toFixed(4); paint(); };
  function wire() {
    $('modes').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; switchMode(b.dataset.m); };
    $('shapes').onclick = (e) => { const b = e.target.closest('.shp'); if (!b) return; setShape(b.dataset.s); };
    $('moreShapes').onclick = () => { showAll = !showAll; buildShapes(); };
    $('ct').oninput = (e) => { const v = parseFloat(e.target.value); if (v > 0) setCt(v); };
    $('ct').onblur = () => paint();
    $('ctSlider').oninput = (e) => setCt(s2ct(+e.target.value));
    $('ctMinus').onclick = () => setCt(+(st.ct - stepFor(st.ct - 1e-9)).toFixed(4));
    $('ctPlus').onclick = () => setCt(+(st.ct + stepFor(st.ct)).toFixed(4));
    $('cents').oninput = (e) => { const v = parseFloat(e.target.value); if (v > 0) setCt(v / 100); };
    $('qty').oninput = $('qtyB').oninput = (e) => { const v = parseInt(e.target.value, 10); if (v >= 1) { st.qty = Math.min(999, v); paint(); } };
    $('preset').onchange = (e) => { if (e.target.value) setCt(+e.target.value); };
    $('quick').onclick = (e) => { const b = e.target.closest('button'); if (b) setCt(+b.dataset.c); };
    const dimIn = (k) => (e) => { const v = parseFloat(e.target.value); if (!(v > 0)) return; st[k] = v; if (G.BY[st.shape].ratio[1] === 1 && (k === 'L' || k === 'W') && st.shape !== 'round') { /* square shapes: keep as typed */ } paint(); };
    $('inL').oninput = dimIn('L'); $('inW').oninput = dimIn('W'); $('inD').oninput = dimIn('D');
    $('inDp').oninput = (e) => { const v = parseFloat(e.target.value); if (v > 0) { st.D = Math.min(st.L, st.W) * v / 100; paint(); } };
    $('ratio').oninput = (e) => { st.ratio = +e.target.value; paint(); };
    $('dp').oninput = (e) => { st.dp = +e.target.value; paint(); };
    $('propReset').onclick = () => { st.ratio = null; st.dp = null; paint(); };
    $('colour').onchange = (e) => { st.colour = e.target.value; paint(); };
    $('style').onchange = (e) => { st.style = e.target.value; paint(); };
    $('orient').oninput = (e) => { st.orient = +e.target.value; paint(); };
    $('scale').onchange = (e) => { st.scale = e.target.value; st.zoom = 1; st.pan = [0, 0]; if (st.scale === 'actual' && !cal) toast('Calibrate this screen for true actual size'); paint(); };
    $('bg').onchange = (e) => { st.bg = e.target.value; paint(); };
    $('ovs').onchange = (e) => { st.ov[e.target.dataset.k] = e.target.checked; paint(); };
    $('views').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.tilt = R.VIEWS[b.dataset.v]; paint(); };
    $('zIn').onclick = () => { st.zoom = Math.min(20, +(st.zoom * 1.25).toFixed(4)); paint(); };
    $('zOut').onclick = () => { st.zoom = Math.max(0.1, +(st.zoom / 1.25).toFixed(4)); paint(); };
    $('vReset').onclick = () => { st.zoom = 1; st.pan = [0, 0]; st.tilt = 0; st.orient = 0; paint(); };
    $('tool').onclick = () => { tool = tool === 'rotate' ? 'pan' : 'rotate'; paint(); };
    // comparison
    $('slots').oninput = (e) => { const i = +e.target.dataset.i, f = e.target.dataset.f; if (f === 'ct') { const v = parseFloat(e.target.value); if (v > 0) { st.cmp[i].ct = G.clampCt(v); paintCmpOnly(); } } };
    $('slots').onchange = (e) => { const i = +e.target.dataset.i, f = e.target.dataset.f; if (f === 'shape') { st.cmp[i].shape = e.target.value; paint(); } if (f === 'ct') paint(); };
    $('slots').onclick = (e) => { const b = e.target.closest('button'); if (b && b.dataset.f === 'del') { st.cmp.splice(+b.dataset.i, 1); paint(); } };
    $('cmpAdd').onclick = () => { if (st.cmp.length < 5) { const last = st.cmp[st.cmp.length - 1] || { shape: 'round', ct: 1 }; st.cmp.push({ shape: last.shape, ct: last.ct }); paint(); } };
    $('cmpPresets').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const sh = (st.cmp[0] || {}).shape || st.shape; st.cmp = G.CMP_PRESETS[+b.dataset.p].map((ct) => ({ shape: sh, ct })); st.scale = 'fit'; st.zoom = 1; paint(); };
    $('overlap').onchange = (e) => { st.overlap = e.target.checked; paint(); };
    $('acts').onclick = (e) => { const b = e.target.closest('button'); if (b) act(b.dataset.a); };
    // stage gestures: drag rotates (orientation / tilt) or pans; wheel & pinch zoom
    const pts = new Map(); let last = null, pinch = 0;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) { st.zoom = Math.max(0.1, Math.min(20, st.zoom * d / pinch)); } pinch = d; paintLight(); return; }
      const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY];
      if (tool === 'pan' || e.shiftKey || e.buttons === 4) st.pan = [st.pan[0] + dx, st.pan[1] + dy];
      else { st.orient = ((st.orient + dx * 0.6) % 360 + 360) % 360; st.tilt = Math.max(0, Math.min(180, st.tilt + dy * 0.6)); }
      paintLight();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; if (!pts.size) paint(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = Math.max(0.1, Math.min(20, st.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); paintLight(); clearTimeout(wire.t); wire.t = setTimeout(paint, 250); }, { passive: false });
    window.addEventListener('resize', draw);
    if ('ResizeObserver' in window) new ResizeObserver(draw).observe(cv);
    // calibration
    $('calBtn').onclick = openCal; $('calX').onclick = () => { $('cal').hidden = true; };
    $('calTabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; calMode = b.dataset.c; paintCal(); };
    $('calS').oninput = (e) => { calPpm = +e.target.value; paintCal(); };
    $('calM').oninput = (e) => { const v = parseFloat(e.target.value); if (v > 4) { calPpm = calBase * 50 / v; paintCal(true); } };
    $('calSave').onclick = () => { cal = { ppm: +calPpm.toFixed(4), method: calMode, at: Date.now() }; store('yd_cal', cal); $('cal').hidden = true; toast('Calibration saved on this device'); paint(); };
    $('custX').onclick = () => { $('custM').hidden = true; };
    $('custName').oninput = $('custLink').onchange = () => { if (!custDirty) $('custMsg').value = custText(); };
    $('custMsg').oninput = () => { custDirty = true; };
    $('custCopy').onclick = () => custSend('copy'); $('custShare').onclick = () => custSend('share'); $('custWa').onclick = () => custSend('wa');
    $('calClear').onclick = () => { cal = null; store('yd_cal', null); $('cal').hidden = true; toast('Calibration cleared'); paint(); };
  }
  function paintLight() { $('orientV').textContent = Math.round(st.orient) + '°'; $('orient').value = Math.round(st.orient); $('zV').textContent = Math.round(st.zoom * 100) + '%'; document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === viewName())); draw(); }
  function paintCmpOnly() { const rs = st.cmp.map((c) => G.dimsFromCarat(c.shape, c.ct)); $('res').querySelectorAll('div').forEach((d, i) => { const r = rs[i]; if (r) d.querySelector('b').textContent = `${G.fmtCt(r.ct)} ct · ${G.fmtMM(r.L)} × ${G.fmtMM(r.W)} mm`; }); draw(); store('yd_state', st); }
  function setShape(id) {
    st.shape = id; st.ratio = null; st.dp = null;
    if (st.mode === 'B') { const r = G.dimsFromCarat(id, res && res.ct > 0 ? res.ct : 1); st.L = r.L; st.W = r.W; st.D = r.D; }
    if (!MAIN.includes(id) && !showAll) buildShapes();
    paint();
  }
  function switchMode(m) {
    if (m === st.mode) return;
    const r = res;
    if (m === 'B' && r) { st.L = +r.L.toFixed(2); st.W = +r.W.toFixed(2); st.D = +r.D.toFixed(2); }
    if ((m === 'A' || m === 'C') && r && st.mode === 'B' && isFinite(r.ct)) st.ct = +G.clampCt(r.ct).toFixed(4);
    if (m === 'C' && r && st.mode !== 'D') { st.ratio = +r.ratio.toFixed(3); st.dp = +r.dp.toFixed(2); }
    if (m === 'A') { st.ratio = null; st.dp = null; }
    if (m === 'D' && st.mode !== 'D' && r && isFinite(r.ct)) { st.cmp[0] = { shape: st.shape, ct: +G.clampCt(r.ct).toFixed(4) }; }
    st.mode = m; st.pan = [0, 0]; paint();
  }

  // ---------------- actions ----------------
  const extra = () => ({ qty: qtyNow(), orient: st.orient, colourName: colourRec()[1], style: styleNow(), view: viewName() });
  async function copy(t, msg) {
    try { await navigator.clipboard.writeText(t); toast(msg); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (x) { toast('Copy not allowed here'); } ta.remove(); }
  }
  function specAll() { return st.mode === 'D' ? st.cmp.map((c, i) => `Stone ${i + 1}\n` + G.specText(G.dimsFromCarat(c.shape, c.ct), extra())).join('\n\n') : G.specText(res, extra()); }
  /** exports use the PNG masters of any renders in view (WebP if a PNG cannot be reached) */
  async function exportCanvas(opt) {
    const w = cv.clientWidth, h = cv.clientHeight, k = Math.max(2, Math.min(4, 2000 / Math.max(w, h)));
    const pngs = last.filter((i) => i && i.source === 'asset' && i.asset.png).map((i) => i.asset.png);
    const got = await Promise.all(pngs.map((u) => R.imgReady(u)));
    if (got.some((x) => !x)) toast('PNG master not reachable — exported from the WebP render');
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const ctx = c.getContext('2d'); ctx.scale(k, k); scene(ctx, w, h, Object.assign({ export: true, png: true }, opt)); return c;
  }
  const fname = (sfx) => { const r = st.mode === 'D' ? null : res; return `yamie-diamond-${r ? G.BY[r.shape].id + '-' + G.fmtCt(r.ct) + 'ct' : 'comparison'}${sfx || ''}.png`; };
  function download(c, name) { c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast('Image saved'); }, 'image/png'); }
  function act(a) {
    if (!res && st.mode !== 'D') return toast('Enter valid values first');
    if (a === 'spec') return copy(specAll(), 'Specification copied');
    if (a === 'prompt') return copy(st.mode === 'D' ? st.cmp.map((c) => G.promptText(G.dimsFromCarat(c.shape, c.ct), extra())).join('\n\n') : G.promptText(res, extra()), 'Render prompt copied');
    if (a === 'png') return exportCanvas({ caption: true }).then((c) => download(c, fname()));
    if (a === 'pngT') return exportCanvas({ transparent: true, clean: true }).then((c) => download(c, fname('-transparent')));
    if (a === 'pngD') return exportCanvas({ caption: true, dims: true }).then((c) => download(c, fname('-dimensions')));
    if (a === 'share') return share();
    if (a === 'cust') return openCust();
    if (a === 'save') return saveCfg();
    if (a === 'reset') { const keep = { scale: st.scale, useRenders: st.useRenders }; st = Object.assign(DEF(), keep); showAll = false; buildShapes(); paint(); toast('Reset'); }
  }
  async function share() {
    const url = location.href.split('#')[0] + '#' + toHash(), text = specAll();
    try {
      const c = await exportCanvas({ caption: true, dims: true }); const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const file = new File([blob], fname(), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Diamond size', text }); return; }
      if (navigator.share) { await navigator.share({ title: 'Diamond size', text, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    copy(text + '\n\n' + url, 'Spec and link copied');
  }
  function saveCfg() {
    const list = load('yd_saved', []);
    const name = st.mode === 'D' ? 'Compare ' + st.cmp.map((c) => G.fmtCt(c.ct)).join('/') + ' ct' : `${G.BY[st.shape].name} ${G.fmtCt(res.ct)} ct`;
    list.unshift({ name, at: Date.now(), st: JSON.parse(JSON.stringify(st)) }); store('yd_saved', list.slice(0, 40)); paintSaved(); toast('Saved: ' + name);
  }
  function paintSaved() {
    const list = load('yd_saved', []); $('savedN').textContent = list.length ? `(${list.length})` : '';
    $('saved').innerHTML = list.length ? list.map((x, i) => `<div class="sv"><span>${esc(x.name)}<small>${new Date(x.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span><button data-l="${i}">Open</button><button data-d="${i}">Delete</button></div>`).join('') : '<p class="muted">Nothing saved yet — use “Save”.</p>';
    $('saved').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const l = load('yd_saved', []);
      if (b.dataset.l != null) { st = Object.assign(DEF(), l[+b.dataset.l].st); buildShapes(); paint(); scrollTo({ top: 0, behavior: 'smooth' }); }
      else { l.splice(+b.dataset.d, 1); store('yd_saved', l); paintSaved(); } };
  }

  // ---------------- share with customer ----------------
  const shopName = () => { try { const b = window.parent !== window && window.parent.BRAND; if (b && b.full) return b.full; } catch (e) { /* cross-origin */ } return (CV && CV.shop) || 'Yamie Fine Jewellery'; };
  const native = () => { try { return window.YamieNative || (window.parent !== window && window.parent.YamieNative) || null; } catch (e) { return window.YamieNative || null; } };
  const phoneDigits = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '0') d = d.slice(1); if (d.length === 10) d = '91' + d; return d.length >= 11 && d.length <= 15 ? d : ''; };
  function stoneLine(r, q) {
    const s = G.BY[r.shape], round = r.shape === 'round' || (s.outline === 'ellipse' && Math.abs(r.L - r.W) < 0.005);
    const size = round ? `${G.fmtMM(r.W)} mm diameter` : `${G.fmtMM(r.L)} × ${G.fmtMM(r.W)} mm`;
    return `• ${s.name}, ${G.fmtCt(r.ct)} ct — ${size}, depth ${G.fmtMM(r.D)} mm` + (q > 1 ? ` (× ${q}, total ${G.fmtCt(r.ct * q)} ct)` : '');
  }
  function custLink() {
    const p = new URLSearchParams(toHash()); p.set('cv', '1'); p.set('shop', shopName());
    return PUBLIC_URL + '#' + p.toString();
  }
  function custText() {
    const name = $('custName').value.trim(), withLink = $('custLink').checked;
    const lines = [st.mode === 'D' ? 'Here is the size comparison we discussed:' : 'Here are the diamond sizes we discussed:'];
    if (st.mode === 'D') st.cmp.forEach((c) => lines.push(stoneLine(G.dimsFromCarat(c.shape, c.ct), 1)));
    else lines.push(stoneLine(res, qtyNow()));
    if (withLink) lines.push('', 'See them at true size, turn and compare: ' + custLink());
    lines.push('', 'Lab-grown diamond sizes are estimates based on standard cutting proportions; actual stones may vary slightly.', '', '— ' + shopName());
    return (name ? `Hello ${name},\n` : 'Hello,\n') + lines.join('\n');
  }
  let custDirty = false;
  function openCust() {
    if (!res && st.mode !== 'D') return toast('Enter valid values first');
    custDirty = false; $('custMsg').value = custText(); $('custM').hidden = false;
    const n = native();
    $('custShare').hidden = !!(n && n.shareWhatsApp) || !(navigator.share);
    $('custHint').textContent = n && n.shareWhatsApp ? 'Opens WhatsApp with the picture and message.' : navigator.canShare ? 'Send on WhatsApp opens the chat with the message; use Share… to send the picture too.' : 'Send on WhatsApp opens the chat with the message.';
  }
  async function custImage() {
    const c = await exportCanvas({ caption: true, dims: true });
    const j = document.createElement('canvas'); j.width = c.width; j.height = c.height; const x = j.getContext('2d');
    x.fillStyle = '#fdf8f6'; x.fillRect(0, 0, j.width, j.height); x.drawImage(c, 0, 0); return j;
  }
  async function custSend(how) {
    const text = $('custMsg').value.trim(), ph = phoneDigits($('custPh').value), img = $('custImg').checked;
    if ($('custPh').value.trim() && !ph) return toast('Check the WhatsApp number');
    if (how === 'copy') return copy(text, 'Message copied');
    const n = native();
    try {
      if (how === 'wa' && n && n.shareWhatsApp) {
        const imgs = img ? [(await custImage()).toDataURL('image/jpeg', 0.88)] : [];
        n.shareWhatsApp(ph, text, JSON.stringify(imgs)); $('custM').hidden = true; return;
      }
      if (how === 'share') {
        const data = { text, title: 'Diamond sizes' };
        if (img) { const c = await custImage(); const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88)); const f = new File([b], fname().replace('.png', '.jpg'), { type: 'image/jpeg' }); if (navigator.canShare && navigator.canShare({ files: [f] })) data.files = [f]; }
        await navigator.share(data); $('custM').hidden = true; return;
      }
      const url = 'https://wa.me/' + ph + '?text=' + encodeURIComponent(text);
      if (n && n.openUrl) n.openUrl(url); else { const w = window.open(url, '_blank', 'noopener'); if (!w) location.href = url; }
      $('custM').hidden = true;
    } catch (e) { if (!(e && e.name === 'AbortError')) toast('Could not share — message copied instead'), copy(text, 'Message copied'); }
  }

  // ---------------- share link (URL hash) ----------------
  function toHash() {
    const p = new URLSearchParams({ m: st.mode, s: st.shape });
    if (st.mode === 'B') { p.set('l', +st.L.toFixed(3)); p.set('w', +st.W.toFixed(3)); p.set('d', +st.D.toFixed(3)); } else p.set('ct', +st.ct.toFixed(4));
    if (st.mode === 'C') { if (st.ratio) p.set('r', +st.ratio.toFixed(3)); if (st.dp) p.set('dp', +st.dp.toFixed(2)); }
    if (st.mode === 'D') p.set('c', st.cmp.map((c) => c.shape + ':' + +(+c.ct).toFixed(4)).join(','));
    if (qtyNow() > 1) p.set('q', qtyNow());
    if (st.mode !== 'D' && viewName() !== 'top') p.set('v', viewName());
    if (CV) { p.set('cv', '1'); if (CV.shop) p.set('shop', CV.shop); }
    return p.toString();
  }
  function fromHash() {
    const h = location.hash.slice(1); if (!h || h.indexOf('=') < 0) return;
    const p = new URLSearchParams(h), n = (k) => parseFloat(p.get(k));
    if (['A', 'B', 'C', 'D'].includes(p.get('m'))) st.mode = p.get('m');
    if (G.BY[p.get('s')]) st.shape = p.get('s');
    if (n('ct') > 0) st.ct = G.clampCt(n('ct'));
    if (n('l') > 0 && n('w') > 0 && n('d') > 0) { st.L = n('l'); st.W = n('w'); st.D = n('d'); }
    st.ratio = n('r') > 0 ? n('r') : null; st.dp = n('dp') > 0 ? n('dp') : null;
    if (n('q') >= 1) st.qty = Math.round(n('q'));
    if (R.VIEWS[p.get('v')] != null) st.tilt = R.VIEWS[p.get('v')];
    if (p.get('c')) { const c = p.get('c').split(',').map((x) => { const [s, ct] = x.split(':'); return { shape: G.BY[s] ? s : 'round', ct: G.clampCt(parseFloat(ct) || 1) }; }).slice(0, 5); if (c.length) st.cmp = c; }
  }

  // ---------------- calibration ----------------
  let calMode = 'card', calPpm = DEF_CAL, calBase = DEF_CAL;
  function openCal() { calPpm = cal ? cal.ppm : DEF_CAL; calBase = calPpm; calMode = (cal && cal.method) || 'card'; $('calS').value = calPpm; $('calM').value = ''; $('cal').hidden = false; paintCal(); }
  function paintCal(fromRuler) {
    document.querySelectorAll('#calTabs button').forEach((b) => b.classList.toggle('on', b.dataset.c === calMode));
    $('calCard').hidden = calMode !== 'card'; $('calRuler').hidden = calMode !== 'ruler';
    const r = $('calRect'); r.style.width = (85.6 * calPpm) + 'px'; r.style.height = (53.98 * calPpm) + 'px';
    $('calLine').style.width = (50 * (fromRuler ? calBase : calPpm)) + 'px';
    if (!focused($('calS'))) $('calS').value = calPpm;
    $('calInfo').textContent = `${calPpm.toFixed(3)} CSS px per mm on this screen${cal ? ` · saved ${new Date(cal.at).toLocaleDateString('en-IN')}` : ' · not calibrated yet'}`;
  }

  // ---------------- embedding (Service Desk / Price Check) ----------------
  function embed() {
    const sp = new URLSearchParams(location.search);
    let parentApi = null; try { parentApi = window.parent !== window && window.parent.YOR ? window.parent.YOR : null; } catch (e) { /* cross-origin */ }
    if (parentApi || sp.get('emb')) document.body.classList.add('emb');
    const back = sp.get('back');
    let closer = null; try { closer = window.parent !== window && typeof window.parent.YD_close === 'function' ? window.parent.YD_close : null; } catch (e) { /* cross-origin */ }
    if (closer) document.body.classList.add('emb');
    if (parentApi) { $('back').hidden = false; $('back').onclick = () => parentApi.show('home'); }
    else if (closer) { $('back').hidden = false; $('back').title = 'Close'; $('back').onclick = () => closer(); }
    else if (back) { $('back').hidden = false; $('back').onclick = () => { if (history.length > 1 && document.referrer && new URL(document.referrer).origin === location.origin) history.back(); else location.href = back; }; }
    window.YOR_go = (a) => { if (a && a.mode) switchMode(a.mode); };
    try { if (parentApi && parentApi.act) document.addEventListener('pointerdown', () => parentApi.act(), { passive: true }); } catch (e) { /* ignore */ }
  }

  // ---------------- boot ----------------
  fromHash();
  if (CV) { st.ov = Object.assign(DEF().ov, { grid: true, ruler: true, dims: true }); }
  build(); wire(); embed(); paint();
  if (CV) { document.body.classList.add('cv'); document.querySelector('.top small').textContent = 'Shared by ' + (CV.shop || 'Yamie Fine Jewellery') + ' · lab-grown diamond sizes'; document.title = 'Diamond sizes · ' + (CV.shop || 'Yamie'); }
  G.loadAssets('assets/').then(() => { buildShapes(); paintAssets(); paint(); });
  window.YD = { st: () => st, res: () => res, ppm: () => +cv.dataset.ppm, last: () => last.map((i) => i && { source: i.source, why: i.why, png: !!i.png, view: i.view }), exportTest: (o) => exportCanvas(o || {}).then((c) => [c.width, c.height]), set: (o) => { Object.assign(st, o); paint(); } };
})();

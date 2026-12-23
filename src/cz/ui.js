// CZ → Diamond Weight Converter: the window used in Orders and in Price Check (needs the engine functions of netlify/lib/cz.mjs in scope).
// CZU.open({ title, sub, groups:[{ id, grp, wt, unit, sg, type, n, rate, mixed, old }], maxG, metalNote, diffG, card, canRate, locked, applyLabel, onApply(groups, { replace }), onClose(applied) })
const CZU = (function () {
  const X = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const inr = (v) => '₹' + (Math.round(v * 100) / 100).toLocaleString('en-IN', Number.isInteger(Math.round(v * 100) / 100) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NAMES = ['Centre Stone', 'Side Stones', 'Halo Stones', 'Pavé Stones'];
  const typeName = (t) => (CZ_TYPES.find((x) => x[0] === t) || ['', ''])[1];
  const trim = (v, dp) => { let s = v.toFixed(dp); if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, ''); return s === '0' && v > 0 ? String(+v.toPrecision(3)) : s; };
  const GEM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 16 3-16M7.5 4 9 9l3-5 3 5 1.5-5"/></svg>';
  let O = null, G = [], cur = 0, el = null, start = '', adv = false, ask = false, uid = 0, back = null;
  const $c = (k) => el.querySelector('[data-c="' + k + '"]');
  const newId = () => 'cz' + Date.now().toString(36) + (uid++).toString(36) + Math.random().toString(36).slice(2, 5);
  function mk(g) {
    g = g || {}; const wt = g.wt === undefined || g.wt === null || g.wt === '' ? '' : g.wt;
    const r = { id: g.id || newId(), grp: g.grp || '', unit: g.unit === 'ct' ? 'ct' : 'g', txt: wt === '' ? '' : trim(+wt, 9), src: wt === '' ? null : { v: +wt, unit: g.unit === 'ct' ? 'ct' : 'g' },
      n: String(g.n || 1), sg: (+g.sg || CZ_SG.def).toFixed(2), type: g.type === 'diamond' ? 'diamond' : 'labgrown', man: {}, mixed: !!g.mixed, old: g.old || null, was: g.was || '' };
    if (wt !== '' && isNaN(+wt)) { r.txt = String(wt); r.src = null; }
    if (g.rate !== '' && g.rate != null && +g.rate > 0) { const a = r.src && czCalc(r.src.v, r.src.unit, r.sg, r.n), c = a && !r.mixed && czRate(O.card, r.type, a.avgCt); if (!c || c.rate !== +g.rate) r.man[r.type] = String(g.rate); }
    return r;
  }
  /** Everything worked out for one group: { blank } | { err, f } | { r, rate, slab } */
  function calc(g) {
    if (g.txt.trim() === '') return { blank: true };
    const w = g.src ? { v: g.src.v } : czNum(g.txt, 6); if (w.err) return { err: w.err, f: 'wt' };
    if (!(w.v > 0)) return { err: 'CZ weight must be more than zero', f: 'wt' };
    const unit = g.src ? g.src.unit : g.unit, n = czCount(g.n), s = czSg(g.sg);
    if (n.err) return { err: n.err, f: 'n' }; if (s.err) return { err: s.err, f: 'sg' };
    const r = czCalc(w.v, unit, s.v, n.v); if (!r) return { err: 'Check the values', f: 'wt' };
    if (O.maxG > 0 && r.czG > O.maxG + 1e-9) return { err: `This is more than ${O.maxNote || 'the gross weight'} (${trim(O.maxG, 3)} g). Enter the stones only, without the metal.`, f: 'wt' };
    const slab = g.mixed ? null : czRate(O.card, g.type, r.avgCt), t = g.man[g.type];
    let rate = slab ? slab.rate : '', rerr = '';
    if (t !== undefined) { if (String(t).trim() === '') rate = ''; else { const q = czNum(String(t).replace(/,/g, ''), 2); if (q.err) rerr = 'Rate: enter a valid amount'; else rate = q.v > 0 ? q.v : ''; } }
    if (rerr) return { err: rerr, f: 'rate', r };
    return { r, wt: w.v, unit, slab, rate, val: rate === '' ? 0 : r.ct * rate, rec: { id: g.id, grp: g.grp, wt: w.v, unit, sg: s.v, type: g.type, n: n.v, rate, mixed: g.mixed } };
  }
  function state() {
    const C = G.map(calc), good = C.filter((c) => c.rec), bad = C.findIndex((c) => c.err);
    const same = good.length > 0 && C.every((c, i) => c.blank || (c.rec && G[i].was && czKey(c.rec) === G[i].was));
    return { C, good, bad, same, ct: good.reduce((t, c) => t + c.r.ct, 0), g: good.reduce((t, c) => t + c.r.g, 0), n: good.reduce((t, c) => t + c.r.n, 0), val: good.reduce((t, c) => t + c.val, 0), noRate: good.filter((c) => c.rate === '').length };
  }
  function draw() {
    const g = G[cur], many = G.length > 1;
    el.querySelector('.czB').innerHTML = `
      ${many ? `<div class="czGs">${G.map((x, i) => `<button type="button" class="czG${i === cur ? ' on' : ''}" data-g="${i}"><b>${X(x.grp || 'Group ' + (i + 1))}</b><small data-gs="${i}"></small></button>`).join('')}<button type="button" class="czG add" data-a="addg">+ Stone group</button></div>` : ''}
      <div class="czCols"><div class="czIn">
        ${many ? `<div class="czF"><label for="czGn">Group name</label><div class="czRow"><input id="czGn" data-c="grp" maxlength="40" list="czNames" value="${X(g.grp)}" placeholder="Group ${cur + 1}"><button type="button" class="czLink" data-a="delg">Remove</button></div><datalist id="czNames">${NAMES.map((n) => `<option value="${n}">`).join('')}</datalist></div>` : ''}
        <div class="czF">${many ? '' : '<button type="button" class="czLink top" data-a="addg">+ Stone group</button>'}<label for="czWt">Total CZ weight</label><div class="czRow"><input id="czWt" class="big" data-c="wt" inputmode="decimal" autocomplete="off" placeholder="0.000" value="${X(g.txt)}" aria-describedby="czEwt">
          <div class="czSeg" role="group" aria-label="Unit">${[['g', 'Grams'], ['ct', 'Carats']].map(([k, l]) => `<button type="button" data-u="${k}" aria-pressed="${g.unit === k}">${l}</button>`).join('')}</div></div>
          <p class="czE" id="czEwt" data-e="wt"></p>${O.metalNote ? `<p class="czH">${X(O.metalNote)}</p>` : ''}
          ${O.diffG > 0 && G.length === 1 && !g.txt ? `<button type="button" class="czLink" data-a="diff">Use gross − net weight: ${trim(O.diffG, 3)} g</button>` : ''}</div>
        <div class="czF"><label for="czN">Number of stones</label><div class="czStep"><button type="button" data-a="n-" aria-label="One stone less">−</button><input id="czN" data-c="n" inputmode="numeric" autocomplete="off" value="${X(g.n)}"><button type="button" data-a="n+" aria-label="One stone more">+</button></div><p class="czE" data-e="n"></p>
          <label class="czChk" data-c="mixw"><input type="checkbox" data-c="mixed" ${g.mixed ? 'checked' : ''}> Stones in this group are different sizes</label></div>
        <div class="czF"><label>Convert to</label><div class="czSeg wide" role="group" aria-label="Convert to">${CZ_TYPES.map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${g.type === k}">${k === 'labgrown' ? 'Lab-Grown (LGD)' : l}</button>`).join('')}</div></div>
        <details class="czAdv" ${adv ? 'open' : ''}><summary>Advanced settings</summary><div class="czF"><label for="czSg">CZ specific gravity (5.60 – 6.00)</label><div class="czStep"><button type="button" data-a="s-" aria-label="Lower">−</button><input id="czSg" data-c="sg" inputmode="decimal" autocomplete="off" value="${X(g.sg)}"><button type="button" data-a="s+" aria-label="Higher">+</button></div><p class="czE" data-e="sg"></p><p class="czH">Diamond specific gravity: 3.52 (fixed)</p></div></details>
      </div><div class="czOut">
        <div class="czRes" aria-live="polite"><span class="czTag">ESTIMATED</span><i class="czGem">${GEM}</i><small data-r="title"></small><div class="czBig"><b data-r="ct"></b><span>ct</span></div>
          <dl><div><dt>Cents</dt><dd data-r="cents"></dd></div><div><dt>Grams</dt><dd data-r="g"></dd></div><div><dt>Stones</dt><dd data-r="n"></dd></div><div><dt>Avg / stone</dt><dd data-r="avg"></dd></div><div><dt>Avg cents</dt><dd data-r="avgc"></dd></div><div><dt>Range</dt><dd data-r="range"></dd></div></dl></div>
        <div class="czPr"><div><span>Diamond weight</span><b data-r="pw"></b></div><div><label for="czRate">Rate per carat</label><span class="czRt">₹<input id="czRate" data-c="rate" inputmode="decimal" autocomplete="off" placeholder="Not set" ${O.canRate === false ? 'disabled' : ''}></span></div><p class="czH" data-r="slab"></p><p class="czE" data-e="rate"></p><div class="tot"><span>Estimated diamond value</span><b data-r="val"></b></div></div>
        <div class="czSum" data-r="sum" hidden></div>
        <p class="czInfo">${X(CZ_NOTE)}</p>
      </div></div>`;
    live(true);
  }
  function live(first) {
    const st = state(), c = st.C[cur], g = G[cur], r = c.r, q = (k) => el.querySelector('[data-r="' + k + '"]'), set = (k, v) => { q(k).textContent = v; };
    el.querySelectorAll('[data-e]').forEach((e) => { e.textContent = c.err && c.f === e.dataset.e ? c.err : ''; });
    ['wt', 'n', 'sg', 'rate'].forEach((k) => { const i = $c(k); if (i) i.setAttribute('aria-invalid', String(!!(c.err && c.f === k))); });
    set('title', typeName(g.type) + ' weight'); set('ct', r ? czFmt(r.ct, 3) : '—'); set('cents', r ? czFmt(r.cents, 2) : '—'); set('g', r ? czFmt(r.g, 4) + ' g' : '—'); set('n', r ? r.n.toLocaleString('en-IN') : '—');
    set('avg', r ? czFmt(r.avgCt, 4) + ' ct' : '—'); set('avgc', r ? czFmt(r.avgCents, 2) : '—'); set('range', r ? `${czFmt(r.min, 3)} – ${czFmt(r.max, 3)} ct` : '—');
    q('ct').style.fontSize = r && czFmt(r.ct, 3).length > 9 ? '30px' : '';
    $c('mixw').hidden = !(+g.n > 1);
    const ri = $c('rate'); if (first || document.activeElement !== ri) ri.value = g.man[g.type] !== undefined ? g.man[g.type] : c.rate ? String(c.rate) : '';
    set('pw', r ? czFmt(r.ct, 3) + ' ct' : '—'); set('val', c.rec && c.rate !== '' ? inr(c.val) : '—');
    const slabT = !r ? '' : g.mixed ? 'Different sizes: the rate card needs one size per group. Add a group for each size, or type the rate.' : c.slab ? (g.man[g.type] !== undefined && c.rate !== c.slab.rate ? `Typed rate · rate card is ${inr(c.slab.rate)} (${c.slab.label} per stone)` : `Rate card: ${c.slab.label} per stone`) : (O.noCard || `No ${typeName(g.type).toLowerCase()} rate for this size. Type one.`);
    set('slab', slabT);
    st.C.forEach((x, i) => { const s = el.querySelector('[data-gs="' + i + '"]'); if (s) s.textContent = x.err ? 'Check' : x.blank ? 'No weight' : czFmt(x.r.ct, 3) + ' ct'; });
    const s = q('sum'); s.hidden = G.length < 2;
    if (G.length > 1) s.innerHTML = `<b>All groups</b><div><span>Diamond weight</span><b>${czFmt(st.ct, 3)} ct · ${st.n.toLocaleString('en-IN')} stones</b></div>${CZ_TYPES.map(([k, l]) => { const a = st.C.filter((x, i) => x.rec && G[i].type === k); return a.length && a.length < st.good.length ? `<div><span>${l}</span><span>${czFmt(a.reduce((t, x) => t + x.r.ct, 0), 3)} ct</span></div>` : ''; }).join('')}<div><span>Diamond value</span><b>${st.good.length > st.noRate ? inr(st.val) : '—'}</b></div>${st.noRate && st.good.length > st.noRate ? `<p class="czH">${st.noRate} group(s) without a rate are not in the value.</p>` : ''}`;
    foot(st);
  }
  const core = (k) => String(k).split('|').slice(0, 5).join('|');   // a new group name alone is not a new conversion
  /** Groups that would change stone details already in the order. */
  const replaced = (st) => st.C.map((c, i) => (c.rec && G[i].old && core(czKey(c.rec)) !== core(G[i].was) ? i : -1)).filter((i) => i >= 0);
  function foot(st) {
    st = st || state();
    const ok = st.good.length > 0 && st.bad < 0 && !st.same && !O.locked, f = el.querySelector('.czFt');
    const rep = replaced(st);
    const why = O.locked ? O.locked : st.same ? 'This conversion is already applied.' : st.bad >= 0 && st.bad !== cur ? `Check ${G[st.bad].grp || 'group ' + (st.bad + 1)}: ${st.C[st.bad].err}` : '';
    if (ask && ok) {
      f.innerHTML = `<div class="czAsk"><b>Replace the existing stone details?</b>${rep.map((i) => `<p>${X(G[i].old)} → ${czFmt(st.C[i].r.ct, 3)} ct ${X(typeName(G[i].type))} (est.)</p>`).join('')}<p class="czH">The CZ stone is taken out of the price; its weight is kept for reference.</p></div><div class="czBt"><button type="button" class="czBtn" data-a="noask">Back</button><button type="button" class="czBtn pri" data-a="apply">Replace</button></div>`;
      return;
    }
    ask = false;
    f.innerHTML = `${why ? `<p class="czW">${X(why)}</p>` : ''}<div class="czBt">${O.onApply ? `<button type="button" class="czBtn pri" data-a="ask" ${ok ? '' : 'disabled'}>${X(O.applyLabel || 'Apply to Order')}</button>` : ''}<button type="button" class="czBtn" data-a="copy" ${st.good.length ? '' : 'disabled'}>Copy Result</button><button type="button" class="czBtn" data-a="reset">Reset</button><button type="button" class="czBtn" data-a="close">Cancel</button></div>`;
  }
  function text() {
    const st = state(), L = ['CZ to diamond weight (estimated)'];
    st.C.forEach((c, i) => { if (!c.rec) return; const r = c.r, g = G[i];
      if (G.length > 1) L.push('', g.grp || 'Group ' + (i + 1));
      L.push(`CZ: ${trim(r.czG, 6)} g (${czFmt(r.czCt, 3)} ct) · ${r.n} stone${r.n > 1 ? 's' : ''} · SG ${(+g.sg).toFixed(2)}`, `${typeName(g.type)}: ${czFmt(r.ct, 3)} ct · ${czFmt(r.cents, 2)} cents · ${czFmt(r.g, 4)} g`, `Per stone: ${czFmt(r.avgCt, 4)} ct · ${czFmt(r.avgCents, 2)} cents`, `Range: ${czFmt(r.min, 3)} – ${czFmt(r.max, 3)} ct`);
      if (c.rate !== '') L.push(`Rate: ${inr(c.rate)}/ct · Value: ${inr(c.val)}`); });
    if (st.good.length > 1) L.push('', `Total: ${czFmt(st.ct, 3)} ct · ${st.n} stones` + (st.val && !st.noRate ? ` · ${inr(st.val)}` : ''));
    L.push('', CZ_NOTE); return L.join('\n');
  }
  function say(t) { if (O.toast) O.toast(t); }
  async function copy() {
    const t = text(); let ok = false;
    try { if (O.copy && O.copy(t)) ok = true; else if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); ok = true; } } catch (e) { /* fall through */ }
    if (!ok) { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; el.appendChild(a); a.select(); try { ok = document.execCommand('copy'); } catch (e) { /* blocked */ } a.remove(); }
    say(ok ? 'Result copied' : 'Copy is blocked here');
  }
  function apply() {
    const st = state(); if (!st.good.length || st.bad >= 0 || st.same || O.locked || el.dataset.done) return;
    el.dataset.done = '1';   // a second tap cannot apply it twice
    const out = st.C.map((c) => c.rec).filter(Boolean), fn = O.onApply; close(true); fn(out);
  }
  function close(applied) { if (!el) return false; const f = O.onClose; el.remove(); el = null; document.removeEventListener('keydown', key, true); if (back && back.focus) try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } if (f) f(!!applied); return true; }
  function key(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const a = [...el.querySelectorAll('button:not(:disabled),input:not(:disabled),summary')].filter((x) => x.offsetParent), i = a.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); a[a.length - 1].focus(); } else if (!e.shiftKey && i === a.length - 1) { e.preventDefault(); a[0].focus(); }
  }
  function click(e) {
    if (e.target === el) return close();
    const b = e.target.closest('button'); if (!b) return; const g = G[cur], d = b.dataset;
    if (d.g !== undefined) { cur = +d.g; ask = false; return draw(); }
    if (d.u) { if (d.u !== g.unit) { const w = g.src || (czNum(g.txt, 6).v !== undefined ? { v: czNum(g.txt, 6).v, unit: g.unit } : null); g.unit = d.u; if (w) { g.src = w; g.txt = trim(w.unit === g.unit ? w.v : g.unit === 'ct' ? w.v * 5 : w.v / 5, 6); } draw(); } return; }
    if (d.t) { g.type = d.t; ask = false; el.querySelectorAll('[data-t]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.t === d.t))); return live(true); }
    const step = (k, by) => { if (k === 'n') { const n = czCount(g.n); g.n = String(Math.max(1, (n.v || Math.floor(+g.n) || 1) + by)); } else { const v = +g.sg || CZ_SG.def; g.sg = Math.min(CZ_SG.max, Math.max(CZ_SG.min, Math.round((v + by * CZ_SG.step) * 100) / 100)).toFixed(2); } $c(k).value = g[k]; ask = false; live(); };
    switch (d.a) {
      case 'n-': return step('n', -1); case 'n+': return step('n', 1); case 's-': return step('sg', -1); case 's+': return step('sg', 1);
      case 'diff': g.unit = 'g'; g.txt = trim(O.diffG, 6); g.src = { v: +g.txt, unit: 'g' }; return draw();
      case 'addg': { if (G.length === 1 && !G[0].grp) G[0].grp = NAMES[0]; const used = G.map((x) => x.grp); G.push(mk({ grp: NAMES.find((n) => !used.includes(n)) || 'Group ' + (G.length + 1), type: g.type, sg: g.sg })); cur = G.length - 1; ask = false; draw(); return $c('wt').focus(); }
      case 'delg': if (g.old) { say('This stone is in the order. Remove it in Stone Details.'); return; } G.splice(cur, 1); cur = Math.max(0, cur - 1); return draw();
      case 'copy': return copy(); case 'close': return close();
      case 'reset': G = JSON.parse(start); cur = Math.min(cur, G.length - 1); ask = false; adv = false; return draw();
      case 'noask': ask = false; return foot();
      case 'ask': { const st = state(); if (replaced(st).length) { ask = true; return foot(st); } return apply(); }
      case 'apply': return apply();
    }
  }
  function input(e) {
    const k = e.target.dataset.c, g = G[cur]; if (!k) return; ask = false;
    if (k === 'wt') { g.txt = e.target.value.trim(); g.src = null; } else if (k === 'mixed') g.mixed = e.target.checked; else if (k === 'rate') { if (e.target.value.trim() === '' && !g.mixed) delete g.man[g.type]; else g.man[g.type] = e.target.value; }
    else g[k] = e.target.value;
    if (k === 'grp') { const b = el.querySelector('[data-g="' + cur + '"] b'); if (b) b.textContent = g.grp || 'Group ' + (cur + 1); }
    live();
  }
  function open(opt) {
    if (el) close(); O = opt || {}; ask = false; adv = false; back = document.activeElement;
    G = (O.groups && O.groups.length ? O.groups : [{}]).map(mk); cur = Math.min(Math.max(0, O.focus || 0), G.length - 1); start = JSON.stringify(G);
    el = document.createElement('div'); el.className = 'czBg';
    el.innerHTML = `<div class="czBox" role="dialog" aria-modal="true" aria-label="CZ to diamond weight"><div class="czHd"><i>${GEM}</i><div><h2>CZ to Diamond Weight</h2>${O.sub ? `<small>${X(O.sub)}</small>` : ''}</div><button type="button" class="czX" data-a="close" aria-label="Close">✕</button></div><div class="czB"></div><div class="czFt"></div></div>`;
    el.addEventListener('click', click); el.addEventListener('input', input); el.addEventListener('toggle', (e) => { if (e.target.classList.contains('czAdv')) adv = e.target.open; }, true);
    document.addEventListener('keydown', key, true); document.body.appendChild(el); draw();
    if (!G[cur].txt && !('ontouchstart' in window)) $c('wt').focus(); else el.querySelector('.czX').focus({ preventScroll: true });
  }
  /** Rate card editor (₹ per carat by stone size, natural and lab-grown apart). get() returns the card, or throws a message. */
  function rates(box, card) {
    const c = czCard(card), D = { natural: c.natural.map((r) => ({ ...r })), lab: c.lab.map((r) => ({ ...r })) };
    const pr = () => { box.innerHTML = [['natural', 'Natural Diamond'], ['lab', 'Lab-Grown Diamond']].map(([k, l]) => `<div class="czRc"><h4>${l}</h4>${D[k].length ? '<div class="czRr hd"><span>One stone up to (ct)</span><span>₹ per carat</span><span></span></div>' : '<p class="czH">No rates yet.</p>'}${D[k].map((r, i) => `<div class="czRr"><input inputmode="decimal" data-k="${k}" data-i="${i}" data-f="upto" value="${X(r.upto)}" placeholder="any bigger" aria-label="${l}: up to carat"><input inputmode="decimal" data-k="${k}" data-i="${i}" data-f="rate" value="${X(r.rate)}" aria-label="${l}: rupees per carat"><button type="button" data-d="${k}:${i}" aria-label="Remove">✕</button></div>`).join('')}<button type="button" class="czLink" data-n="${k}">+ Add size</button></div>`).join('') + '<p class="czH">The converter picks the row by the average weight of one stone in the group. Leave “up to” blank for all bigger stones.</p>'; };
    box.oninput = (e) => { const d = e.target.dataset; if (d.f) D[d.k][+d.i][d.f] = e.target.value; };
    box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.n) D[b.dataset.n].push({ upto: '', rate: '' }); else if (b.dataset.d) { const [k, i] = b.dataset.d.split(':'); D[k].splice(+i, 1); } else return; pr(); };
    pr();
    return { get() { for (const [k, l] of [['natural', 'Natural'], ['lab', 'Lab-grown']]) { const seen = {}; for (const r of D[k]) { const u = String(r.upto).trim(), a = czNum(u, 4), b = czNum(String(r.rate).replace(/,/g, ''), 2); if (a.err || a.v === 0) throw new Error(l + ': check “up to” carat'); if (b.err || !(b.v > 0)) throw new Error(l + ': enter the rate per carat'); if (seen[u === '' ? 'x' : +u]) throw new Error(l + ': two rows for the same size'); seen[u === '' ? 'x' : +u] = 1; r.rate = String(r.rate).replace(/,/g, ''); } } return czCard(D); } };
  }
  return { open, close: () => close(false), isOpen: () => !!el, rates, inr, typeName, names: NAMES };
})();

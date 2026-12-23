// ======================================================================
// CZ → diamond weight converter in Orders. Engine: netlify/lib/cz.mjs, window: src/cz/ui.js (CZU).
// An applied conversion turns the CZ stone row into a diamond row (never both), marked estimated:
//   s.cz  = the conversion (original CZ weight + unit, SG, type, count, estimated ct / g / cents, average, rate, value, time, staff, orig = the CZ row)
//   s.act = { ct, at, by } the actual diamond weight, typed at receiving or in Final price; s.cz keeps the estimate.
// ======================================================================
const czIsDia = (t) => t === 'diamond' || t === 'labgrown';
const czCan = (s) => s.type === 'synthetic' && !/moissanite/i.test(s.gem || '');
/** Carats used for pricing: actual weight, else the full-precision estimate (s.ct is its rounded text), else what was typed. */
const czQty = (s) => (s.act ? num(s.act.ct) : s.cz && String(s.ct) === s.cz.shown ? num(s.cz.ct) : num(s.ct));
const czCtTx = (s) => (s.ct ? s.ct + ' ct' + (s.cz && !s.act ? ' (est.)' : '') : '');
const czAny = (items) => (items || []).some((it) => (it.stones || []).some((s) => s.cz && !s.act));
const czMissing = (items) => (items || []).some((it) => (it.stones || []).some((s) => s.cz && !s.act));
const czWtTx = (c) => (c.unit === 'ct' ? c.wt + ' ct' : c.wt + ' g');
const czDescr = (s) => { const w = num(s.wtg) ? s.wtg + ' g' : num(s.ct) ? s.ct + ' ct' : ''; return ['CZ', w, num(s.pcs) ? s.pcs + ' pc' : '', stoneCharge(s) ? rupee(stoneCharge(s)) : ''].filter(Boolean).join(' · '); };
const czCopy = (t) => { if (NATIVE && NATIVE.copy) { NATIVE.copy(t); return true; } return false; };
const czRateNo = () => (S.diaRates ? '' : 'No diamond rates set yet (More → Diamond rates). Type the rate.');

/** Keep the conversion record in step when staff change count, rate or type in the stone form. */
function czSync(s, k) {
  if (!s.cz || !['pcs', 'rate', 'unit', 'type'].includes(k)) return;
  try { const r = czRecord(Object.assign({}, s.cz, { type: s.type, n: s.pcs, rate: s.unit === 'ct' ? s.rate : '', grp: s.grp })); s.cz = Object.assign({}, s.cz, r); } catch (e) { /* half-typed */ }
}
function stType(i, j, k, u) {
  const it = wiz.o.items[i], s = it.stones[j];
  if (s.type === k) return;
  if (s.cz && !czIsDia(k)) { if (!confirm('Undo the conversion and put the CZ stone back?')) return; it.stones[j] = clone(s.cz.orig || Object.assign(newCz(), { pcs: s.pcs })); it.stones[j].type = k; it.stones[j].unit = k === 'synthetic' ? it.stones[j].unit || u : u; }
  else if (s.cz) {   // natural ↔ lab-grown: same weight, its own rate
    const a = !s.cz.mixed && czRate(S.diaRates, k, s.cz.avgCt); s.type = k; s.rate = a ? a.rate : ''; s.unit = 'ct'; czSync(s, 'type');
  } else { s.type = k; s.unit = u; }
  keepDraft(); wizItems();
}
const newCz = () => ({ type: 'synthetic', gem: '', shape: 'Round', size: '', ct: '', pcs: 1, wtg: '', quality: '', colour: '', setting: '', unit: 'pc', rate: '', charge: '' });
function czUndo(i, j) {
  const it = wiz.o.items[i], s = it.stones[j];
  if (!confirm('Put the original CZ stone back? The diamond weight and rate are removed.')) return;
  if (s.cz.orig) it.stones[j] = clone(s.cz.orig); else it.stones.splice(j, 1);
  keepDraft(); wizItems(); toast('CZ stone restored');
}
/** The line under a stone in the stone form: convert button, or the conversion it came from. */
function czRow(i, j, s) {
  if (s.cz) return `<div class="czRef"><b>ESTIMATED</b> from CZ ${esc(czWtTx(s.cz))} · SG ${num(s.cz.sg).toFixed(2)} · ${czFmt(s.cz.avgCt, 4)} ct each<br><span>${esc(CZ_NOTE)}</span><div class="choiceRow"><button class="btn small soft" onclick="czOpen(${i},${j})">Edit conversion</button><button class="btn small secondary" onclick="czUndo(${i},${j})">Restore CZ</button></div></div>`;
  return czCan(s) ? `<button class="btn small soft" style="margin-top:8px" onclick="czOpen(${i},${j})">Convert CZ Weight</button>` : '';
}
/** Converter for one item: every CZ stone (and every earlier conversion) is a stone group. */
function czOpen(i, j) {
  const it = wiz.o.items[i], rows = it.stones.filter((s) => s.cz || czCan(s)), map = {};
  const groups = rows.map((s) => {
    const id = s.cz ? s.cz.id : 'cz' + uid(); map[id] = s;
    if (s.cz) return { id, grp: s.grp, wt: s.cz.wt, unit: s.cz.unit, sg: s.cz.sg, type: s.type, n: s.pcs || s.cz.n, rate: s.rate, mixed: s.cz.mixed, old: `${stoneLabel(s.type)} · ${czCtTx(s)}`, was: String(s.ct) === s.cz.shown && s.unit === 'ct' ? czKey(Object.assign({}, s.cz, { n: s.pcs, rate: s.rate, type: s.type, grp: s.grp })) : '' };
    const g = num(s.wtg) > 0 ? { wt: s.wtg, unit: 'g' } : num(s.ct) > 0 ? { wt: s.ct, unit: 'ct' } : { wt: '', unit: 'g' };
    return Object.assign(g, { id, grp: s.grp || '', n: Math.max(1, Math.round(num(s.pcs)) || 1), old: g.wt || num(s.rate) || num(s.charge) ? czDescr(s) : null });
  });
  const diff = num(it.gwt) > 0 && num(it.wt) > 0 ? Math.round((num(it.gwt) - num(it.wt)) * 1000) / 1000 : 0;
  CZU.open({
    sub: `Item ${i + 1}${it.product ? ' · ' + it.product : ''}`, groups, focus: j === undefined ? 0 : rows.indexOf(it.stones[j]), maxG: num(it.gwt), diffG: rows.some((s) => s.cz) ? 0 : diff,
    metalNote: num(it.qty) > 1 ? `Stones in one piece only (the order has ${it.qty} pieces), without the metal.` : 'Stones only, without the metal.',
    card: S.diaRates, noCard: czRateNo(), canRate: can('enquiry') || me.role === 'admin', toast, copy: czCopy,
    onApply(list) {
      let n = 0;
      list.forEach((c) => {
        const old = map[c.id], k = groups.find((g) => g.id === c.id);
        if (old && k.was && k.was === czKey(c)) return;   // unchanged: keep who converted it and when
        const s = czStone(c, old); s.cz.at = Date.now(); s.cz.by = me.name; s.cz.byId = me.id;
        const at = it.stones.indexOf(old); if (at >= 0) it.stones[at] = s; else it.stones.push(s); n++;
      });
      keepDraft(); wizItems();
      const t = it.stones.filter((s) => s.cz);
      toast(`Applied: ${czFmt(t.reduce((a, s) => a + czQty(s), 0), 3)} ct estimated` + (t.some((s) => !num(s.rate)) ? ' · diamond rate not set' : ''));
    },
  });
}
/** Opened from Tools (shell sidebar, More): not tied to an item; Apply starts an enquiry with these stones. */
function czTools() {
  if (!can('enquiry')) return toast('Your role cannot create enquiries');
  const shell = EMB && !document.querySelector('.view.active#vNew');
  CZU.open({
    sub: 'Quick calculation', groups: [{}], metalNote: 'Stones only, without the metal.', card: S.diaRates, noCard: czRateNo(), canRate: true, toast, copy: czCopy,
    onApply(list) {
      const it = newItem(); it.design = 'custom';
      it.stones = list.map((c) => { const s = czStone(c, null); s.cz.at = Date.now(); s.cz.by = me.name; s.cz.byId = me.id; return s; });
      const d = load('yod_draft', null), open = cur.view === 'vNew' && wiz.o ? wiz.o : d && !d.id ? d : null;
      if (open && confirm(`Add this as a new item to the ${wiz.id && open === wiz.o ? 'order' : 'unsaved enquiry'} of ${(open.cust || {}).name || 'the customer'} you have open? Cancel starts a new enquiry.`)) {
        if (open !== wiz.o) { wiz.o = open; wiz.id = null; }
        if (wiz.o.items.length === 1 && !wiz.o.items[0].product && !wiz.o.items[0].stones.length) wiz.o.items = [it]; else wiz.o.items.push(it);
        wiz.step = 1; keepDraft(); go('vNew');
      } else { newEnquiry(it); keepDraft(); }
      toast('Diamond weight added. Fill in the item.');
    },
    onClose(applied) { if (!applied && shell) EMB.show('home'); },
  });
}

// ---------------- estimated and actual weight ----------------
const czPct = (s) => { const e = num(s.cz.ct); return e ? (num(s.act.ct) - e) * 100 / e : 0; };
const czCmpTx = (s) => (s.act ? `Actual ${s.act.ct} ct · estimated ${s.cz.shown} ct (${czPct(s) >= 0 ? '+' : ''}${czPct(s).toFixed(1)}%)` : `Estimated ${s.cz.shown} ct · actual not entered`);
const czInfo = (s) => (s.cz ? `<p class="hint" style="margin:0 0 6px">Converted from CZ ${esc(czWtTx(s.cz))} · SG ${num(s.cz.sg).toFixed(2)}${s.cz.by ? ' · ' + esc(s.cz.by) + ' ' + dtt(s.cz.at) : ''}</p>` : '');
/** Overview card: diamond weight, rate and value for each group, and the total; estimate against actual once it is known. */
function czCompare(o) {
  const fin = lastOf(o.finals), src = fin ? fin.items || o.items : o.items, rows = [];
  (src || []).forEach((it, i) => (it.stones || []).forEach((s) => s.cz && rows.push({ s, q: Math.max(1, num(it.qty)), t: ((src.length > 1 ? `Item ${i + 1} · ` : '') + (s.grp || stoneLabel(s.type))) })));
  if (!rows.length) return '';
  const act = rows.every((r) => r.s.act), sum = (fn) => rows.reduce((t, r) => t + fn(r.s) * r.q, 0);
  return `<div class="card"><h3>Diamond weight <span class="badge">${act ? 'ACTUAL' : 'ESTIMATED'}</span></h3>
    ${rows.map((r) => `<div class="kv"><span>${esc(r.t)}<br><small>${esc(stoneLabel(r.s.type))} · ${esc(String(r.s.pcs || r.s.cz.n))} pc · CZ ${esc(czWtTx(r.s.cz))}</small></span><span><b>${esc(r.s.act ? r.s.act.ct : r.s.cz.shown)} ct</b>${num(r.s.rate) ? ` × ${rupee(num(r.s.rate))} = ${CZU.inr(stoneCharge(r.s))}` : '<br><small>rate not set</small>'}<br><small>${esc(czCmpTx(r.s))}</small></span></div>`).join('')}
    <div class="kv tot"><span>Total diamond</span><span>${czFmt(sum(czQty), 3)} ct · ${CZU.inr(sum(stoneCharge))}</span></div>
    ${act ? `<p class="hint">Estimate was ${czFmt(sum((s) => num(s.cz.ct)), 3)} ct.</p>` : `<p class="hint">${esc(CZ_NOTE)}</p>`}</div>`;
}
/** Typed actual weight on a stone; blank puts the estimate back. */
function czSetAct(s, v, by, at) {
  const t = String(v).trim(), n = czNum(t, 6);
  if (n.blank) { delete s.act; delete s._bad; s.ct = s.cz.shown; s.wtg = czFmt(s.cz.g, 4); return; }
  if (n.err || !(n.v > 0)) { s._bad = t; return; }
  delete s._bad; s.act = { ct: n.v, at: at || Date.now(), by: by || me.name }; s.ct = String(n.v); s.wtg = czFmt(n.v / 5, 4);
}
const czBadAct = () => { for (const id in FN.items) if ((FN.items[id].stones || []).some((s) => s._bad !== undefined)) return 'Actual diamond weight: enter a valid number'; return ''; };
function czFnRow(id, k, s) {
  return `<div class="fnStone czFn"><p class="hint"><b>${esc(s.grp || stoneLabel(s.type))}</b> · ${esc(stoneLabel(s.type))} · ${esc(String(s.pcs || s.cz.n))} pc · estimated <b>${esc(s.cz.shown)} ct</b> from CZ ${esc(czWtTx(s.cz))}</p>
  <label><span>Actual weight (ct)</span><input inputmode="decimal" placeholder="est. ${esc(s.cz.shown)}" value="${s.act ? esc(String(s.act.ct)) : ''}" oninput="fnSet('${id}',${k},'q',this.value)"></label>
  <label><span>Rate ₹ per ct</span><input inputmode="decimal" value="${s.rate === '' || s.rate == null ? '' : esc(String(s.rate))}" oninput="fnSet('${id}',${k},'rate',this.value)"></label>
  <label><span>Amount ₹</span><input inputmode="decimal" id="fnSA_${id}_${k}" value="${stoneCharge(s) || ''}" oninput="fnSet('${id}',${k},'amt',this.value)"></label>
  <button onclick="FN.items['${id}'].stones.splice(${k},1);fnItems();fnLive()" title="Remove stone">✕</button></div>`;
}
const czRecvHtml = (it) => (it.stones || []).filter((s) => s.cz).map((s) => `<div class="field"><label>Actual diamond weight (ct) · ${esc(s.grp || stoneLabel(s.type))}</label><input id="rcD_${it.id}_${s.cz.id}" inputmode="decimal" placeholder="estimated ${esc(s.cz.shown)}; can be entered later"></div>`).join('');
/** { stone id: carats } typed at receiving, or a message when one is not a valid weight. */
function czRecvRead(o) {
  const d = {};
  for (const it of o.items) for (const s of it.stones || []) if (s.cz) { const n = czNum(f(`rcD_${it.id}_${s.cz.id}`), 6); if (n.blank) continue; if (n.err || !(n.v > 0)) return 'Actual diamond weight: enter a valid number'; d[s.cz.id] = n.v; }
  return d;
}
function czFromRecv(it, rc) {
  if (!rc.dia) return;
  it.stones = clone(it.stones || []);
  it.stones.forEach((s) => { const v = s.cz && rc.dia[s.cz.id]; if (v && (!s.act || num(rc.at) > num(s.act.at))) czSetAct(s, v, rc.by, rc.at); });
}
/** Final price, product tag scanned: the tag's stone weight is the actual weight when there is one group; with more, staff type each. */
function czFromTag(stones, t) {
  const c = stones.filter((s) => s.cz); if (t.sw == null) return '';
  const ct = t.swUnit === 'g' ? num(t.sw) * 5 : num(t.sw);
  if (stones.length === 1 && c.length === 1 && ct > 0) { czSetAct(c[0], String(Math.round(ct * 1e6) / 1e6)); return 'actual diamond weight'; }
  setTimeout(() => toast(`Tag stone weight ${czFmt(ct, 3)} ct is for all groups. Enter each group's actual weight.`), 900); return '';
}

// ---------------- More → Diamond rates ----------------
const czRatesTx = () => { const c = czCard(S.diaRates); return c.natural.length + c.lab.length ? `Natural ${c.natural.length} size(s) · lab-grown ${c.lab.length} size(s)` : 'Not set yet · used by the CZ converter'; };
let _czR = null;
function subDia() {
  $('subBody').innerHTML = `<div class="card czRl"><h3>Diamond rates per carat</h3><p class="sub">Used when CZ is converted to diamond. Natural and lab-grown are priced apart. Existing orders keep their rates.</p><div id="czRb"></div>
    <button class="btn block" onclick="czRatesSave()">Save diamond rates</button><button class="btn secondary block" style="margin-top:8px" onclick="czRatesPull()">Copy from Price Check</button></div>`;
  _czR = CZU.rates($('czRb'), S.diaRates);
}
function czRatesSave() { let c; try { c = _czR.get(); } catch (e) { return toast(e.message); } cfgCall('diarates', { card: c }, 'Diamond rates saved'); }
async function czRatesPull() {
  try { const d = await api('diarates-pc'); if (!d.card) return toast('Price Check has no diamond rates by size yet'); _czR = CZU.rates($('czRb'), d.card); toast('Copied. Check them, then save.'); } catch (e) { toast(isNet(e) ? 'No internet' : e.message); }
}

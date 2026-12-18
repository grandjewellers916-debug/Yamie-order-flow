// ======================================================================
// New stock (Grand) — label info: after a bill is received the owner groups items,
// sets NLC (landing cost), wastage, FVA and stone charges per touch / weight range.
// The rows form a label checklist for the tagging staff: tick, print, share.
// Stored on the bill as b.lbl (server: np/lbl). Optional — bills work without it.
// ======================================================================
const nsLblCan = () => can('nsLabel');
const nsLblOn = (b) => b && b.brand === 'grand';
const nsTouch = (l) => (+l.mk ? String(+l.mk) : '');
const nsPerPc = (l) => { const p = Math.max(1, +l.pcs || 1); return Math.round(((+l.gross || 0) / p) * 1000) / 1000; };
const nsRange = (r) => (r.wmin !== '' && r.wmax !== '' && +r.wmin !== +r.wmax ? `${nsg3(r.wmin)} – ${nsg3(r.wmax)} g` : r.wmin !== '' || r.wmax !== '' ? `${nsg3(r.wmin !== '' ? r.wmin : r.wmax)} g` : '—');
const nsLblRows = (b) => (b.lbl || []);
// shop item names: saved list (grows as new names are typed) + product list
const nsShopItems = () => { const a = (NS.shopItems || []).concat((S.lists && S.lists.products) || []); return a.filter((x, k) => x && a.findIndex((y) => String(y).toLowerCase() === String(x).toLowerCase()) === k); };
const nsLblTaken = (b, skip) => { const m = {}; nsLblRows(b).forEach((r, k) => { if (r.id !== skip) (r.lines || []).forEach((i) => { m[i] = k + 1; }); }); return m; };

// ---- section inside the open bill card ----
function nsLblHtml(b) {
  if (!nsLblOn(b)) return '';
  const rows = nsLblRows(b), taken = nsLblTaken(b), left = b.lines.filter((l, i) => !taken[i]).length, done = rows.filter((r) => r.done).length;
  return `<div class="nsLbl"><div class="nsLblHd"><b>🏷 Label info</b> <small class="hint" style="margin:0">optional · ${rows.length ? `${done}/${rows.length} labelled` : 'not set'}${rows.length && left ? ` · ${left} item${left === 1 ? '' : 's'} without values` : ''}</small></div>
    ${rows.length ? `<div class="nsTblW"><table class="gTbl nsLblT"><tr><th></th><th>Touch</th><th>Item</th><th>Shop item</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th>${nsLblCan() ? '<th></th>' : ''}</tr>
      ${rows.map((r) => `<tr class="${r.done ? 'done' : ''}"><td><label class="nsTick" title="${r.done ? esc('Labelled by ' + r.done.by) : 'Mark labelled'}"><input type="checkbox" ${r.done ? 'checked' : ''} onchange="nsLblTick('${b.id}','${r.id}',this.checked)"></label></td><td>${esc(r.touch || '—')}</td><td><b>${esc(r.item)}</b><br><small>${(r.lines || []).length} entr${(r.lines || []).length === 1 ? 'y' : 'ies'} · ${r.pcs || 0} pc${r.done ? ' · ✓ ' + esc(r.done.by) : ''}</small></td><td>${esc(r.shop || '—')}</td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td>${nsLblCan() ? `<td><button class="btn small soft" onclick="nsLblSheet('${b.id}','${r.id}')">✎</button></td>` : ''}</tr>`).join('')}</table></div>` : `<p class="hint" style="margin:4px 0 8px">${nsLblCan() ? 'Set NLC, FVA, wastage and stone charges for each item.' : 'The owner has not set label info for this bill yet.'}</p>`}
    <div class="actions" style="flex-wrap:wrap">${nsLblCan() ? `<button class="btn small" onclick="nsLblSheet('${b.id}')">${rows.length ? '✎ Edit label info' : '＋ Set label info'}</button>` : ''}${rows.length ? `<button class="btn small secondary" onclick="nsLblPrint('${b.id}')">🖨 Print checklist</button><button class="btn small secondary" onclick="nsLblShare('${b.id}')">↗ Share</button>` : ''}</div></div>`;
}

// ---- per-item label values: every entry gets its own row; tick several to copy the same values ----
const NL_F = [['nlc', 'NLC'], ['fva', 'FVA'], ['wast', 'Wastage'], ['stone', 'Stone charge']];
function nsLblSheet(bid, rid) {
  const b = NS.bills.find((x) => x.id === bid); if (!b) return;
  const byLine = {}; nsLblRows(b).forEach((r) => (r.lines || []).forEach((i) => { byLine[i] = r; }));
  window._nl = { bid, v: b.lines.map((l, i) => { const r = byLine[i], solo = r && (r.lines || []).length === 1;
    return { on: false, done: r ? r.done || null : null, id: solo ? r.id : '', touch: r && solo ? r.touch : nsTouch(l), item: r && solo ? r.item : l.item, shop: r && solo ? r.shop || '' : '',
      wmin: r && solo ? r.wmin : nsPerPc(l), wmax: r && solo ? r.wmax : nsPerPc(l), nlc: r ? r.nlc : '', fva: r ? r.fva : '', wast: r ? r.wast : '', stone: r ? r.stone : '', party: r ? r.party : b.supplier }; }) };
  const go = rid ? (nsLblRows(b).find((r) => r.id === rid) || { lines: [] }).lines[0] : null;
  openSheet(`<h2>🏷 Label info</h2><p class="sub">${esc(b.supplier)}${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${dshort(b.date)}. Enter the values for each item. Items left without NLC are not on the label list.</p>
    <div class="nsCopy"><span>Same values for several items? Fill one, tick the others, then</span><button class="btn small soft" onclick="nsLblCopy()">Copy to ticked</button></div>
    ${b.lines.map((l, i) => { const v = _nl.v[i], inp = (k, ph, mode) => `<input data-k="${k}" inputmode="${mode || 'decimal'}" value="${esc(v[k] == null ? '' : v[k])}" placeholder="${ph || ''}" oninput="_nl.v[${i}].${k}=this.value;_nl.last=${i}">`;
      return `<div class="card nsLi" id="nsLi${i}"><label class="nsLiHd"><input type="checkbox" onchange="_nl.v[${i}].on=this.checked"><span><b>${i + 1}. ${esc(l.item)}</b> ${l.purity}<small>${l.pcs || 1} pc · ${nsg3(l.gross)} g${(+l.pcs || 1) > 1 ? ' · ' + nsg3(nsPerPc(l)) + ' g / pc' : ''}${+l.stoneChg ? ' · stone in entry ' + rupee2(l.stoneChg) : ''}${v.done ? ' · ✓ labelled' : ''}</small></span></label>
        <div class="nsLiG"><div class="field nsLiW"><label>Item</label>${inp('item', '', 'text')}</div><div class="field nsLiW"><label>Shop item</label>${inp('shop', 'Pick or type', 'text').replace('<input ', '<input list="nlShopL" ')}</div>
          <div class="field"><label>Touch</label>${inp('touch', '', 'text')}</div><div class="field"><label>Wt from (g)</label>${inp('wmin')}</div><div class="field"><label>Wt to (g)</label>${inp('wmax')}</div><div class="field"><label>Party</label>${inp('party', '', 'text')}</div>
          ${NL_F.map(([k, t]) => `<div class="field"><label>${t}</label>${inp(k)}</div>`).join('')}</div></div>`; }).join('')}
    <datalist id="nlShopL">${nsShopItems().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
    <button class="btn block" onclick="nsLblSave()">✓ Save label info</button>`);
  if (go != null) setTimeout(() => { const e = $('nsLi' + go); if (e) e.scrollIntoView({ block: 'start' }); }, 60);
}
function nsLblCopy() {
  const src = _nl.v[_nl.last]; if (_nl.last == null || !src) return toast('First type the values in one item');
  const to = _nl.v.map((v, i) => i).filter((i) => _nl.v[i].on && i !== _nl.last); if (!to.length) return toast('Tick the items to copy to');
  to.forEach((i) => { ['shop', 'nlc', 'fva', 'wast', 'stone', 'party'].forEach((k) => { _nl.v[i][k] = src[k]; const e = document.querySelector(`#nsLi${i} input[data-k="${k}"]`); if (e) e.value = src[k] == null ? '' : src[k]; }); });
  toast(`Copied to ${to.length} item${to.length === 1 ? '' : 's'}`);
}
async function nsLblPost(body, msg) {
  try { const bb = NS.bills.find((x) => x.id === body.id); const d = await api('np/lbl', Object.assign({ m: bb ? bb.date.slice(0, 7) : NS.m }, body)); NS.bills = NS.bills.map((x) => (x.id === d.bill.id ? d.bill : x)); if (d.shopItems) NS.shopItems = d.shopItems; closeSheet(); if (msg) toast(msg); renderNs(); return true; }
  catch (e) { toast(isNet(e) ? 'No internet — not saved' : e.message); return false; }
}
function nsLblSave() {
  const b = NS.bills.find((x) => x.id === _nl.bid);
  const bad = _nl.v.findIndex((v) => v.nlc !== '' && v.wmin !== '' && v.wmax !== '' && +v.wmin > +v.wmax); if (bad >= 0) return toast(`${b.lines[bad].item}: weight from is more than weight to`);
  const rows = _nl.v.map((v, i) => ({ v, i })).filter(({ v }) => String(v.nlc).trim()).map(({ v, i }) => ({ id: v.id || 'l' + Date.now().toString(36) + i, lines: [i], touch: v.touch, item: v.item, shop: v.shop, wmin: v.wmin, wmax: v.wmax, nlc: v.nlc, wast: v.wast, fva: v.fva, stone: v.stone, party: v.party, pcs: +b.lines[i].pcs || 1, done: v.done }));
  if (!rows.length) return toast('Enter the NLC for at least one item');
  nsLblPost({ id: b.id, rows }, `Label info saved · ${rows.length} item${rows.length === 1 ? '' : 's'}`);
}
function nsLblTick(bid, rid, on) { window._nl = null; nsLblPost({ id: bid, tick: { rid, done: !!on } }, on ? '✓ Labelled' : 'Un-ticked'); }

// ---- print (A4) and share (picture to WhatsApp) ----
const nsLblShop = (b) => (b.brand === 'grand' ? 'Grand Jewellers' : 'Yamie Fine Jewellery');
function nsLblPrint(bid) {
  const b = NS.bills.find((x) => x.id === bid); if (!b) return;
  const rows = nsLblRows(b);
  const h = `<style>@page{size:A4 landscape;margin:10mm}.nsLp{font:12px Arial,sans-serif;color:#222}.nsLp h1{font:700 20px Georgia,serif;margin:0;color:#78213f}.nsLp .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #78213f;padding-bottom:8px;margin-bottom:10px}
    .nsLp table{width:100%;border-collapse:collapse;margin:8px 0}.nsLp th,.nsLp td{border:1px solid #bbb;padding:7px;text-align:left}.nsLp th{background:#f3ecee;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.nsLp .r{text-align:right}.nsLp .bx{width:16px;height:16px;border:1.5px solid #555;display:inline-block;text-align:center;line-height:15px;font-weight:700}
    .nsLp .sig{display:flex;gap:24px;margin-top:40px}.nsLp .sig div{flex:1;border-top:1px solid #555;padding-top:4px;font-size:11px;color:#555}</style>
    <div class="nsLp"><div class="hd"><div><h1>${nsLblShop(b)}</h1><div style="font-size:11px;color:#555">${esc(b.supplier)}${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${dt(b.date)}</div></div><div style="text-align:right"><b style="font-size:16px;letter-spacing:.08em">LABEL INFO CHECKLIST</b><br>${rows.length} row${rows.length === 1 ? '' : 's'} · ${rows.reduce((t, r) => t + (r.pcs || 0), 0)} pcs</div></div>
    <table><thead><tr><th style="width:26px">#</th><th>Touch</th><th>Item</th><th>Shop item</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th><th class="r">Pcs</th><th style="width:60px">Done</th></tr></thead>
    <tbody>${rows.map((r, k) => `<tr><td>${k + 1}</td><td>${esc(r.touch || '—')}</td><td><b>${esc(r.item)}</b></td><td>${esc(r.shop || '')}</td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td><td class="r">${r.pcs || ''}</td><td><span class="bx">${r.done ? '✓' : ''}</span></td></tr>`).join('')}</tbody></table>
    <div class="sig"><div>Set by</div><div>Labelled by</div><div>Checked by</div></div></div>`;
  nsPrint(h, 'Label info ' + (b.billNo || b.supplier));
}
function nsLblText(b) {
  return `🏷 Label info — ${nsLblShop(b)}\n${b.supplier}${b.billNo ? ' · bill ' + b.billNo : ''} · ${dshort(b.date)}\n\n` + nsLblRows(b).map((r, k) => `${k + 1}. ${r.touch ? r.touch + ' · ' : ''}${r.item}${r.shop ? ' [' + r.shop + ']' : ''} · ${nsRange(r)}\n   NLC ${r.nlc || '—'} · FVA ${r.fva || '—'} · Wastage ${r.wast || '—'} · Stone ${r.stone || '—'} · ${r.party || ''}${r.done ? ' ✓' : ''}`).join('\n');
}
function nsLblImg(b) {
  const rows = nsLblRows(b), cols = [['#', 50], ['Touch', 120], ['Item', 300], ['Shop item', 230], ['Weight range', 200], ['NLC', 130], ['FVA', 110], ['Wastage', 120], ['Stone charge', 180], ['Party', 220], ['Done', 90]];
  const W = cols.reduce((t, c) => t + c[1], 0) + 60, RH = 56, H = 190 + RH * (rows.length + 1) + 40, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#78213f'; x.font = '700 38px Georgia,serif'; x.fillText(nsLblShop(b), 30, 64);
  x.font = '700 26px Arial'; x.textAlign = 'right'; x.fillText('LABEL INFO CHECKLIST', W - 30, 64); x.textAlign = 'left';
  x.fillStyle = '#555'; x.font = '24px Arial'; x.fillText(`${b.supplier}${b.billNo ? ' · bill ' + b.billNo : ''} · ${dshort(b.date)}`, 30, 108);
  x.fillStyle = '#78213f'; x.fillRect(30, 128, W - 60, 3);
  const cell = (t, cx, cy, w, right, bold) => { x.font = (bold ? '700 ' : '') + '24px Arial'; let s = String(t); while (s.length > 1 && x.measureText(s).width > w - 20) s = s.slice(0, -2) + '…'; x.textAlign = right ? 'right' : 'left'; x.fillText(s, right ? cx + w - 10 : cx + 10, cy); x.textAlign = 'left'; };
  let y = 160; x.fillStyle = '#f3ecee'; x.fillRect(30, y, W - 60, RH); x.fillStyle = '#222';
  let cx = 30; cols.forEach(([t, w], k) => { cell(t, cx, y + 36, w, k > 3 && k < 9, true); cx += w; });
  rows.forEach((r, k) => { y += RH; x.fillStyle = '#222'; cx = 30;
    [k + 1, r.touch || '—', r.item, r.shop || '', nsRange(r), r.nlc || '—', r.fva || '—', r.wast || '—', r.stone || '—', r.party || '', r.done ? '✓' : '☐'].forEach((v, j) => { cell(v, cx, y + 36, cols[j][1], j > 3 && j < 9, j === 2 || j === 5); cx += cols[j][1]; }); });
  x.strokeStyle = '#bbb'; x.lineWidth = 1.5; cx = 30; for (let k = 0; k <= rows.length + 1; k++) { x.beginPath(); x.moveTo(30, 160 + k * RH); x.lineTo(W - 30, 160 + k * RH); x.stroke(); }
  cols.reduce((p, [, w]) => { x.beginPath(); x.moveTo(p, 160); x.lineTo(p, 160 + RH * (rows.length + 1)); x.stroke(); return p + w; }, 30); x.beginPath(); x.moveTo(W - 30, 160); x.lineTo(W - 30, 160 + RH * (rows.length + 1)); x.stroke();
  return c.toDataURL('image/jpeg', 0.9);
}
async function nsLblShare(bid) {
  const b = NS.bills.find((x) => x.id === bid); if (!b) return;
  const url = nsLblImg(b), cap = nsLblText(b), name = 'Label-info-' + String(b.billNo || b.supplier).replace(/[^\w-]+/g, '_') + '.jpg';
  if (NATIVE && NATIVE.shareWhatsApp) { try { NATIVE.shareWhatsApp('', cap, JSON.stringify([url])); } catch (e) { NATIVE.shareWhatsApp('', cap, '[]'); } return; }
  try { const blob = await (await fetch(url)).blob(), file = new File([blob], name, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: cap }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  openSheet(`<h2>Share label info</h2><img src="${url}" style="width:100%;border-radius:12px;border:1px solid var(--line)" alt="">
    <div class="actions"><a class="btn secondary" href="${url}" download="${esc(name)}" style="text-align:center;text-decoration:none">Download picture</a><button class="btn ok" onclick="openWa('',nsLblText(NS.bills.find(x=>x.id==='${bid}')))">Send as text on WhatsApp</button></div>`);
}

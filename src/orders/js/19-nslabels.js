// ======================================================================
// New stock (Grand) — label info: after a bill is received the owner groups items,
// sets NLC (landing cost), wastage, FVA and stone charges per touch / weight range.
// The rows form a label checklist for the tagging staff: tick, print, share.
// Stored on the bill as b.lbl (server: np/lbl). Optional — bills work without it.
// ======================================================================
const nsLblCan = () => can('nsLabel');
const nsLblOn = (b) => !!b;   // Yamie and Grand bills
const nsTouch = (l) => (+l.mk ? String(+l.mk) : '');
const nsPerPc = (l) => { const p = Math.max(1, +l.pcs || 1); return Math.round(((+l.gross || 0) / p) * 1000) / 1000; };
const nsRange = (r) => (r.wmin !== '' && r.wmax !== '' && +r.wmin !== +r.wmax ? `${nsg3(r.wmin)} – ${nsg3(r.wmax)} g` : r.wmin !== '' || r.wmax !== '' ? `${nsg3(r.wmin !== '' ? r.wmin : r.wmax)} g` : '—');
const nsLblRows = (b) => (b.lbl || []);
// purity of a label row, from its bill entries (print-outs show purity, never touch)
const nsLblPur = (b, r) => { const a = (r.lines || []).map((i) => (b.lines[i] || {}).purity).filter(Boolean); return a.filter((x, k) => a.indexOf(x) === k).join(' / ') || '—'; };
// shop item names: saved list (grows as new names are typed) + product list
const nsShopItems = () => { const a = (NS.shopItems || []).concat((S.lists && S.lists.products) || []); return a.filter((x, k) => x && a.findIndex((y) => String(y).toLowerCase() === String(x).toLowerCase()) === k); };
const nsLblTaken = (b, skip) => { const m = {}; nsLblRows(b).forEach((r, k) => { if (r.id !== skip) (r.lines || []).forEach((i) => { m[i] = k + 1; }); }); return m; };

// ---- section inside the open bill card ----
function nsLblHtml(b) {
  if (!nsLblOn(b)) return '';
  const rows = nsLblRows(b), taken = nsLblTaken(b), left = b.lines.filter((l, i) => !taken[i]).length, done = rows.filter((r) => r.done).length;
  return `<div class="nsLbl"><div class="nsLblHd"><b>🏷 Label info</b> <small class="hint" style="margin:0">optional · ${rows.length ? `${done}/${rows.length} labelled` : 'not set'}${rows.length && left ? ` · ${left} item${left === 1 ? '' : 's'} without values` : ''}</small></div>
    ${rows.length ? `<div class="nsTblW"><table class="gTbl nsLblT"><tr><th></th><th>Purity</th><th>Touch</th><th>Item</th><th>Shop item</th><th class="r">Packet wt</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th>${nsLblCan() ? '<th></th>' : ''}</tr>
      ${rows.map((r) => `<tr class="${r.done ? 'done' : ''}"><td><label class="nsTick" title="${r.done ? esc('Labelled by ' + r.done.by) : 'Mark labelled'}"><input type="checkbox" ${r.done ? 'checked' : ''} onchange="nsLblTick('${b.id}','${r.id}',this.checked)"></label></td><td><b>${esc(nsLblPur(b, r))}</b></td><td>${esc(r.touch || '—')}</td><td><b>${esc(r.item)}</b><br><small>${r.pcs ? r.pcs + ' pc' : 'another range'}${r.done ? ' · ✓ ' + esc(r.done.by) : ''}</small></td><td>${esc(r.shop || '—')}</td><td class="r">${nsLblPkt(b, r)}</td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td>${nsLblCan() ? `<td><button class="btn small soft" onclick="nsLblSheet('${b.id}','${r.id}')">✎</button></td>` : ''}</tr>`).join('')}</table></div>` : `<p class="hint" style="margin:4px 0 8px">${nsLblCan() ? 'Set NLC, FVA, wastage and stone charges for each item.' : 'The owner has not set label info for this bill yet.'}</p>`}
    <div class="actions" style="flex-wrap:wrap">${nsLblCan() ? `<button class="btn small" onclick="nsLblSheet('${b.id}')">${rows.length ? '✎ Edit label info' : '＋ Set label info'}</button>` : ''}${rows.length ? `<button class="btn small secondary" onclick="nsLblPrint('${b.id}')">🖨 Print checklist</button><button class="btn small secondary" onclick="nsLblShare('${b.id}')">↗ Share</button>` : ''}</div></div>`;
}

// ---- per-item label values: every entry gets its own row; tick several to copy the same values ----
const NL_F = [['nlc', 'NLC'], ['fva', 'FVA'], ['wast', 'Wastage'], ['stone', 'Stone charge']];
const nlRange = (o) => Object.assign({ id: '', wmin: '', wmax: '', nlc: '', fva: '', wast: '', stone: '', done: null }, o || {});
// each item: name, shop item, touch, party + one or more weight ranges, each with its own NLC / FVA / wastage / stone
function nsLblSheet(bid, rid) {
  const b = NS.bills.find((x) => x.id === bid); if (!b) return;
  const R = nsLblRows(b);
  window._nl = { bid, last: null, v: b.lines.map((l, i) => {
    const mine = R.filter((r) => (r.lines || []).includes(i)), solo = mine.filter((r) => (r.lines || []).length === 1), f0 = solo[0] || mine[0];
    const ranges = mine.length ? mine.map((r) => nlRange({ id: (r.lines || []).length === 1 ? r.id : '', wmin: r.wmin, wmax: r.wmax, nlc: r.nlc, fva: r.fva, wast: r.wast, stone: r.stone, done: (r.lines || []).length === 1 ? r.done || null : null }))
      : [nlRange({ wmin: nsPerPc(l), wmax: nsPerPc(l) })];
    return { on: false, touch: f0 && solo.length ? f0.touch : nsTouch(l), item: f0 && solo.length ? f0.item : l.item, shop: f0 ? f0.shop || '' : '', party: f0 ? f0.party : b.supplier, ranges };
  }) };
  const go = rid ? (R.find((r) => r.id === rid) || { lines: [] }).lines[0] : null;
  openSheet(`<h2>🏷 Label info</h2><p class="sub">${esc(b.supplier)}${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${dshort(b.date)}. Each item can have several weight ranges, each with its own values. Ranges without NLC are not on the label list.</p>
    <div class="nsCopy"><span>Same values for several items? Fill one, tick the others, then</span><button class="btn small soft" onclick="nsLblCopy()">Copy to ticked</button></div>
    ${b.lines.map((l, i) => { const v = _nl.v[i], inp = (k, ph) => `<input data-k="${k}" value="${esc(v[k] == null ? '' : v[k])}" placeholder="${ph || ''}" oninput="_nl.v[${i}].${k}=this.value;_nl.last=${i}"${k === 'shop' ? ' list="nlShopL"' : ''}>`;
      return `<div class="card nsLi" id="nsLi${i}"><label class="nsLiHd"><input type="checkbox" onchange="_nl.v[${i}].on=this.checked"><span><b>${i + 1}. ${esc(l.item)}</b> ${l.purity}<small>${l.pcs || 1} pc · ${nsg3(l.gross)} g${(+l.pcs || 1) > 1 ? ' · ' + nsg3(nsPerPc(l)) + ' g / pc' : ''}${+l.stoneChg ? ' · stone in entry ' + rupee2(l.stoneChg) : ''}</small></span></label>
        <div class="nsLiG"><div class="field nsLiW"><label>Item</label>${inp('item')}</div><div class="field nsLiW"><label>Shop item</label>${inp('shop', 'Pick or type')}</div>
          <div class="field"><label>Purity</label><input value="${esc(l.purity || '')}" disabled></div><div class="field"><label>Touch</label>${inp('touch')}</div><div class="field nsLiW"><label>Party</label>${inp('party')}</div></div>
        <div id="nsLr${i}">${nsLrHtml(i)}</div>
        <button class="btn small secondary" style="margin-top:6px" onclick="nsLrAdd(${i})">＋ Add weight range</button></div>`; }).join('')}
    <datalist id="nlShopL">${nsShopItems().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
    <button class="btn block" onclick="nsLblSave()">✓ Save label info</button>`);
  if (go != null) setTimeout(() => { const e = $('nsLi' + go); if (e) e.scrollIntoView({ block: 'start' }); }, 60);
}
function nsLrHtml(i) {
  const v = _nl.v[i], many = v.ranges.length > 1;
  return v.ranges.map((g, r) => { const inp = (k) => `<input data-k="${k}" inputmode="decimal" value="${esc(g[k] == null ? '' : g[k])}" oninput="_nl.v[${i}].ranges[${r}].${k}=this.value;_nl.last=${i}">`;
    return `<div class="nsLr"><div class="nsLrHd"><b>${many ? 'Range ' + (r + 1) : 'Weight range & values'}</b>${g.done ? ' <small>✓ labelled</small>' : ''}${many ? `<button class="btn small soft" onclick="nsLrDel(${i},${r})">✕</button>` : ''}</div>
      <div class="nsLiG"><div class="field"><label>Wt from (g)</label>${inp('wmin')}</div><div class="field"><label>Wt to (g)</label>${inp('wmax')}</div>${NL_F.slice(0, 2).map(([k, t]) => `<div class="field"><label>${t}</label>${inp(k)}</div>`).join('')}
        ${NL_F.slice(2).map(([k, t]) => `<div class="field nsLiW"><label>${t}</label>${inp(k)}</div>`).join('')}</div></div>`; }).join('');
}
function nsLrAdd(i) { const a = _nl.v[i].ranges, p = a[a.length - 1]; a.push(nlRange({ wmin: p && p.wmax !== '' ? nsg3(+p.wmax + 0.001) : '' })); $('nsLr' + i).innerHTML = nsLrHtml(i); const ins = $('nsLr' + i).querySelectorAll('.nsLr:last-child input'); if (ins[1]) ins[1].focus(); }
function nsLrDel(i, r) { if (!confirm('Remove this weight range?')) return; _nl.v[i].ranges.splice(r, 1); $('nsLr' + i).innerHTML = nsLrHtml(i); }
function nsLblCopy() {
  const src = _nl.v[_nl.last]; if (_nl.last == null || !src) return toast('First type the values in one item');
  const to = _nl.v.map((v, i) => i).filter((i) => _nl.v[i].on && i !== _nl.last); if (!to.length) return toast('Tick the items to copy to');
  to.forEach((i) => { const v = _nl.v[i]; v.shop = src.shop; v.party = src.party;
    v.ranges = src.ranges.map((g, r) => nlRange(Object.assign({}, g, { id: (v.ranges[r] || {}).id || '', done: (v.ranges[r] || {}).done || null })));
    ['shop', 'party'].forEach((k) => { const e = document.querySelector(`#nsLi${i} .nsLiG input[data-k="${k}"]`); if (e) e.value = v[k] || ''; });
    $('nsLr' + i).innerHTML = nsLrHtml(i); });
  toast(`Copied to ${to.length} item${to.length === 1 ? '' : 's'}`);
}
async function nsLblPost(body, msg) {
  try { const bb = NS.bills.find((x) => x.id === body.id); const d = await api('np/lbl', Object.assign({ m: bb ? bb.date.slice(0, 7) : NS.m }, body)); NS.bills = NS.bills.map((x) => (x.id === d.bill.id ? d.bill : x)); if (d.shopItems) NS.shopItems = d.shopItems; closeSheet(); if (msg) toast(msg); renderNs(); return true; }
  catch (e) { toast(isNet(e) ? 'No internet — not saved' : e.message); return false; }
}
function nsLblSave() {
  const b = NS.bills.find((x) => x.id === _nl.bid), rows = [];
  for (let i = 0; i < _nl.v.length; i++) {
    const v = _nl.v[i], gs = v.ranges.filter((g) => String(g.nlc).trim()), nm = b.lines[i].item;
    if (gs.some((g) => g.wmin !== '' && g.wmax !== '' && +g.wmin > +g.wmax)) return toast(`${nm}: weight from is more than weight to`);
    const srt = gs.filter((g) => g.wmin !== '' && g.wmax !== '').slice().sort((x, y) => +x.wmin - +y.wmin);
    for (let k = 1; k < srt.length; k++) if (+srt[k].wmin <= +srt[k - 1].wmax) return toast(`${nm}: weight ranges overlap (${nsRange(srt[k - 1])} and ${nsRange(srt[k])})`);
    gs.forEach((g, k) => rows.push({ id: g.id || 'l' + Date.now().toString(36) + i + '_' + k, lines: [i], touch: v.touch, item: v.item, shop: v.shop, party: v.party, wmin: g.wmin, wmax: g.wmax, nlc: g.nlc, fva: g.fva, wast: g.wast, stone: g.stone, pcs: k ? 0 : +b.lines[i].pcs || 1, done: g.done }));
  }
  if (!rows.length) return toast('Enter the NLC for at least one item');
  nsLblPost({ id: b.id, rows }, `Label info saved · ${rows.length} row${rows.length === 1 ? '' : 's'}`);
}
function nsLblTick(bid, rid, on) { window._nl = null; nsLblPost({ id: bid, tick: { rid, done: !!on } }, on ? '✓ Labelled' : 'Un-ticked'); }

// ---- print (A4) and share (picture to WhatsApp) ----
// A5 landscape, white, no shading — label checklist and label report
const NS_A5 = (c) => `@page{size:A5 landscape;margin:6mm}.pdoc{padding:0!important;background:#fff;color:#000}.pdoc>p{font-size:8px!important;color:#000!important;margin:4px 0 0}
  .${c}{font:9.5px Arial,sans-serif;color:#000;background:#fff}.${c} h1{font:700 14px Georgia,serif;margin:0;color:#000}.${c} .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid #000;padding-bottom:4px;margin-bottom:5px}.${c} .hd div{color:#000!important;font-size:9px!important}.${c} .hd b{font-size:12px!important}
  .${c} table{width:100%;border-collapse:collapse;margin:4px 0}.${c} th,.${c} td{font-size:9.5px;border:.6pt solid #444;padding:2.5px 4px;text-align:left;background:#fff!important;color:#000}.${c} th{font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}.${c} thead{display:table-header-group}.${c} tr{page-break-inside:avoid}.${c} .r{text-align:right;white-space:nowrap}
  .${c} .bh td{border-top:1.2pt solid #000}.${c} tfoot td{font-weight:700}.${c} .bx{width:10px;height:10px;border:1pt solid #000;display:inline-block;text-align:center;line-height:10px;font-weight:700;font-size:8px}
  .${c} .sig{display:flex;gap:16px;margin-top:22px}.${c} .sig div{flex:1;border-top:.6pt solid #000;padding-top:2px;font-size:8px;color:#000}`;
// packet weight from the bill entry (gross of the entry), shown on the item's first row only
const nsLblPkt = (b, r) => { if (!r.pcs) return ''; const g = (r.lines || []).reduce((t, i) => t + (+(b.lines[i] || {}).gross || 0), 0); return g ? nsg3(g) + ' g' : ''; };
const nsLblShop = (b) => (b.brand === 'grand' ? 'Grand Jewellers' : 'Yamie Fine Jewellery');
function nsLblPrint(bid) {
  const b = NS.bills.find((x) => x.id === bid); if (!b) return;
  const rows = nsLblRows(b);
  const h = `<style>${NS_A5('nsLp')}</style>
    <div class="nsLp"><div class="hd"><div><h1>${nsLblShop(b)}</h1><div style="font-size:11px;color:#555">${esc(b.supplier)}${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${dt(b.date)}</div></div><div style="text-align:right"><b style="font-size:16px;letter-spacing:.08em">LABEL INFO CHECKLIST</b><br>${rows.length} row${rows.length === 1 ? '' : 's'} · ${rows.reduce((t, r) => t + (r.pcs || 0), 0)} pcs</div></div>
    <table><thead><tr><th style="width:26px">#</th><th>Purity</th><th>Item</th><th>Shop item</th><th class="r">Packet wt</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th><th class="r">Pcs</th><th style="width:60px">Done</th></tr></thead>
    <tbody>${rows.map((r, k) => `<tr><td>${k + 1}</td><td>${esc(nsLblPur(b, r))}</td><td><b>${esc(r.item)}</b></td><td>${esc(r.shop || '')}</td><td class="r">${nsLblPkt(b, r)}</td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td><td class="r">${r.pcs || ''}</td><td><span class="bx">${r.done ? '✓' : ''}</span></td></tr>`).join('')}</tbody></table>
    <div class="sig"><div>Set by</div><div>Labelled by</div><div>Checked by</div></div></div>`;
  nsPrint(h, 'Label info ' + (b.billNo || b.supplier));
}
function nsLblText(b) {
  return `🏷 Label info — ${nsLblShop(b)}\n${b.supplier}${b.billNo ? ' · bill ' + b.billNo : ''} · ${dshort(b.date)}\n\n` + nsLblRows(b).map((r, k) => `${k + 1}. ${nsLblPur(b, r)} · ${r.item}${r.shop ? ' [' + r.shop + ']' : ''}${nsLblPkt(b, r) ? ' · packet ' + nsLblPkt(b, r) : ''} · ${nsRange(r)}\n   NLC ${r.nlc || '—'} · FVA ${r.fva || '—'} · Wastage ${r.wast || '—'} · Stone ${r.stone || '—'} · ${r.party || ''}${r.done ? ' ✓' : ''}`).join('\n');
}
function nsLblImg(b) {
  const rows = nsLblRows(b), cols = [['#', 50], ['Purity', 120], ['Item', 300], ['Shop item', 230], ['Packet wt', 160], ['Weight range', 200], ['NLC', 130], ['FVA', 110], ['Wastage', 120], ['Stone charge', 180], ['Party', 220], ['Done', 90]];
  const W = cols.reduce((t, c) => t + c[1], 0) + 60, RH = 56, H = 190 + RH * (rows.length + 1) + 40, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#000'; x.font = '700 38px Georgia,serif'; x.fillText(nsLblShop(b), 30, 64);
  x.font = '700 26px Arial'; x.textAlign = 'right'; x.fillText('LABEL INFO CHECKLIST', W - 30, 64); x.textAlign = 'left';
  x.fillStyle = '#000'; x.font = '24px Arial'; x.fillText(`${b.supplier}${b.billNo ? ' · bill ' + b.billNo : ''} · ${dshort(b.date)}`, 30, 108);
  x.fillStyle = '#000'; x.fillRect(30, 128, W - 60, 2);
  const cell = (t, cx, cy, w, right, bold) => { x.font = (bold ? '700 ' : '') + '24px Arial'; let s = String(t); while (s.length > 1 && x.measureText(s).width > w - 20) s = s.slice(0, -2) + '…'; x.textAlign = right ? 'right' : 'left'; x.fillText(s, right ? cx + w - 10 : cx + 10, cy); x.textAlign = 'left'; };
  let y = 160; x.fillStyle = '#000';
  let cx = 30; cols.forEach(([t, w], k) => { cell(t, cx, y + 36, w, k > 3 && k < 10, true); cx += w; });
  rows.forEach((r, k) => { y += RH; x.fillStyle = '#222'; cx = 30;
    [k + 1, nsLblPur(b, r), r.item, r.shop || '', nsLblPkt(b, r), nsRange(r), r.nlc || '—', r.fva || '—', r.wast || '—', r.stone || '—', r.party || '', r.done ? '✓' : '☐'].forEach((v, j) => { cell(v, cx, y + 36, cols[j][1], j > 3 && j < 10, j === 2 || j === 6); cx += cols[j][1]; }); });
  x.strokeStyle = '#444'; x.lineWidth = 1.5; cx = 30; for (let k = 0; k <= rows.length + 1; k++) { x.beginPath(); x.moveTo(30, 160 + k * RH); x.lineTo(W - 30, 160 + k * RH); x.stroke(); }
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

// ---- Label info report: several bills (invoices) on one A4 print, grouped by bill; purity, never touch ----
function nsLblRepSheet() {
  const bills = NS.bills.filter((b) => (b.lbl || []).length && (NS.brand === 'all' || b.brand === NS.brand));
  if (!bills.length) return toast('No bills with label info this month');
  openSheet(`<h2>🏷 Label info report</h2><p class="sub">${nsMon()} · tick the bills to print together (A4). Change the month on the bills list for other months.</p>
    <label class="check"><input type="checkbox" checked onchange="document.querySelectorAll('.nlRepB').forEach((c)=>{c.checked=this.checked})"><span><b>All bills</b></span></label>
    <div class="nsPickL">${bills.map((b) => { const r = b.lbl, d = r.filter((x) => x.done).length; return `<label class="nsPick"><input type="checkbox" class="nlRepB" value="${b.id}" checked><span><b>${esc(b.supplier)}</b>${b.billNo ? ' · ' + esc(b.billNo) : ''}<small>${dshort(b.date)} · ${nsBrandLbl(b.brand)} · ${r.length} row${r.length === 1 ? '' : 's'} · ${d}/${r.length} labelled</small></span></label>`; }).join('')}</div>
    <label class="check"><input type="checkbox" id="nlRepOpen"><span>Only rows not yet labelled</span></label>
    <button class="btn block" onclick="nsLblRepPrint()">🖨 Print report</button>`);
}
function nsLblRepPrint() {
  const ids = [...document.querySelectorAll('.nlRepB:checked')].map((c) => c.value), open = $('nlRepOpen') && $('nlRepOpen').checked;
  const bills = NS.bills.filter((b) => ids.includes(b.id)).sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : 0));
  if (!bills.length) return toast('Tick at least one bill');
  let n = 0, pcs = 0, cnt = 0;
  const body = bills.map((b) => { const rows = (b.lbl || []).filter((r) => !open || !r.done); if (!rows.length) return '';
    cnt += rows.length; const bp = rows.reduce((t, r) => t + (r.pcs || 0), 0); pcs += bp;
    return `<tr class="bh"><td colspan="13"><b>${esc(b.supplier)}</b>${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${dt(b.date)} · ${nsLblShop(b)} <span style="float:right">${rows.length} row${rows.length === 1 ? '' : 's'} · ${bp} pcs</span></td></tr>`
      + rows.map((r) => `<tr><td>${++n}</td><td>${esc(nsLblPur(b, r))}</td><td><b>${esc(r.item)}</b></td><td>${esc(r.shop || '')}</td><td class="r">${nsLblPkt(b, r)}</td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td><td class="r">${r.pcs || ''}</td><td><span class="bx">${r.done ? '✓' : ''}</span></td></tr>`).join(''); }).join('');
  if (!cnt) return toast('Nothing to print — all rows are labelled');
  const brands = [...new Set(bills.map(nsLblShop))].join(' & ');
  const h = `<style>${NS_A5('nsLr2')}</style>
    <div class="nsLr2"><div class="hd"><div><h1>${brands}</h1><div style="font-size:11px;color:#555">${bills.length} bill${bills.length === 1 ? '' : 's'} · ${dt(bills[0].date)}${bills[bills.length - 1].date !== bills[0].date ? ' – ' + dt(bills[bills.length - 1].date) : ''}${open ? ' · only rows not yet labelled' : ''}</div></div><div style="text-align:right"><b style="font-size:16px;letter-spacing:.08em">LABEL INFO REPORT</b><br>${cnt} rows · ${pcs} pcs</div></div>
    <table><thead><tr><th style="width:26px">#</th><th>Purity</th><th>Item</th><th>Shop item</th><th class="r">Packet wt</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th><th class="r">Pcs</th><th style="width:44px">Done</th></tr></thead>
    <tbody>${body}</tbody><tfoot><tr><td colspan="11">Total · ${bills.length} bill${bills.length === 1 ? '' : 's'} · ${cnt} rows</td><td class="r">${pcs}</td><td></td></tr></tfoot></table>
    <div class="sig"><div>Set by</div><div>Labelled by</div><div>Checked by</div></div></div>`;
  closeSheet(); nsPrint(h, 'Label info report ' + nsMon());
}

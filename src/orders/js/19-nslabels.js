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
const nsLblTaken = (b, skip) => { const m = {}; nsLblRows(b).forEach((r, k) => { if (r.id !== skip) (r.lines || []).forEach((i) => { m[i] = k + 1; }); }); return m; };

// ---- section inside the open bill card ----
function nsLblHtml(b) {
  if (!nsLblOn(b)) return '';
  const rows = nsLblRows(b), taken = nsLblTaken(b), left = b.lines.filter((l, i) => !taken[i]).length, done = rows.filter((r) => r.done).length;
  return `<div class="nsLbl"><div class="nsLblHd"><b>🏷 Label info</b> <small class="hint" style="margin:0">optional · ${rows.length ? `${done}/${rows.length} labelled` : 'not set'}${rows.length && left ? ` · ${left} item${left === 1 ? '' : 's'} not grouped` : ''}</small></div>
    ${rows.length ? `<div class="nsTblW"><table class="gTbl nsLblT"><tr><th></th><th>Touch</th><th>Item</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th>${nsLblCan() ? '<th></th>' : ''}</tr>
      ${rows.map((r) => `<tr class="${r.done ? 'done' : ''}"><td><label class="nsTick" title="${r.done ? esc('Labelled by ' + r.done.by) : 'Mark labelled'}"><input type="checkbox" ${r.done ? 'checked' : ''} onchange="nsLblTick('${b.id}','${r.id}',this.checked)"></label></td><td>${esc(r.touch || '—')}</td><td><b>${esc(r.item)}</b><br><small>${(r.lines || []).length} entr${(r.lines || []).length === 1 ? 'y' : 'ies'} · ${r.pcs || 0} pc${r.done ? ' · ✓ ' + esc(r.done.by) : ''}</small></td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td>${nsLblCan() ? `<td><button class="btn small soft" onclick="nsLblSheet('${b.id}','${r.id}')">✎</button></td>` : ''}</tr>`).join('')}</table></div>` : `<p class="hint" style="margin:4px 0 8px">${nsLblCan() ? 'Group the items by touch and weight range, then set NLC, wastage, FVA and stone charges for the labels.' : 'The owner has not set label info for this bill yet.'}</p>`}
    <div class="actions" style="flex-wrap:wrap">${nsLblCan() && left ? `<button class="btn small" onclick="nsLblSheet('${b.id}')">＋ Set label info</button>` : ''}${rows.length ? `<button class="btn small secondary" onclick="nsLblPrint('${b.id}')">🖨 Print checklist</button><button class="btn small secondary" onclick="nsLblShare('${b.id}')">↗ Share</button>` : ''}</div></div>`;
}

// ---- add / edit one label row: pick items, values ----
function nsLblSheet(bid, rid) {
  const b = NS.bills.find((x) => x.id === bid); if (!b) return;
  const r = rid ? nsLblRows(b).find((x) => x.id === rid) : null, taken = nsLblTaken(b, rid);
  window._nl = { bid, rid: rid || '', sel: r ? (r.lines || []).slice() : [], v: r ? Object.assign({}, r) : { party: b.supplier } , auto: !r };
  openSheet(`<h2>🏷 Label info${r ? ' · edit' : ''}</h2><p class="sub">${esc(b.supplier)}${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${dshort(b.date)}. Select one or more items that get the same label values.</p>
    <div class="nsPickL">${b.lines.map((l, i) => { const t = taken[i]; return `<label class="nsPick ${t ? 'off' : ''}"><input type="checkbox" ${_nl.sel.includes(i) ? 'checked' : ''} ${t ? 'disabled' : ''} onchange="nsLblSel(${i},this.checked)"><span><b>${esc(l.item)}</b> ${l.purity} · ${nsTouch(l) ? 'touch ' + nsTouch(l) : 'no touch'}<small>${l.pcs || 1} pc · ${nsg3(l.gross)} g · ${nsg3(nsPerPc(l))} g / pc${t ? ' · in row ' + t : ''}</small></span></label>`; }).join('')}</div>
    <div class="two"><div class="field"><label>Touch <small>(from entry)</small></label><input id="nlTo"></div><div class="field"><label>Item</label><input id="nlIt"></div></div>
    <div class="two"><div class="field"><label>Weight from (g)</label><input id="nlW1" inputmode="decimal"></div><div class="field"><label>Weight to (g)</label><input id="nlW2" inputmode="decimal"></div></div>
    <div class="two"><div class="field"><label>NLC <small>(landing cost)</small></label><input id="nlNlc" inputmode="decimal"></div><div class="field"><label>Wastage</label><input id="nlWa" inputmode="decimal"></div></div>
    <div class="two"><div class="field"><label>FVA</label><input id="nlFv" inputmode="decimal"></div><div class="field"><label>Stone charges</label><input id="nlSt" inputmode="decimal"><small class="hint" id="nlStH" style="margin:0"></small></div></div>
    <div class="field"><label>Party</label><input id="nlPa"></div>
    <div class="actions">${r ? `<button class="btn secondary" onclick="nsLblDel()">Remove row</button>` : ''}<button class="btn" onclick="nsLblSave()">✓ ${r ? 'Update' : 'Add to label list'}</button></div>`);
  const v = _nl.v; [['nlTo', v.touch], ['nlIt', v.item], ['nlW1', v.wmin], ['nlW2', v.wmax], ['nlNlc', v.nlc], ['nlWa', v.wast], ['nlFv', v.fva], ['nlSt', v.stone], ['nlPa', v.party]].forEach(([id, x]) => { $(id).value = x == null ? '' : x; });
  ['nlTo', 'nlIt', 'nlW1', 'nlW2'].forEach((id) => $(id).addEventListener('input', () => { _nl.auto = false; }));
  nsLblFill(!r);
}
function nsLblSel(i, on) { const s = _nl.sel; if (on && !s.includes(i)) s.push(i); if (!on) s.splice(s.indexOf(i), 1); s.sort((a, c) => a - c); nsLblFill(_nl.auto); }
// touch, item and weight range follow the selected entries until the owner types over them
function nsLblFill(all) {
  const b = NS.bills.find((x) => x.id === _nl.bid), L = _nl.sel.map((i) => b.lines[i]).filter(Boolean);
  const uniq = (a) => a.filter((x, k) => x && a.indexOf(x) === k), w = L.map(nsPerPc);
  const sc = L.reduce((t, l) => t + (+l.stoneChg || 0), 0);
  $('nlStH').textContent = sc ? `Entry: ${rupee2(sc)} for ${L.reduce((t, l) => t + (+l.pcs || 1), 0)} pc` : '';
  if (!all || !L.length) return;
  $('nlTo').value = uniq(L.map(nsTouch)).join(' / '); $('nlIt').value = uniq(L.map((l) => l.item)).join(' + ');
  $('nlW1').value = nsg3(Math.min(...w)); $('nlW2').value = nsg3(Math.max(...w));
}
async function nsLblPost(body, msg) {
  try { const bb = NS.bills.find((x) => x.id === body.id); const d = await api('np/lbl', Object.assign({ m: bb ? bb.date.slice(0, 7) : NS.m }, body)); NS.bills = NS.bills.map((x) => (x.id === d.bill.id ? d.bill : x)); closeSheet(); if (msg) toast(msg); renderNs(); return true; }
  catch (e) { toast(isNet(e) ? 'No internet — not saved' : e.message); return false; }
}
function nsLblSave() {
  if (!_nl.sel.length) return toast('Select at least one item');
  const w1 = f('nlW1'), w2 = f('nlW2');
  if (w1 !== '' && w2 !== '' && +w1 > +w2) return toast('Weight from is more than weight to');
  if (!f('nlNlc')) return toast('Enter the NLC');
  const b = NS.bills.find((x) => x.id === _nl.bid);
  const row = { id: _nl.rid || 'l' + Date.now().toString(36), lines: _nl.sel, touch: f('nlTo'), item: f('nlIt'), wmin: w1, wmax: w2, nlc: f('nlNlc'), wast: f('nlWa'), fva: f('nlFv'), stone: f('nlSt'), party: f('nlPa'), pcs: _nl.sel.reduce((t, i) => t + (+b.lines[i].pcs || 1), 0) };
  const rows = nsLblRows(b).slice(), k = rows.findIndex((x) => x.id === row.id);
  if (k >= 0) { row.done = rows[k].done || null; rows[k] = row; } else rows.push(row);
  nsLblPost({ id: b.id, rows }, _nl.rid ? 'Label row updated' : 'Added to the label list');
}
function nsLblDel() {
  if (!confirm('Remove this row from the label list?')) return;
  const b = NS.bills.find((x) => x.id === _nl.bid);
  nsLblPost({ id: b.id, rows: nsLblRows(b).filter((x) => x.id !== _nl.rid) }, 'Row removed');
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
    <table><thead><tr><th style="width:26px">#</th><th>Touch</th><th>Item</th><th class="r">Weight range</th><th class="r">NLC</th><th class="r">FVA</th><th class="r">Wastage</th><th class="r">Stone charge</th><th>Party</th><th class="r">Pcs</th><th style="width:60px">Done</th></tr></thead>
    <tbody>${rows.map((r, k) => `<tr><td>${k + 1}</td><td>${esc(r.touch || '—')}</td><td><b>${esc(r.item)}</b></td><td class="r">${nsRange(r)}</td><td class="r"><b>${esc(r.nlc || '—')}</b></td><td class="r">${esc(r.fva || '—')}</td><td class="r">${esc(r.wast || '—')}</td><td class="r">${esc(r.stone || '—')}</td><td>${esc(r.party || '')}</td><td class="r">${r.pcs || ''}</td><td><span class="bx">${r.done ? '✓' : ''}</span></td></tr>`).join('')}</tbody></table>
    <div class="sig"><div>Set by</div><div>Labelled by</div><div>Checked by</div></div></div>`;
  nsPrint(h, 'Label info ' + (b.billNo || b.supplier));
}
function nsLblText(b) {
  return `🏷 Label info — ${nsLblShop(b)}\n${b.supplier}${b.billNo ? ' · bill ' + b.billNo : ''} · ${dshort(b.date)}\n\n` + nsLblRows(b).map((r, k) => `${k + 1}. ${r.touch ? r.touch + ' · ' : ''}${r.item} · ${nsRange(r)}\n   NLC ${r.nlc || '—'} · FVA ${r.fva || '—'} · Wastage ${r.wast || '—'} · Stone ${r.stone || '—'} · ${r.party || ''}${r.done ? ' ✓' : ''}`).join('\n');
}
function nsLblImg(b) {
  const rows = nsLblRows(b), cols = [['#', 50], ['Touch', 120], ['Item', 360], ['Weight range', 210], ['NLC', 130], ['FVA', 110], ['Wastage', 120], ['Stone charge', 180], ['Party', 220], ['Done', 90]];
  const W = cols.reduce((t, c) => t + c[1], 0) + 60, RH = 56, H = 190 + RH * (rows.length + 1) + 40, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#78213f'; x.font = '700 38px Georgia,serif'; x.fillText(nsLblShop(b), 30, 64);
  x.font = '700 26px Arial'; x.textAlign = 'right'; x.fillText('LABEL INFO CHECKLIST', W - 30, 64); x.textAlign = 'left';
  x.fillStyle = '#555'; x.font = '24px Arial'; x.fillText(`${b.supplier}${b.billNo ? ' · bill ' + b.billNo : ''} · ${dshort(b.date)}`, 30, 108);
  x.fillStyle = '#78213f'; x.fillRect(30, 128, W - 60, 3);
  const cell = (t, cx, cy, w, right, bold) => { x.font = (bold ? '700 ' : '') + '24px Arial'; let s = String(t); while (s.length > 1 && x.measureText(s).width > w - 20) s = s.slice(0, -2) + '…'; x.textAlign = right ? 'right' : 'left'; x.fillText(s, right ? cx + w - 10 : cx + 10, cy); x.textAlign = 'left'; };
  let y = 160; x.fillStyle = '#f3ecee'; x.fillRect(30, y, W - 60, RH); x.fillStyle = '#222';
  let cx = 30; cols.forEach(([t, w], k) => { cell(t, cx, y + 36, w, k > 2 && k < 8, true); cx += w; });
  rows.forEach((r, k) => { y += RH; x.fillStyle = '#222'; cx = 30;
    [k + 1, r.touch || '—', r.item, nsRange(r), r.nlc || '—', r.fva || '—', r.wast || '—', r.stone || '—', r.party || '', r.done ? '✓' : '☐'].forEach((v, j) => { cell(v, cx, y + 36, cols[j][1], j > 2 && j < 8, j === 2 || j === 4); cx += cols[j][1]; }); });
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

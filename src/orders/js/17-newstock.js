// ======================================================================
// New stock — purchase bills (Yamie & Grand) and smith / supplier accounts.
// Math: nsLine / nsBill / nsIssue / nsRtgs / nsBullion / nsDelta (netlify/lib/newstock.mjs, added by build.mjs).
// ======================================================================
const NS = { tab: 'bills', m: '', bills: [], sup: [], brand: 'all', open: '', edit: null, cur: 0, isEd: false, last: null, bak: null, parties: [], acct: '', party: null, led: [] };
const nsCan = () => can('newStock') || can('newStockAll');
const nsg3 = (v) => (Math.round((+v || 0) * 1000) / 1000).toFixed(3);
const nsMon = () => NS.m || today().slice(0, 7);
const nsBlank = (p) => ({ item: '', purity: p || '22K', pcs: 1, gross: '', tagPc: '', stoneWt: '', mk: '', stoneChg: '', hm: '', note: '' });
const nsBrandLbl = (b) => (b === 'grand' ? 'Grand' : 'Yamie');
function openNs(tab) { NS.edit = null; if (tab) NS.tab = tab; go('vNs'); nsLoad(); }
async function nsLoad() {
  if (!nsCan() && !can('nsAcct')) return renderNs();
  if (NS.tab === 'bills' && !nsCan()) NS.tab = 'acct';
  try {
    if (NS.tab === 'acct') { const d = await api('np/acct' + (NS.acct ? '?k=' + encodeURIComponent(NS.acct) : '')); if (NS.acct) { NS.party = d.party; NS.led = d.led; } else NS.parties = d.parties || []; }
    else { const d = await api('np?m=' + nsMon()); NS.m = d.m; NS.bills = d.bills || []; NS.sup = d.suppliers || []; NS.shopItems = d.shopItems || []; }
  } catch (e) { toast(e.message); }
  if (cur.view === 'vNs') renderNs();
}
function renderNs() {
  const el = $('vNs'); if (!el) return;
  if (!nsCan() && !can('nsAcct')) { el.innerHTML = '<p class="hint">Your role does not have New stock. Ask admin.</p>'; return; }
  if (NS.edit) return nsForm();
  const tabs = `<div class="choiceRow nsTabs">${nsCan() ? `<button class="chip ${NS.tab === 'bills' ? 'active' : ''}" onclick="NS.tab='bills';NS.acct='';nsLoad()">Bills</button>` : ''}${can('nsAcct') ? `<button class="chip ${NS.tab === 'acct' ? 'active' : ''}" onclick="NS.tab='acct';NS.acct='';nsLoad()">Smith &amp; supplier accounts</button>` : ''}</div>`;
  const brand = `<div class="choiceRow" style="margin:0">${[['all', 'All'], ['yamie', 'Yamie'], ['grand', 'Grand']].map(([k, t]) => `<button class="chip ${NS.brand === k ? 'active' : ''}" onclick="NS.brand='${k}';renderNs()">${t}</button>`).join('')}</div>`;
  const head = `<div class="nsHead"><div><p class="kicker" style="margin:0">Stock purchases</p><h1 class="h1" style="margin:0">New stock</h1><p class="sub" style="margin:2px 0 0">Bills for Yamie &amp; Grand · fine gold · smith and supplier accounts</p></div>${NS.tab === 'bills' && nsCan() ? '<button class="btn" onclick="nsNew()">＋ New bill</button>' : ''}</div>${tabs}`;
  if (NS.tab === 'acct') { el.innerHTML = head + (NS.acct && NS.party ? nsLedgerHtml() : nsAcctListHtml(brand)); return; }
  const list = NS.bills.filter((b) => NS.brand === 'all' || b.brand === NS.brand);
  const T = list.reduce((a, b) => { const t = nsBill(b).t; a.pcs += t.pcs; a.net += t.net; a.cash += t.cash; if (b.kind !== 'smith') a.fine += t.fine; return a; }, { pcs: 0, net: 0, fine: 0, cash: 0 });
  el.innerHTML = head + `<div class="nsBar">${brand}<input type="month" value="${nsMon()}" onchange="NS.m=this.value;NS.open='';nsLoad()">${list.length ? '<button class="btn small secondary" onclick="nsPrintBills()">🖨 Print</button>' : ''}${list.some((b) => (b.lbl || []).length) ? '<button class="btn small secondary" onclick="nsLblRepSheet()">🏷 Label report</button>' : ''}</div>
    <div class="nsStats"><div><small>Bills</small><b>${list.length}</b></div><div><small>Pieces</small><b>${T.pcs}</b></div><div><small>Net wt</small><b>${nsg3(T.net)} g</b></div><div><small>Fine gold (suppliers)</small><b>${nsg3(T.fine)} g</b></div><div><small>Cash payable</small><b>${rupee2(T.cash)}</b></div></div>
    ${list.length ? list.map(nsBillCard).join('') : `<div class="card"><p class="hint" style="margin:0">No bills in ${nsMon()}. Tap ＋ New bill.</p></div>`}`;
}
function nsBillCard(b) {
  const { L, t } = nsBill(b), open = NS.open === b.id, smith = b.kind === 'smith', mine = b.byId === me.id || can('newStockAll') || me.role === 'admin';
  return `<div class="card nsBill ${open ? 'on' : ''}"><button class="nsRowBtn" onclick="NS.open=NS.open==='${b.id}'?'':'${b.id}';renderNs()"><span class="nsBr ${b.brand}">${nsBrandLbl(b.brand)}</span>
      <span class="t"><b>${esc(b.supplier)}</b>${smith ? ' <small class="inl">· handmade smith</small>' : ''}<small>${dshort(b.date)}${b.billNo ? ' · bill ' + esc(b.billNo) : ''} · ${b.lines.length} item${b.lines.length === 1 ? '' : 's'} · ${t.pcs} pcs</small></span>
      <span class="v"><b>${nsg3(t.net)} g</b><small>${smith ? 'received' : 'fine ' + nsg3(t.fine) + ' g'}${t.cash ? ' · ' + rupee2(t.cash) : ''}</small></span></button>
    ${open ? `<div class="nsIn"><div class="nsTblW"><table class="gTbl"><tr><th>Item</th><th class="r">Pcs</th><th class="r">Gross</th><th class="r">Tag</th><th class="r">Stone</th><th class="r">Net</th><th class="r">${smith ? 'Making' : 'Touch'}</th><th class="r">${smith ? 'To account' : 'Fine'}</th>${smith ? '<th class="r">Making ₹</th>' : ''}<th class="r">Stone ₹</th><th class="r">HM ₹</th></tr>
      ${b.lines.map((l, i) => { const x = L[i]; return `<tr><td><b>${esc(l.item)}</b> <small>${l.purity}</small>${l.note ? '<br><small>' + esc(l.note) + '</small>' : ''}</td><td class="r">${x.pcs}</td><td class="r">${nsg3(x.gross)}</td><td class="r">${x.tag ? nsg3(x.tag) : '—'}</td><td class="r">${x.stone ? nsg3(x.stone) : '—'}</td><td class="r"><b>${nsg3(x.net)}</b></td><td class="r">${l.mk ? l.mk + '%' : '—'}</td><td class="r"><b>${nsg3(x.fine)}</b></td>${smith ? `<td class="r">${x.mkCash ? rupee2(x.mkCash) : '—'}<br><small>${x.mkWt ? x.mkWt + ' g' : ''}</small></td>` : ''}<td class="r">${x.stoneChg ? rupee2(x.stoneChg) : '—'}</td><td class="r">${x.hm ? rupee2(x.hm) : '—'}</td></tr>`; }).join('')}
      <tr class="nsTot"><td>Total</td><td class="r">${t.pcs}</td><td class="r">${nsg3(t.gross)}</td><td class="r">${nsg3(t.tag)}</td><td class="r">${nsg3(t.stone)}</td><td class="r">${nsg3(t.net)}</td><td></td><td class="r">${nsg3(t.fine)}</td>${smith ? `<td class="r">${rupee2(t.mkCash)}</td>` : ''}<td class="r">${rupee2(t.stoneChg)}</td><td class="r">${rupee2(t.hm)}</td></tr></table></div>
      <div class="nsCash">${smith ? `<span>Making ${t.mkWt} g × ${rupee2(b.rate)}/g <b>${rupee2(t.mkCash)}</b></span>${t.polish ? `<span>Polishing <b>${rupee2(t.polish)}</b></span>` : ''}` : ''}<span>Stone <b>${rupee2(t.stoneChg)}</b></span><span>Hallmarking <b>${rupee2(t.hm)}</b></span><span>Delivery <b>${rupee2(t.delivery)}</b></span><span class="big">Cash payable <b>${rupee2(t.cash)}</b></span><span class="big">${smith ? 'To smith account' : 'Fine gold'} <b>${nsg3(t.fine)} g</b></span></div>
      ${b.note ? `<p class="hint">${esc(b.note)}</p>` : ''}<p class="hint" style="margin:4px 0 8px">Entered by ${esc(b.by)}${b.edBy ? ' · edited by ' + esc(b.edBy) : ''}</p>
      ${typeof nsLblHtml === 'function' ? nsLblHtml(b) : ''}
      <div class="actions"><button class="btn small" onclick="nsPack('${b.id}')">📦 Packing list</button>${mine ? `<button class="btn small soft" onclick="nsEdit('${b.id}')">✎ Edit</button>` : ''}${mine ? `<button class="btn small soft" onclick="nsMoveBrand('${b.id}')">⇄ Move to ${b.brand === 'grand' ? 'Yamie' : 'Grand'} stock</button>` : ''}${can('newStockAll') || me.role === 'admin' ? `<button class="btn small secondary" onclick="nsDel('${b.id}')">Delete</button>` : ''}</div></div>` : ''}</div>`;
}
function nsNew() { NS.edit = { date: today(), brand: NS.brand === 'grand' ? 'grand' : 'yamie', kind: 'supplier', supplier: '', billNo: '', rate: '', hmRate: localStorage.yod_nsHm || '', polish: '', delivery: '', note: '', lines: [nsBlank()] }; NS.cur = 0; NS.isEd = false; NS.last = null; renderNs(); }
function nsEdit(id) { const b = NS.bills.find((x) => x.id === id); if (!b) return; NS.edit = JSON.parse(JSON.stringify(b)); NS.edit.m = NS.m; NS.edit.lines.push(nsBlank(b.lines[b.lines.length - 1].purity)); NS.cur = NS.edit.lines.length - 1; NS.isEd = false; NS.last = null; renderNs(); }
// move a bill between Yamie and Grand stock (supplier account follows the bill)
async function nsMoveBrand(id) {
  const b = NS.bills.find((x) => x.id === id); if (!b) return;
  const to = b.brand === 'grand' ? 'yamie' : 'grand';
  if (!confirm(`Move the bill from ${b.supplier} (${b.date}) to ${nsBrandLbl(to)} stock?`)) return;
  try { const d = await api('np/save', { bill: Object.assign(JSON.parse(JSON.stringify(b)), { m: NS.m, brand: to }) }); toast(`✓ Moved to ${nsBrandLbl(to)} stock`); NS.m = d.m; NS.open = d.bill.id; nsLoad(); }
  catch (e) { toast(isNet(e) ? 'No internet — not moved' : e.message); }
}
async function nsDel(id) { const b = NS.bills.find((x) => x.id === id); if (!b || !confirm(`Delete the bill from ${b.supplier} (${b.date})?`)) return; try { await api('np/del', { m: NS.m, id }); toast('Deleted'); nsLoad(); } catch (e) { toast(e.message); } }
// ---------- bill form: one item at a time, finished items listed below ----------
function nsForm() {
  const B = NS.edit, smith = B.kind === 'smith', i = NS.cur, l = B.lines[i], items = (S.lists && S.lists.products) || [];
  const seg = (k, v, opts) => `<div class="choiceRow" style="margin:0">${opts.map(([x, t]) => `<button class="chip ${v === x ? 'active' : ''}" onclick="nsRead();${k === 'purity' ? `NS.edit.lines[NS.cur].purity='${x}'` : `NS.edit.${k}='${x}'`};renderNs()">${t}</button>`).join('')}</div>`;
  const inp = (id, v, ph, mode) => `<input id="${id}" inputmode="${mode || 'decimal'}" value="${esc(v == null ? '' : v)}" placeholder="${ph || ''}" oninput="nsCalc()">`;
  const done = B.lines.map((x, j) => ({ x, j })).filter(({ x, j }) => j !== i && x.item);
  const last = NS.last != null && B.lines[NS.last] && !l.item ? B.lines[NS.last] : null;
  const { L } = nsBill(B);
  $('vNs').innerHTML = `<div class="nsHead"><div><p class="kicker" style="margin:0">New stock</p><h1 class="h1" style="margin:0">${B.id ? 'Edit bill' : 'New bill'}</h1><p class="sub" style="margin:2px 0 0">${smith ? 'Handmade smith — received weight goes to the smith account; making % of the weight paid in cash' : 'Supplier — fine gold payable = net × making % (touch)'}</p></div><button class="btn secondary small" onclick="nsBack()">‹ Back</button></div>
    <div class="card"><div class="two"><div class="field"><label>Date</label><input type="date" id="nbD" value="${esc(B.date)}"></div><div class="field"><label>Stock for</label>${seg('brand', B.brand, [['yamie', 'Yamie'], ['grand', 'Grand']])}</div></div>
      <div class="field"><label>Supplier type</label>${seg('kind', B.kind, [['supplier', 'Supplier'], ['smith', 'Handmade smith']])}</div>
      <div class="two"><div class="field"><label>${smith ? 'Smith name' : 'Supplier'} <i class="req">*</i></label><input id="nbS" list="nbSL" value="${esc(B.supplier)}"><datalist id="nbSL">${NS.sup.filter((x) => (x.kind || 'supplier') === B.kind).map((x) => `<option value="${esc(x.name)}">`).join('')}</datalist></div><div class="field"><label>Bill / voucher no.</label><input id="nbN" value="${esc(B.billNo || '')}"></div></div>
      <div class="two">${smith ? `<div class="field"><label>Gold rate for making (₹/g) <i class="req">*</i></label>${inp('nbR', B.rate, '22K rate')}</div>` : ''}<div class="field"><label>Hallmarking ₹ per pc</label>${inp('nbH', B.hmRate, 'e.g. 45')}</div></div></div>
    ${last ? `<div class="gAsk gAskBig"><span>✓ Added <b>${esc(last.item)} ${last.purity}</b>. More of the same item in another weight or quantity?</span><span><button class="btn small" onclick="nsSame()">Yes, same item</button><button class="btn small secondary" onclick="nsRead();NS.last=null;renderNs()">No, new item</button></span></div>` : ''}
    <div class="card gLine" id="nsEntry"><h3>${NS.isEd ? 'Edit item ' + (i + 1) : 'New item'}</h3>
      <div class="field"><label>Item <i class="req">*</i></label><input id="nlI" list="nlIL" value="${esc(l.item)}" placeholder="Chain, Ring, Bangle…"><datalist id="nlIL">${items.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
      <div class="field"><label>Purity</label>${seg('purity', l.purity, Object.keys(NS_PUR).map((p) => [p, p]))}</div>
      <div class="two"><div class="field"><label>Pcs</label>${inp('nlP', l.pcs, '1', 'numeric')}</div><div class="field"><label>${smith ? 'Weight received' : 'Gross wt'} (g) <i class="req">*</i></label>${inp('nlG', l.gross, '0.000')}</div></div>
      <div class="two"><div class="field"><label>Tag wt per pc (g)</label>${inp('nlT', l.tagPc, '0.000')}<small class="hint" id="nlTT" style="margin:0"></small></div><div class="field"><label>Less stone wt (g)</label>${inp('nlS', l.stoneWt, '0.000')}</div></div>
      <div class="two"><div class="field"><label>Net wt (g)</label><input id="nlNet" disabled></div><div class="field"><label>${smith ? 'Making % of weight' : 'Making % (touch)'}</label>${inp('nlM', l.mk, smith ? 'e.g. 2.5' : 'e.g. 95')}</div></div>
      <div class="two"><div class="field"><label>${smith ? 'Weight to smith account (g)' : 'Fine wt (g)'}</label><input id="nlF" disabled></div>${smith ? '<div class="field"><label>Making in cash</label><input id="nlC" disabled></div>' : '<div></div>'}</div>
      <div class="two"><div class="field"><label>Stone charges (₹)</label>${inp('nlSc', l.stoneChg, '0')}</div><div class="field"><label>Hallmarking (₹)</label>${inp('nlH', l.hm, B.hmRate ? 'pcs × ₹' + B.hmRate : '0')}</div></div>
      <div class="field"><label>Note</label><input id="nlN" value="${esc(l.note || '')}" placeholder="Optional"></div>
      <div class="actions" style="margin-top:8px">${NS.isEd ? '<button class="btn secondary" onclick="nsCancelLine()">Cancel</button><button class="btn secondary" onclick="nsRemoveLine()">Remove</button>' : '<button class="btn secondary" onclick="NS.edit.lines[NS.cur]=nsBlank(NS.edit.lines[NS.cur].purity);renderNs()">Clear</button>'}<button class="btn" onclick="nsAddLine()">✓ ${NS.isEd ? 'Update item' : 'Add to bill'}</button></div></div>
    ${done.length ? `<details class="sec gList" open><summary>Items in this bill (${done.length})</summary><div class="in">${done.map(({ x, j }) => { const c = L[j]; return `<div class="gRow"><span class="no">${j + 1}</span><span class="t"><b>${esc(x.item)}</b> ${x.purity} · ${c.pcs} pc<small>${nsg3(c.gross)} − tag ${nsg3(c.tag)} − stone ${nsg3(c.stone)} = <b>net ${nsg3(c.net)} g</b> · ${x.mk}% · ${smith ? 'to account' : 'fine'} <b>${nsg3(c.fine)} g</b>${c.mkCash ? ' · making ' + rupee2(c.mkCash) : ''}${c.stoneChg ? ' · stone ' + rupee2(c.stoneChg) : ''}${c.hm ? ' · HM ' + rupee2(c.hm) : ''}</small></span><span class="a"><button class="btn small soft" onclick="nsEditLine(${j})">✎ Edit</button><button class="btn small secondary" onclick="nsDelLine(${j})">Delete</button></span></div>`; }).join('')}</div></details>` : ''}
    <div class="card">${smith ? `<div class="field"><label>Polishing / other charges (₹)</label>${inp('nbP', B.polish, '0')}</div>` : ''}<div class="two"><div class="field"><label>Delivery charges (₹)</label>${inp('nbDel', B.delivery, '0')}</div><div class="field"><label>Note</label><input id="nbNote" value="${esc(B.note || '')}"></div></div>
      <div class="nsCash" id="nsTot"></div><button class="btn block" onclick="nsSave()">Save bill</button></div>`;
  nsCalc();
}
function nsRead() {
  const B = NS.edit; if (!B || !$('nbD')) return;
  B.date = $('nbD').value; B.supplier = $('nbS').value.trim(); B.billNo = $('nbN').value.trim(); B.rate = $('nbR') ? $('nbR').value : B.rate; B.hmRate = $('nbH').value; B.polish = $('nbP') ? $('nbP').value : B.polish; B.delivery = $('nbDel').value; B.note = $('nbNote').value;
  const l = B.lines[NS.cur]; if (l && $('nlI')) Object.assign(l, { item: $('nlI').value.trim(), pcs: $('nlP').value, gross: $('nlG').value, tagPc: $('nlT').value, stoneWt: $('nlS').value, mk: $('nlM').value, stoneChg: $('nlSc').value, hm: $('nlH').value, note: $('nlN').value });
}
function nsCalc() {
  nsRead(); const B = NS.edit, smith = B.kind === 'smith', x = nsLine(B.lines[NS.cur], B);
  $('nlNet').value = nsg3(x.net) + ' g'; $('nlF').value = nsg3(x.fine) + ' g'; $('nlTT').textContent = x.tag ? `less ${x.pcs} × ${B.lines[NS.cur].tagPc} = ${nsg3(x.tag)} g` : '';
  if ($('nlC')) $('nlC').value = x.mkCash ? `${rupee2(x.mkCash)} (${x.mkWt} g)` : '—';
  const T = nsBill(Object.assign({}, B, { lines: B.lines.filter((l) => l.item) })).t;
  $('nsTot').innerHTML = `<span>Pcs <b>${T.pcs}</b></span><span>Gross <b>${nsg3(T.gross)} g</b></span><span>Net <b>${nsg3(T.net)} g</b></span><span class="big">${smith ? 'To smith account' : 'Fine gold'} <b>${nsg3(T.fine)} g</b></span>${smith ? `<span>Making ${T.mkWt} g <b>${rupee2(T.mkCash)}</b></span><span>Polishing <b>${rupee2(T.polish)}</b></span>` : ''}<span>Stone <b>${rupee2(T.stoneChg)}</b></span><span>Hallmarking <b>${rupee2(T.hm)}</b></span><span>Delivery <b>${rupee2(T.delivery)}</b></span><span class="big">Cash payable <b>${rupee2(T.cash)}</b></span>`;
}
function nsFresh() { const B = NS.edit; B.lines = B.lines.filter((l) => l.item); B.lines.push(nsBlank(B.lines.length ? B.lines[B.lines.length - 1].purity : '22K')); NS.cur = B.lines.length - 1; NS.isEd = false; NS.bak = null; }
function nsAddLine() {
  nsRead(); const B = NS.edit, l = B.lines[NS.cur], x = nsLine(l, B), smith = B.kind === 'smith';
  if (!l.item) return toast('Enter the item'); if (!(x.gross > 0)) return toast('Enter the weight'); if (x.net <= 0) return toast('Tag + stone weight is more than the gross weight');
  if (!(+l.mk > 0)) return toast(smith ? 'Enter the making %' : 'Enter the making % (touch), e.g. 95'); if (smith && !(+B.rate > 0)) return toast('Enter the gold rate for the making charge');
  if (B.hmRate) localStorage.yod_nsHm = B.hmRate;
  const wasEd = NS.isEd; nsFresh(); NS.last = wasEd ? null : B.lines.indexOf(l); renderNs();
  setTimeout(() => { const e = $('nsEntry'); if (e) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 40);
}
function nsSame() { nsRead(); const s = NS.edit.lines[NS.last]; Object.assign(NS.edit.lines[NS.cur], { item: s.item, purity: s.purity, tagPc: s.tagPc, mk: s.mk }); NS.last = null; renderNs(); setTimeout(() => $('nlG') && $('nlG').focus(), 50); }
function nsEditLine(j) { nsRead(); const B = NS.edit; if (NS.isEd || B.lines[NS.cur].item) return toast(NS.isEd ? 'Finish the item you are editing first' : 'Add or clear the item being entered first'); const t = B.lines[j]; B.lines = B.lines.filter((l) => l.item); NS.cur = B.lines.indexOf(t); NS.bak = JSON.parse(JSON.stringify(t)); NS.isEd = true; NS.last = null; renderNs(); setTimeout(() => $('nsEntry') && $('nsEntry').scrollIntoView({ block: 'start' }), 40); }
function nsCancelLine() { if (NS.bak) NS.edit.lines[NS.cur] = NS.bak; nsFresh(); renderNs(); }
function nsRemoveLine() { if (!confirm('Remove this item from the bill?')) return; NS.edit.lines.splice(NS.cur, 1); NS.last = null; nsFresh(); renderNs(); }
function nsDelLine(j) { nsRead(); const B = NS.edit; if (!confirm(`Remove ${B.lines[j].item} from the bill?`)) return; B.lines.splice(j, 1); if (NS.cur > j) NS.cur--; NS.last = null; renderNs(); }
function nsBack() { nsRead(); if (NS.edit.lines.some((l) => l.item) && !confirm('Leave without saving this bill?')) return; NS.edit = null; renderNs(); }
async function nsSave() {
  nsRead(); const B = NS.edit, smith = B.kind === 'smith', lines = B.lines.filter((l) => l.item);
  if (!B.supplier) return toast(smith ? 'Enter the smith name' : 'Enter the supplier'); if (!lines.length) return toast('Add at least one item');
  const bad = lines.find((l) => !(+l.gross > 0) || nsLine(l, B).net <= 0 || !(+l.mk > 0)); if (bad) return toast(`${bad.item}: check weight, tag / stone weight and making %`);
  try { const d = await api('np/save', { bill: Object.assign({}, B, { lines }) }); toast('✓ Bill saved'); NS.m = d.m; NS.open = d.bill.id; NS.edit = null; NS.tab = 'bills'; nsLoad(); } catch (e) { toast(e.message); }
}
// ---------- accounts ----------
function nsAcctListHtml(brand) {
  const list = (NS.parties || []).filter((p) => NS.brand === 'all' || p.brand === NS.brand).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal) || a.name.localeCompare(b.name));
  return `<div class="nsBar">${brand}<button class="btn small secondary" onclick="nsNewParty()">＋ Account</button></div>
    ${list.length ? `<div class="card" style="padding:4px 14px">${list.map((p) => `<button class="gRow nsAccRow" onclick="NS.acct='${esc(p.k)}';nsLoad()"><span class="nsBr ${p.brand}">${nsBrandLbl(p.brand)}</span><span class="t"><b>${esc(p.name)}</b><small>${p.kind === 'smith' ? `Handmade smith · calculation ${p.calc || 91.8}%` : 'Supplier · fine gold'} · ${p.n || 0} entries${p.last ? ' · last ' + dshort(p.last) : ''}</small></span><span class="v"><b class="${p.bal > 0 ? 'pay' : p.bal < 0 ? 'rec' : ''}">${p.bal ? nsg3(Math.abs(p.bal)) + ' g' : '0'}</b><small>${p.bal > 0 ? 'payable' : p.bal < 0 ? 'they owe us' : 'settled'}</small></span></button>`).join('')}</div>`
      : '<div class="card"><p class="hint" style="margin:0">No accounts yet. They open with the first bill, or tap ＋ Account.</p></div>'}`;
}
function nsNewParty() {
  window._np = { brand: 'yamie', kind: 'supplier' };
  const ch = (k, opts) => `<div class="choiceRow">${opts.map(([v, t], i) => `<button class="chip ${i ? '' : 'active'}" onclick="_np.${k}='${v}';[...this.parentNode.children].forEach(c=>c.classList.toggle('active',c===this))">${t}</button>`).join('')}</div>`;
  openSheet(`<h2>New account</h2><div class="field"><label>Name</label><input id="npN"></div><div class="field"><label>For</label>${ch('brand', [['yamie', 'Yamie'], ['grand', 'Grand']])}</div><div class="field"><label>Type</label>${ch('kind', [['supplier', 'Supplier'], ['smith', 'Handmade smith']])}</div>
    <button class="btn block" onclick="nsPartySave()">Open account</button>`);
}
async function nsPartySave() { try { const d = await api('np/acct', { party: { name: f('npN'), brand: _np.brand, kind: _np.kind } }); closeSheet(); NS.acct = d.party.k; nsLoad(); } catch (e) { toast(e.message); } }
function nsLedRows() {
  const P = NS.party, smith = P.kind === 'smith'; let run = 0;
  return (NS.led || []).map((e) => { const d = nsDelta(e); run = Math.round((run + d) * 1000) / 1000;
    const det = e.type === 'issue' ? `${nsg3(e.bullion)} g of ${e.purity} → ${e.calc}% = ${nsg3(e.alloyed)} g + alloy ${nsg3(e.alloy)} g = <b>${nsg3(e.total)} g</b>`
      : e.type === 'bill' ? `${e.billNo ? 'Bill ' + esc(e.billNo) + ' · ' : ''}${e.pcs || ''} pcs${smith ? ` · received ${nsg3(e.wt)} g` : ` · net ${nsg3(e.net)} g → fine ${nsg3(e.wt)} g`}${e.cash ? ' · cash ' + rupee2(e.cash) : ''}`
      : e.type === 'rtgs' ? `${nsg3(e.fine)} g fine → ${nsg3(e.conv)} g of ${e.purity} × ${rupee2(e.rate)} = ${rupee2(e.amt)}${e.other ? ' + ' + rupee2(e.other) : ''} + GST ${e.gstP}% ${rupee2(e.gst)} = <b>${rupee2(e.total)}</b>${e.utr ? ' · UTR ' + esc(e.utr) : ''}`
      : e.type === 'bullion' ? `${nsg3(e.fine)} g fine → <b>${nsg3(e.wt)} g of ${e.purity}</b> bullion` : esc(e.note || '');
    return { e, d, run, det }; });
}
function nsLedgerHtml() {
  const P = NS.party, smith = P.kind === 'smith', rows = nsLedRows(), adm = me.role === 'admin', calc = P.calc || 91.8;
  return `<div class="card"><div class="nsLedHead"><div><button class="btn small secondary" onclick="NS.acct='';NS.party=null;nsLoad()">‹ Accounts</button> <span class="nsBr ${P.brand}">${nsBrandLbl(P.brand)}</span>
      <h2 style="margin:10px 0 2px">${esc(P.name)}</h2><p class="hint" style="margin:0">${smith ? `Handmade smith · weights at their calculation point <b>${calc}%</b> <button class="btn small soft" onclick="nsCalcPt()">change</button>` : 'Supplier · balance in fine gold (100%)'}</p></div>
      <div class="nsBal ${P.bal > 0 ? 'pay' : P.bal < 0 ? 'rec' : ''}"><small>Closing balance</small><b>${nsg3(Math.abs(P.bal))} g</b><small>${P.bal > 0 ? 'Payable — ' + (smith ? 'smith' : 'supplier') : P.bal < 0 ? 'They owe us' : 'Settled'}</small></div></div>
    <div class="actions" style="flex-wrap:wrap;margin-top:12px">${smith ? '<button class="btn" onclick="nsIssueSh()">⇢ Issue gold</button>' : '<button class="btn" onclick="nsRtgsSh()">Settle · RTGS</button>'}<button class="btn secondary" onclick="nsBullionSh()">Settle · bullion</button><button class="btn small soft" onclick="nsAdjSh()">${(NS.led || []).some((e) => e.type === 'opening') ? 'Adjustment' : 'Opening balance'}</button>${rows.length ? '<button class="btn small secondary" onclick="nsPrintLedger()">🖨 Print</button>' : ''}</div></div>
    <div class="card"><h3>Account</h3>${rows.length ? `<div class="nsTblW"><table class="gTbl nsLed"><tr><th>Date</th><th>Entry</th><th class="r">${smith ? 'Received' : 'In'}</th><th class="r">${smith ? 'Issued' : 'Settled'}</th><th class="r">Balance</th><th></th></tr>
      ${rows.map(({ e, d, run, det }) => `<tr><td>${dshort(e.date)}</td><td><b>${NS_ETYPE[e.type]}</b>${e.doc ? ' · doc ' + esc(e.doc) : ''}<br><small>${det}</small></td><td class="r">${d > 0 ? nsg3(d) : ''}</td><td class="r">${d < 0 ? nsg3(-d) : ''}</td><td class="r"><b>${run < 0 ? '−' : ''}${nsg3(Math.abs(run))}</b></td><td>${adm && e.type !== 'bill' ? `<button class="btn small secondary" onclick="nsLedDel('${e.id}')">✕</button>` : ''}</td></tr>`).join('')}</table></div>` : '<p class="hint">No entries yet.</p>'}</div>`;
}
async function nsPost(entry, msg, extra) { try { const d = await api('np/acct', Object.assign({ k: NS.party.k, entry }, extra || {})); NS.party = d.party; NS.led = d.led; closeSheet(); toast(msg); renderNs(); } catch (e) { toast(e.message); } }
async function nsLedDel(id) { if (!confirm('Delete this entry?')) return; try { const d = await api('np/acct/del', { k: NS.party.k, id }); NS.led = d.led; nsLoad(); } catch (e) { toast(e.message); } }
function nsCalcPt() { openSheet(`<h2>Calculation point</h2><p class="sub">${esc(NS.party.name)} works out weights at this purity.</p><div class="field"><label>Calculation point %</label><input id="ncp" inputmode="decimal" value="${NS.party.calc || 91.8}"></div><button class="btn block" onclick="api('np/acct',{k:NS.party.k,party:{calc:f('ncp')}}).then((d)=>{NS.party=d.party;closeSheet();renderNs()}).catch((e)=>toast(e.message))">Save</button>`); }
const nsPick = (id, opts, v) => `<div class="choiceRow" id="${id}">${opts.map(([x, t]) => `<button class="chip ${String(x) === String(v) ? 'active' : ''}" data-v="${x}" onclick="[...this.parentNode.children].forEach(c=>c.classList.toggle('active',c===this));this.parentNode.dispatchEvent(new Event('pick'))">${t}</button>`).join('')}</div>`;
const nsPicked = (id) => { const a = document.querySelector('#' + id + ' .active'); return a ? +a.dataset.v : 0; };
function nsIssueSh() {
  const P = NS.party;
  openSheet(`<h2>⇢ Issue gold</h2><p class="sub">${esc(P.name)} · calculated to ${P.calc || 91.8}%</p>
    <div class="two"><div class="field"><label>Date</label><input type="date" id="niD" value="${today()}"></div><div class="field"><label>Doc no.</label><input id="niDoc"></div></div>
    <div class="field"><label>Bullion weight issued (g) <i class="req">*</i></label><input id="niB" inputmode="decimal" oninput="nsIssueOut()"></div>
    <div class="field"><label>Bullion purity</label>${nsPick('niP', [[99.9, '999'], [99.5, '995']], 99.9)}</div>
    <div class="field"><label>Calculation point %</label><input id="niC" inputmode="decimal" value="${P.calc || 91.8}" oninput="nsIssueOut()"></div>
    <div class="nsCash" id="niOut"></div><div class="field"><label>Note</label><input id="niN"></div>
    <button class="btn block" onclick="nsPost({type:'issue',date:f('niD'),doc:f('niDoc'),bullion:f('niB'),purity:nsPicked('niP'),calc:f('niC'),note:f('niN')},'Issue saved')">Save issue</button>`);
  $('niP').addEventListener('pick', nsIssueOut); nsIssueOut();
}
function nsIssueOut() { const x = nsIssue({ bullion: f('niB'), purity: nsPicked('niP'), calc: f('niC') }); $('niOut').innerHTML = `<span>Gold ${nsg3(x.bullion)} g of ${x.purity} calculated to ${x.calc}% <b>${nsg3(x.alloyed)} g</b></span><span>Alloy <b>${nsg3(x.alloy)} g</b></span><span class="big">Total issue <b>${nsg3(x.total)} g</b></span>`; }
function nsRtgsSh() {
  const P = NS.party;
  openSheet(`<h2>Settle by RTGS</h2><p class="sub">${esc(P.name)} · balance ${nsg3(P.bal)} g fine</p>
    <div class="two"><div class="field"><label>Date</label><input type="date" id="nrD" value="${today()}"></div><div class="field"><label>UTR / ref.</label><input id="nrU"></div></div>
    <div class="field"><label>Fine weight to settle (g)</label><input id="nrF" inputmode="decimal" value="${P.bal > 0 ? nsg3(P.bal) : ''}" oninput="nsRtgsOut()"></div>
    <div class="field"><label>Convert to purity</label>${nsPick('nrP', [[99.5, '99.5'], [99.9, '99.9']], 99.5)}</div>
    <div class="two"><div class="field"><label>Rate ₹/g <i class="req">*</i></label><input id="nrR" inputmode="decimal" oninput="nsRtgsOut()"></div><div class="field"><label>HUID / other charges ₹</label><input id="nrO" inputmode="decimal" oninput="nsRtgsOut()"></div></div>
    <div class="field"><label>GST %</label><input id="nrG" inputmode="decimal" value="3" oninput="nsRtgsOut()"></div>
    <div class="nsCash" id="nrOut"></div>
    <button class="btn block" onclick="nsPost({type:'rtgs',date:f('nrD'),utr:f('nrU'),fine:f('nrF'),purity:nsPicked('nrP'),rate:f('nrR'),other:f('nrO'),gst:f('nrG')},'RTGS settlement saved')">Save RTGS settlement</button>`);
  $('nrP').addEventListener('pick', nsRtgsOut); nsRtgsOut();
}
function nsRtgsOut() { const x = nsRtgs({ fine: f('nrF'), purity: nsPicked('nrP'), rate: f('nrR'), other: f('nrO'), gst: f('nrG') }); $('nrOut').innerHTML = `<span>Payable weight at ${x.purity} <b>${nsg3(x.conv)} g</b></span><span>Amount <b>${rupee2(x.amt)}</b></span><span>+ charges <b>${rupee2(x.other)}</b> = <b>${rupee2(x.base)}</b></span><span>GST ${x.gstP}% <b>${rupee2(x.gst)}</b></span><span class="big">Total payable <b>${rupee2(x.total)}</b></span><span>Closing after this <b>${nsg3(NS.party.bal - x.fine)} g</b></span>`; }
function nsBullionSh() {
  const P = NS.party, smith = P.kind === 'smith';
  openSheet(`<h2>Settle in bullion</h2><p class="sub">${esc(P.name)} · balance ${nsg3(P.bal)} g${smith ? ' at ' + (P.calc || 91.8) + '%' : ' fine'}</p>
    <div class="two"><div class="field"><label>Date</label><input type="date" id="nuD" value="${today()}"></div><div class="field"><label>Invoice / doc no.</label><input id="nuDoc"></div></div>
    <div class="field"><label>${smith ? 'Weight to settle (g at ' + (P.calc || 91.8) + '%)' : 'Fine weight to settle (g)'}</label><input id="nuF" inputmode="decimal" value="${P.bal > 0 ? nsg3(P.bal) : ''}" oninput="nsBullionOut()"></div>
    <div class="field"><label>Bullion purity</label>${nsPick('nuP', [[99.9, '99.9'], [99.5, '99.5']], 99.9)}</div>
    <div class="nsCash" id="nuOut"></div><button class="btn block" onclick="nsBullionSave()">Save bullion settlement</button>`);
  $('nuP').addEventListener('pick', nsBullionOut); nsBullionOut();
}
const nsBuFine = () => (NS.party.kind === 'smith' ? (+f('nuF') || 0) * (NS.party.calc || 91.8) / 100 : +f('nuF') || 0);
function nsBullionOut() { const x = nsBullion({ fine: nsBuFine(), purity: nsPicked('nuP') }); $('nuOut').innerHTML = `${NS.party.kind === 'smith' ? `<span>= ${nsg3(x.fine)} g fine</span>` : ''}<span class="big">Bullion to give <b>${nsg3(x.wt)} g of ${x.purity}</b></span><span>(= ${nsg3(x.fine)} g at 100%)</span>`; }
function nsBullionSave() {
  const smith = NS.party.kind === 'smith', x = nsBullion({ fine: nsBuFine(), purity: nsPicked('nuP') });
  nsPost(smith ? { type: 'adj', date: f('nuD'), doc: f('nuDoc'), wt: -(+f('nuF') || 0), note: `Settled in bullion: ${nsg3(x.wt)} g of ${x.purity}` } : { type: 'bullion', date: f('nuD'), doc: f('nuDoc'), fine: f('nuF'), purity: nsPicked('nuP') }, 'Bullion settlement saved');
}
function nsAdjSh() {
  const op = !(NS.led || []).some((e) => e.type === 'opening'), smith = NS.party.kind === 'smith';
  openSheet(`<h2>${op ? 'Opening balance' : 'Adjustment'}</h2><p class="sub">${smith ? 'grams at ' + (NS.party.calc || 91.8) + '%' : 'fine grams'} · + payable to them, − they owe us</p>
    <div class="two"><div class="field"><label>Date</label><input type="date" id="naD" value="${today()}"></div><div class="field"><label>Weight (g) ±</label><input id="naW" inputmode="decimal"></div></div>
    <div class="field"><label>${op ? 'Note' : 'Reason *'}</label><input id="naN"></div>
    <button class="btn block" onclick="nsPost({type:'${op ? 'opening' : 'adj'}',date:f('naD'),wt:f('naW'),note:f('naN')},'Saved')">Save</button>`);
}
// ---------- printing ----------
function nsPrint(h, title) {
  const doc = `<div class="pdoc">${h}<p style="font-size:11px;color:#555">Printed ${dt(Date.now())} by ${esc(me.name)}</p></div>`;
  if (NATIVE && NATIVE.printHtml) { NATIVE.printHtml('<!doctype html><html><head><meta charset="utf-8"><style>' + document.querySelector('style').textContent + ' #printArea{display:block}</style></head><body><div id="printArea">' + doc + '</div></body></html>', title); return; }
  $('printArea').innerHTML = doc; window.print(); setTimeout(() => { $('printArea').innerHTML = ''; }, 800);
}
function nsPrintBills() {
  const list = NS.bills.filter((b) => NS.brand === 'all' || b.brand === NS.brand);
  nsPrint(`<h1>New stock — ${NS.brand === 'all' ? 'Yamie & Grand' : nsBrandLbl(NS.brand)} — ${nsMon()}</h1><table><tr><th>Date</th><th>For</th><th>Supplier</th><th>Item</th><th>Purity</th><th class="r">Pcs</th><th class="r">Gross</th><th class="r">Tag</th><th class="r">Stone</th><th class="r">Net</th><th class="r">Making</th><th class="r">Fine / credit</th><th class="r">Cash ₹</th></tr>
    ${list.map((b) => { const { L, t } = nsBill(b); return b.lines.map((l, i) => { const x = L[i]; return `<tr><td>${i ? '' : b.date}</td><td>${i ? '' : nsBrandLbl(b.brand)}</td><td>${i ? '' : esc(b.supplier) + (b.kind === 'smith' ? ' (smith)' : '') + (b.billNo ? ' · ' + esc(b.billNo) : '')}</td><td>${esc(l.item)}</td><td>${l.purity}</td><td class="r">${x.pcs}</td><td class="r">${nsg3(x.gross)}</td><td class="r">${nsg3(x.tag)}</td><td class="r">${nsg3(x.stone)}</td><td class="r">${nsg3(x.net)}</td><td class="r">${b.brand === 'grand' && b.kind !== 'smith' ? '' : l.mk + '%'}</td><td class="r">${nsg3(x.fine)}</td><td class="r">${x.mkCash ? rupee2(x.mkCash) : ''}</td></tr>`; }).join('') + `<tr><th colspan="5">Bill total${t.polish ? ' · polishing ' + rupee2(t.polish) : ''} · stone ${rupee2(t.stoneChg)} · HM ${rupee2(t.hm)} · delivery ${rupee2(t.delivery)}</th><th class="r">${t.pcs}</th><th class="r">${nsg3(t.gross)}</th><th class="r">${nsg3(t.tag)}</th><th class="r">${nsg3(t.stone)}</th><th class="r">${nsg3(t.net)}</th><th></th><th class="r">${nsg3(t.fine)}</th><th class="r">${rupee2(t.cash)}</th></tr>`; }).join('')}</table>`, 'New stock ' + nsMon());
}
function nsPrintLedger() {
  const P = NS.party, rows = nsLedRows();
  nsPrint(`<h1>${esc(P.name)} — ${P.kind === 'smith' ? 'smith' : 'supplier'} account (${nsBrandLbl(P.brand)})</h1><p>${P.kind === 'smith' ? 'Weights at calculation point ' + (P.calc || 91.8) + '%' : 'Fine gold (100%)'} · Closing balance <b>${nsg3(Math.abs(P.bal))} g ${P.bal > 0 ? 'payable' : P.bal < 0 ? 'receivable' : ''}</b></p>
    <table><tr><th>Date</th><th>Entry</th><th>Doc</th><th>Details</th><th class="r">In g</th><th class="r">Out g</th><th class="r">Balance g</th></tr>${rows.map(({ e, d, run, det }) => `<tr><td>${e.date}</td><td>${NS_ETYPE[e.type]}</td><td>${esc(e.doc || '')}</td><td>${det}</td><td class="r">${d > 0 ? nsg3(d) : ''}</td><td class="r">${d < 0 ? nsg3(-d) : ''}</td><td class="r">${run < 0 ? '−' : ''}${nsg3(Math.abs(run))}</td></tr>`).join('')}</table>`, P.name + ' account');
}
// Packing list for one bill — A4 portrait, weights only (no making, no fine weight, no amounts)
function nsPack(id) {
  const b = NS.bills.find((x) => x.id === id); if (!b) return;
  const { L, t } = nsBill(b), shop = b.brand === 'grand' ? 'Grand Jewellers' : 'Yamie Fine Jewellery';
  const h = `<style>@page{size:A4 portrait;margin:12mm}.nsPk{font:12px Arial,sans-serif;color:#222}.nsPk h1{font:700 20px Georgia,serif;margin:0;color:#78213f}.nsPk .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #78213f;padding-bottom:8px;margin-bottom:10px}
    .nsPk table{width:100%;border-collapse:collapse;margin:8px 0}.nsPk th,.nsPk td{border:1px solid #bbb;padding:6px 7px;text-align:left}.nsPk th{background:#f3ecee;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.nsPk .r{text-align:right}.nsPk tfoot td{font-weight:700;background:#faf6f7}
    .nsPk .meta td{border:0;padding:2px 0}.nsPk .sig{display:flex;gap:24px;margin-top:48px}.nsPk .sig div{flex:1;border-top:1px solid #555;padding-top:4px;font-size:11px;color:#555}</style>
    <div class="nsPk"><div class="hd"><div><h1>${shop}</h1><div style="font-size:11px;color:#555">New stock</div></div><div style="text-align:right"><b style="font-size:16px;letter-spacing:.08em">PACKING LIST</b><br>${dt(b.date)}</div></div>
    <table class="meta"><tr><td><b>${b.kind === 'smith' ? 'Smith' : 'Supplier'}:</b> ${esc(b.supplier)}</td><td class="r"><b>Bill / voucher no.:</b> ${esc(b.billNo || '—')}</td></tr></table>
    <table><thead><tr><th style="width:28px">#</th><th>Item</th><th>Purity</th><th class="r">Pcs</th><th class="r">Gross wt (g)</th><th class="r">Tag wt (g)</th><th class="r">Stone wt (g)</th><th class="r">Net wt (g)</th><th>Note</th></tr></thead>
      <tbody>${b.lines.map((l, i) => { const x = L[i]; return `<tr><td>${i + 1}</td><td>${esc(l.item)}</td><td>${l.purity}</td><td class="r">${x.pcs}</td><td class="r">${nsg3(x.gross)}</td><td class="r">${x.tag ? nsg3(x.tag) : '—'}</td><td class="r">${x.stone ? nsg3(x.stone) : '—'}</td><td class="r"><b>${nsg3(x.net)}</b></td><td>${esc(l.note || '')}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td colspan="3">Total · ${b.lines.length} item${b.lines.length === 1 ? '' : 's'}</td><td class="r">${t.pcs}</td><td class="r">${nsg3(t.gross)}</td><td class="r">${nsg3(t.tag)}</td><td class="r">${nsg3(t.stone)}</td><td class="r">${nsg3(t.net)}</td><td></td></tr></tfoot></table>
    ${b.note ? `<p><b>Note:</b> ${esc(b.note)}</p>` : ''}
    <div class="sig"><div>Packed by</div><div>Checked by</div><div>Received by</div></div></div>`;
  nsPrint(h, 'Packing list ' + (b.billNo || b.supplier));
}

// ======================================================================
// Order details: header, stage track, next steps, tabs, action sheets
// ======================================================================
const MILESTONES = [['Enquiry', ['enquiry']], ['Estimate', ['estimate']], ['Approved', ['approved']], ['Confirmed', ['confirmed']],
  ['Vendor', ['vendor', 'production', 'rework']], ['QC', ['received', 'qc_fail', 'qc_ok']], ['Final price', ['final', 'final_ok']], ['Ready', ['ready']], ['Closed', ['closed']]];
const QC_CHECKS = ['Approved design revision matches', 'Purity & hallmark (HUID) verified', 'Weight & dimensions within tolerance',
  'Stones: type, count, size, setting, condition', 'Size / length & workmanship', 'Polish & finish, no damage, complete'];
const getO = () => orders.find((o) => o.id === cur.id);

function openSheet(html) { $('sheet').innerHTML = '<button class="x" onclick="closeSheet()">✕</button>' + html; $('sheetBg').classList.add('on'); }
function closeSheet() { $('sheetBg').classList.remove('on'); refresh(); }

function nextActions(o) {
  const a = [], s = o.status, est = lastOf(o.ests);
  const add = (perm, label, fn, cls) => { if (!perm || can(perm)) a.push([label, fn, cls || '']); };
  if (s === 'enquiry') { add('enquiry', 'Edit items & price', `editOrder('${o.id}')`); add('estimate', 'Issue estimate', `issueEstimate('${o.id}')`, 'main'); }
  if (s === 'estimate') {
    add('', 'Send estimate card (WhatsApp)', `sendEstimate('${o.id}')`, 'main');
    add('approve', 'Record customer approval', 'shApprove()');
    add('', 'Print / PDF estimate', `printEstimate('${o.id}')`);
    add('estimate', 'Making on card: ' + ({ type: 'amount + type', amount: 'amount only', hide: 'hidden' })[mkShowOf(o)], 'shMkShow()');
    add('estimate', "Re-issue at today's rates", `issueEstimate('${o.id}')`);
    add('enquiry', 'Revise items', `editOrder('${o.id}')`);
  }
  if (s === 'approved') {
    const short = verified(o, 'advance') < num(est.minAdv), wv = noAdvWaived(o);
    if ((short && !wv) || !(o.pays || []).length) add('advance', 'Record advance', "shPay('advance')", wv ? '' : 'main');
    add('confirm', wv && short ? 'Confirm order (without advance)' : 'Confirm order', 'shConfirm()', !short || wv ? 'main' : '');
    if (short && !wv && noAdvState(o) !== 'wait' && isSpecialCust(o.cust.phone) && (can('noadvance') || me.role === 'admin')) add('', '⭐ Confirm without advance (special customer)', 'shNoAdv()');
    add('enquiry', 'Revise items (needs re-approval)', `editOrder('${o.id}')`);
  }
  if (s === 'confirmed') add('vendor', 'Assign vendor & ETD', 'shVendor()', 'main');
  if (s === 'vendor') {
    add('', 'Send work order to vendor', 'shWorkOrder()', o.vendor.sentAt ? '' : 'main');
    add('production', 'Vendor acknowledged · in production', 'shAck()', o.vendor.sentAt ? 'main' : '');
    add('vendor', 'Change vendor / ETD', 'shVendor()');
  }
  if (['production', 'rework'].includes(s)) {
    add('receive', 'Receive in store', 'shReceive()', 'main');
    add('production', 'Log vendor follow-up', 'shFollow()');
    add('vendor', 'Change ETD', 'shEtd()');
    if (!o.vendor.dispAt) add('production', 'Vendor dispatched', `markDispatched('${o.id}')`);
  }
  if (s === 'received') add('qc', 'QC inspection', 'shQC()', 'main');
  if (s === 'qc_fail') add('production', 'Send for rework', 'shRework()', 'main');
  if (s === 'qc_ok') add('finalprice', 'Calculate final price', 'shFinal()', 'main');
  if (s === 'final') {
    const fin = lastOf(o.finals);
    add('approvefinal', 'Approve final price', 'shApproveFinal()', 'main');
    add('finalprice', 'Recalculate / discount', 'shFinal()');
  }
  if (s === 'final_ok') add('ready', 'Order ready: send card with final price', `sendReady('${o.id}')`, 'main');
  if (['final_ok', 'ready'].includes(s)) add('finalprice', o.delivery ? `Delivery: ${o.delivery.mode === 'courier' ? 'courier · ' + o.delivery.by : 'store pickup'} — change` : 'Pickup or courier? (customer reply)', 'shDelivery()', s === 'ready' && !o.delivery ? 'main' : '');
  if (s === 'ready') {
    if (!o.inv) add('advance', 'Link ERP invoice', 'shInvoice()', o.delivery ? 'main' : '');
    if (o.inv && balance(o) > 1) add('advance', 'Record balance payment', "shPay('balance')", 'main');
    add('close', 'Hand over & close', 'shClose()', o.inv && balance(o) <= 1 ? 'main' : '');
    if (o.inv) add('advance', 'Edit invoice', 'shInvoice()');
  }
  if (stage(o) === 'ord' && o.ono && s !== 'hold') add('', 'Update customer (WhatsApp)', 'shUpdate()');
  if (s === 'hold') add(o.ono ? 'cancel' : 'enquiry', 'Resume', `resumeOrder('${o.id}')`, 'main');
  else if (!['closed', 'lost'].includes(s) && !['received', 'qc_fail', 'qc_ok', 'final', 'final_ok', 'ready'].includes(s)) add(o.ono ? 'cancel' : 'enquiry', o.ono ? 'Hold / cancel order' : 'Hold / mark lost', 'shOutcome()');
  return a;
}

function renderDetail() {
  const o = getO();
  if (!o) { $('vDetail').innerHTML = '<div class="empty"><b>←</b>Choose an enquiry or order.</div>'; return; }
  const c = o.cust || {}, est = lastOf(o.ests), fin = lastOf(o.finals);
  const curM = MILESTONES.findIndex((m) => m[1].includes(o.status));
  const acts = nextActions(o);
  const tabs = [['next', 'Overview'], ['items', 'Items'], ['pay', 'Payments'], ['vendor', 'Vendor & QC'], ['docs', 'Documents'], ['log', 'History']];
  $('vDetail').innerHTML = `
    ${document.body.classList.contains('desk') ? '' : '<button class="btn small secondary" onclick="go(\'vOrders\')" style="margin-bottom:10px">‹ Orders</button>'}
    <div class="card">
      <div class="dHead"><div class="ref">${esc(refOf(o))}${o.ono && o.estNo ? `<small>from ${esc(o.estNo)}${est && est.v > 1 ? ' v' + est.v : ''}</small>` : ''}</div>${pill(o)}</div>
      <h3 style="margin:10px 0 2px">${esc(c.name)}</h3>
      <p class="sub" style="margin:0 0 8px">${esc(c.phone)} · ${esc(c.src || '')} · by ${esc(o.createdBy || '')} ${dshort(o.createdAt)}</p>
      <div class="kv"><span>${fin ? 'Final amount' : 'Estimated amount'}</span><span><b>${orderValue(o) ? rupee(orderValue(o)) : '—'}</b></span></div>
      ${o.promise ? `<div class="kv"><span>Promised delivery</span><span class="${isOverdue(o) ? 'overdue' : ''}">${dt(o.promise)}</span></div>` : ''}
      ${o.vendor && o.vendor.etd ? `<div class="kv"><span>Vendor ETD</span><span>${dt(o.vendor.etd)} · ${esc(o.vendor.name)}</span></div>` : ''}
      ${o.fromPc && !o.fromPc.seen ? `<div class="okBox">Sent from Price Check by ${esc(o.fromPc.by)} · ${dtt(o.fromPc.at)}${o.cust.notes ? ' · ' + esc(o.cust.notes) : ''}${can('enquiry') ? ` <button class="btn small" style="margin-left:8px" onclick="step(cur.id,(x)=>{x.fromPc.seen=true},'Taken up from Price Check','Taken up')">Take it up</button>` : ''}</div>` : ''}
      ${['hold', 'lost'].includes(o.status) && o.outcome ? `<div class="warnBox">${esc(stLabel(o.status))}: ${esc(o.outcome.reason)}</div>` : ''}
      ${noAdvHtml(o)}
      <div class="actions"><button class="btn small soft" onclick="waChat('${o.id}')">WhatsApp</button>${me.role === 'admin' ? `<button class="btn small soft" onclick="shSpecial()">${isSpecialCust(o.cust.phone) ? '⭐ Special' : '☆ Mark special'}</button>` : isSpecialCust(o.cust.phone) ? '<span class="badge g" style="align-self:center">⭐ Special customer</span>' : ''}<button class="btn small soft" onclick="callCust('${o.id}')">Call</button><button class="btn small soft" onclick="saveToContacts(getO().cust.name, getO().cust.phone, 'Yamie customer · ' + refOf(getO()))">Save to contacts</button>
        ${can('delete') && !o.ono && me.role !== 'admin' ? `<button class="btn small danger" onclick="delOrder('${o.id}')">Delete</button>` : ''}
        ${!['closed', 'lost'].includes(o.status) ? `<button class="btn small soft" onclick="shReview()">Ask for review${openReviews(o).length ? ' (' + openReviews(o).length + ' open)' : ''}</button>` : ''}
        ${me.role === 'admin' ? `<button class="btn small secondary" onclick="shAdmin()">Admin: edit / reset / delete</button>` : ''}</div>
      <div class="stage">${MILESTONES.map((m, i) => `<span class="${i < curM ? 'done' : i === curM ? 'now' : ''}">${i < curM ? '✓ ' : ''}${m[0]}</span>`).join('')}</div>
    </div>
    ${acts.length ? `<div class="card"><h3>Next step</h3><div class="next">${acts.map(([l, f, cl]) => `<button class="btn ${cl === 'main' ? '' : 'secondary'}" onclick="${f}">${esc(l)}</button>`).join('')}</div>
      ${tasksFor(o).length ? `<p class="hint">${tasksFor(o).map((t) => esc(t[0])).join(' · ')}</p>` : ''}</div>` : ''}
    <div class="tabs">${tabs.map(([k, l]) => `<button class="chip ${cur.tab === k ? 'active' : ''}" onclick="cur.tab='${k}';renderDetail()">${l}</button>`).join('')}</div>
    <div id="dTab"></div>`;
  ({ next: tabOverview, items: tabItems, pay: tabPay, vendor: tabVendor, docs: tabDocs, log: tabLog })[cur.tab](o);
}

function tabOverview(o) {
  const est = lastOf(o.ests), fin = lastOf(o.finals);
  let h = reviewCard(o) + czCompare(o);
  if (fin) h += `<div class="card"><h3>Final price v${fin.v} <span class="badge">${fin.ok ? 'approved' : 'to approve'}${fin.valid ? ' · valid till ' + dshort(fin.valid) : ''}</span>${canValid() && fin.ok && ['final_ok', 'ready'].includes(o.status) ? ` <button class="btn small soft" onclick="shValid('finals')">Change validity</button>` : ''}</h3>${breakdownHtml(fin, fin.items || o.items, { label: 'Final price' })}
    ${payRows(o, fin.total)}
    <div class="kv"><span>Basis</span><span>${esc(fin.basis)}</span></div>
    <div class="kv"><span>Difference from estimate</span><span class="${fin.needCust ? 'overdue' : ''}">${fin.var >= 0 ? '+' : ''}${rupee(fin.var)} (${fin.varPct}%)</span></div></div>`;
  if (est) h += `<div class="card"><h3>Estimate ${esc(est.no || '')}${est.v > 1 ? ' v' + est.v : ''} <span class="badge">${dshort(est.at)}${est.valid ? ' · valid till ' + dshort(est.valid) : ''}</span>${canValid() && ['estimate', 'approved'].includes(o.status) ? ` <button class="btn small soft" onclick="shValid('ests')">Change validity</button>` : ''}</h3>${breakdownHtml(est, est.items)}
    <div class="kv"><span>Booking advance (min ${S.minAdv}%)</span><span>${rupee(est.minAdv)}</span></div>
    <div class="kv"><span>Advance to lock the gold rate</span><span>${rupee(est.lock)}</span></div></div>`;
  else if (o.items.length) { const b = priceOrder(o.items, S.rates, o.disc); h += `<div class="card"><h3>Draft price <span class="badge">today's rates</span></h3>${breakdownHtml(b, o.items)}</div>`; }
  if (o.approval) h += `<div class="card"><h3>Customer approval</h3><div class="kv"><span>When</span><span>${dtt(o.approval.at)} · ${esc(o.approval.ch)}</span></div><div class="kv"><span>Evidence</span><span>${esc(o.approval.ev)}</span></div><div class="kv"><span>Recorded by</span><span>${esc(o.approval.by)}</span></div></div>`;
  if (o.ono) h += `<div class="card"><h3>Order</h3><div class="kv"><span>Confirmed</span><span>${dtt(o.confirmedAt)} · ${esc(o.confirmedBy)}</span></div>
    <div class="kv"><span>Gold rate</span><span>${o.lock === 'full' ? 'Locked at ' + rupee(rateOf(o.items[0].purity, o.lockRates)) + '/g (' + purShort(o.items[0].purity) + ')' : 'Not locked — final price at the rate on delivery'}</span></div>
    <div class="kv"><span>Verified paid</span><span>${rupee(verified(o))}</span></div><div class="kv"><span>Balance</span><span>${rupee(balance(o))}</span></div></div>`;
  if (o.cust && o.cust.notes) h += `<div class="card"><h3>Notes</h3><p class="sub" style="margin:0">${esc(o.cust.notes)}</p></div>`;
  $('dTab').innerHTML = h || '<div class="empty">Nothing yet.</div>';
}
function tabItems(o) {
  $('dTab').innerHTML = o.items.map((it, i) => `<div class="card"><h3>Item ${i + 1}: ${num(it.qty) > 1 ? it.qty + ' × ' : ''}${esc(it.product)} <span class="badge">rev ${it.rev || 1}</span></h3>
    ${(it.refs || []).length ? `<p class="hint" style="margin:0 0 4px">Customer's reference images</p><div class="thumbs" style="margin-bottom:10px">${it.refs.map((p) => `<div class="th"><img src="${esc(imgUrl(p))}" onclick="zoomImg(this.src,'Reference')" alt=""></div>`).join('')}</div>` : ''}
    ${(it.photos || []).length ? `<div class="thumbs" style="margin-bottom:10px">${it.photos.map((p) => `<div class="th"><img src="${esc(imgUrl(p))}" onclick="window.open(this.src)" alt=""></div>`).join('')}</div>` : ''}
    ${[['Category', it.cat], ['Design', (it.design === 'ours' ? 'Our design' : 'Customised') + (it.designNo ? ' #' + it.designNo : '')], ['Model no.', it.model], ['Details', it.details], ['Customisation', it.custom],
      ['Metal', purLabel(it.purity) + ' · ' + it.colour], ['Approx. net / gross', g3(it.wt) + ' / ' + g3(it.gwt)], ['Size / length', it.size], ['Width / thickness', it.dims],
      ['Preferred vendor', it.vendor], ['Production notes', it.prodNotes]].filter((r) => r[1]).map((r) => `<div class="kv"><span>${r[0]}</span><span>${esc(r[1])}</span></div>`).join('')}
    ${(it.stones || []).map((s) => `<div class="kv"><span>${esc((s.grp ? s.grp + ' · ' : '') + stoneLabel(s.type))}</span><span>${esc([s.shape, s.size, czCtTx(s), s.pcs ? s.pcs + ' pc' : '', s.quality, s.setting].filter(Boolean).join(' · '))}${num(s.charge) ? ' · ' + rupee(s.charge) : ''}</span></div>${czInfo(s)}`).join('')}
    ${karatTable(it, lastOf(o.ests) ? lastOf(o.ests).rates : S.rates)}
  </div>`).join('') + (EDITABLE.includes(o.status) && can('enquiry') ? `<button class="btn soft block" onclick="editOrder('${o.id}')">Edit items</button>` : '');
}
function tabPay(o) {
  const est = lastOf(o.ests);
  $('dTab').innerHTML = `<div class="card"><h3>Payments</h3>
    ${est ? `<div class="kv"><span>Minimum booking advance</span><span>${rupee(est.minAdv)}</span></div><div class="kv"><span>Advance to lock the gold rate</span><span>${rupee(est.lock)}</span></div>` : ''}
    <div class="kv"><span>Verified advance</span><span><b>${rupee(verified(o, 'advance'))}</b></span></div>
    ${est && o.status === 'approved' && verified(o, 'advance') < est.minAdv ? `<div class="warnBox">Short by ${rupee(est.minAdv - verified(o, 'advance'))} (verified payments only).</div>` : ''}
    ${(o.pays || []).map((p) => `<div class="pay"><div><b>${p.kind === 'refund' ? '−' : ''}${rupee2(p.amt)}</b> · ${esc(p.kind)} · ${esc(p.mode)}<small>${esc(p.ref || '')} · ${dtt(p.at)} · ${esc(p.by || '')}</small>
      <small style="color:${p.ok ? 'var(--ok)' : 'var(--warn)'}">${p.ok ? '✓ verified by ' + esc(p.ok.by) : 'Not verified yet'}</small></div>
      <span>${!p.ok && can('verify') ? `<button class="btn small ok" onclick="verifyPay('${o.id}','${p.id}')">Verify</button>` : ''}${me.role === 'admin' ? ` <button class="btn small soft" onclick="shPayEdit('${p.id}')">Edit</button>` : ''}</span></div>${p.edits ? `<small class="hint" style="display:block;margin:-4px 0 8px">✎ ${p.edits.map((e) => esc(e.by + ' · ' + dtt(e.at) + ' · ' + e.why)).join('<br>✎ ')}</small>` : ''}`).join('') || '<p class="hint">No payments yet.</p>'}
    <div class="kv"><span>Verified total</span><span>${rupee(verified(o))}</span></div><div class="kv tot"><span>Balance</span><span>${rupee(balance(o))}</span></div>
    ${o.inv ? `<div class="kv"><span>ERP invoice</span><span>${esc(o.inv.no)} · ${rupee2(o.inv.amt)}</span></div>` : ''}
    ${o.handover && o.handover.to ? `<div class="kv"><span>Handed over</span><span>${esc(o.handover.to)} · ${dtt(o.handover.at)}</span></div>` : ''}
    ${(o.approval || o.ono) && !['closed', 'lost'].includes(o.status) && can('advance') ? `<div class="actions"><button class="btn small soft" onclick="shPay('${o.ono ? 'balance' : 'advance'}')">+ Record payment</button>${me.role === 'admin' ? '<button class="btn small soft" onclick="shPay(\'refund\')">Refund</button>' : ''}</div>` : ''}</div>`;
}
function tabVendor(o) {
  const v = o.vendor;
  let h = v ? `<div class="card"><h3>${esc(v.name)} <span class="badge">ETD ${dshort(v.etd)}</span></h3>
    <div class="kv"><span>Internal due</span><span>${dt(v.due)}</span></div>
    <div class="kv"><span>Work order sent</span><span>${v.sentAt ? dtt(v.sentAt) : '—'}</span></div>
    <div class="kv"><span>Vendor acknowledged</span><span>${v.ackAt ? dtt(v.ackAt) + ' ' + esc(v.ref || '') : '—'}</span></div>
    <div class="kv"><span>Dispatched</span><span>${v.dispAt ? dtt(v.dispAt) : '—'}</span></div>
    ${can('viewcost') ? `<div class="kv"><span>Vendor cost (restricted)</span><span>${v.cost ? rupee(v.cost) : '—'}</span></div>` : ''}
    ${vendorPhone(v.name) ? `<div class="actions"><button class="btn small soft" onclick="callNo('${esc(vendorPhone(v.name))}')">Call vendor</button></div>` : ''}</div>` : '<div class="empty">No vendor assigned yet.</div>';
  if ((o.fu || []).length) h += `<div class="card"><h3>Follow-ups</h3><div class="log">${o.fu.slice().reverse().map((f) => `<div><b>${esc(f.note)}</b><small>${dtt(f.at)} · ${esc(f.ch)} · ${esc(f.by)}${f.next ? ' · next ' + dshort(f.next) : ''}</small></div>`).join('')}</div></div>`;
  (o.recv || []).forEach((r, k) => { h += `<div class="card"><h3>Received ${k ? '(after rework)' : ''} <span class="badge">${r.date ? dshort(r.date) : dshort(r.at)}</span></h3>
    ${r.vendor || r.vinv ? `<div class="kv"><span>Vendor · invoice</span><span>${esc(r.vendor || '')} · ${esc(r.vinv || '—')}</span></div>` : ''}
    ${o.items.map((it, i) => `<div class="kv"><span>Item ${i + 1} ${r.purs ? purShort(r.purs[it.id]) : ''} G / N</span><span>${g3(r.gwts && r.gwts[it.id])} / ${g3(r.wts && r.wts[it.id])} <small>(est. ${g3(it.wt)})</small></span></div>`).join('')}
    ${(r.photos || []).length ? `<div class="thumbs" style="margin:8px 0">${r.photos.map((p) => `<div class="th"><img src="${esc(imgUrl(p))}" onclick="window.open(this.src)" alt=""></div>`).join('')}</div>` : ''}
    <div class="kv"><span>Pieces · by</span><span>${r.pcs} · ${esc(r.by || '')}</span></div>${r.dev ? `<div class="kv"><span>Deviations</span><span>${esc(r.dev)}</span></div>` : ''}</div>`; });
  if ((o.qc || []).length) h += `<div class="card"><h3>QC</h3><div class="log">${o.qc.map((q) => `<div><b style="color:${q.ok ? 'var(--ok)' : 'var(--bad)'}">${q.ok ? '✓ Approved' : '✕ Rejected'}</b>${q.note ? ' · ' + esc(q.note) : ''}<small>${dtt(q.at)} · ${esc(q.by || '')}</small></div>`).join('')}</div></div>`;
  $('dTab').innerHTML = h;
}
function tabDocs(o) {
  const c = o.cust || {};
  $('dTab').innerHTML = `<div class="card"><h3>Cards & documents</h3><div class="next">
    ${(o.ests || []).slice().reverse().map((e) => `<button class="btn secondary" onclick="sendEstimate('${o.id}',${e.v})">Estimate ${esc(e.no || '')}${e.v > 1 ? ' v' + e.v : ''} · ${rupee(e.total)} — share</button>`).join('')}
    ${o.ests && o.ests.length ? `<button class="btn secondary" onclick="printEstimate('${o.id}')">Print / PDF estimate</button>` : ''}
    ${o.vendor ? `<button class="btn secondary" onclick="sendWorkOrder('${o.id}')">Vendor work order card (no prices)</button>` : ''}
    ${['ready', 'closed'].includes(o.status) ? `<button class="btn secondary" onclick="sendReady('${o.id}',true)">Order ready card</button>` : ''}
  </div></div>
  <div class="card"><h3>Shared</h3><div class="log">${(o.log || []).filter((l) => /^Shared/.test(l.a)).reverse().map((l) => `<div><b>${esc(l.a)}</b><small>${dtt(l.t)} · ${esc(l.by)} · share opened, delivery not confirmed</small></div>`).join('') || '<p class="hint">Nothing shared yet.</p>'}</div></div>`;
}
function tabLog(o) {
  $('dTab').innerHTML = `<div class="card"><div class="log">${(o.log || []).slice().reverse().map((l) => `<div><b>${esc(l.a)}</b>${l.d ? ' · ' + esc(l.d) : ''}<small>${dtt(l.t)} · ${esc(l.by)}</small></div>`).join('')}</div></div>`;
}

// ---------------- simple actions ----------------
const vendorPhone = (name) => (vendors.find((v) => v.name === name) || {}).phone || '';
function callNo(n) { if (NATIVE && NATIVE.callNumber) NATIVE.callNumber(n); else location.href = 'tel:' + n.replace(/[^\d+]/g, ''); }
function callCust(id) { const o = orders.find((x) => x.id === id); callNo((o.cust || {}).phone || ''); }
function openWa(phone, text) {
  const u = 'https://wa.me/' + waDigits(phone) + (text ? '?text=' + encodeURIComponent(text) : '');
  if (NATIVE && NATIVE.openUrl) NATIVE.openUrl(u); else window.open(u, '_blank', 'noopener');
}
function waChat(id) { const o = orders.find((x) => x.id === id); openWa(o.cust.phone, ''); }
async function delOrder(id) { if (!confirm('Delete this enquiry for good?')) return; try { await api('order-delete', { id }); orders = orders.filter((o) => o.id !== id); cacheLocal(); cur.id = null; go('vOrders'); toast('Deleted'); } catch (e) { toast(e.message); } }
function verifyPay(id, pid) { step(id, (o) => { const p = o.pays.find((x) => x.id === pid); p.ok = { by: me.name, at: Date.now() }; const est = lastOf(o.ests); }, 'Payment verified', 'Payment verified'); }
function markDispatched(id) { step(id, (o) => { o.vendor.dispAt = Date.now(); }, 'Vendor dispatched', 'Marked dispatched'); }
function resumeOrder(id) { step(id, (o) => { o.status = (o.outcome && o.outcome.prev) || 'enquiry'; }, 'Resumed', 'Resumed'); }

// ---------------- sheets ----------------
const f = (id) => ($(id) ? $(id).value.trim() : '');
function shApprove() {
  const o = getO(), est = lastOf(o.ests);
  openSheet(`<h2>Customer approval</h2><p class="sub">Approves estimate ${esc(est.no || '')}${est.v > 1 ? ' v' + est.v : ''} (${rupee(est.total)}) and design ${o.items.map((it) => 'rev ' + (it.rev || 1)).join(', ')}. Approved designs can only change through a new revision and approval.</p>
    <div class="field"><label>How did the customer approve?</label><select id="apCh">${opt(['WhatsApp', 'In store', 'Phone call'], 'WhatsApp')}</select></div>
    <div class="field"><label>Evidence <i class="req">*</i></label><textarea id="apEv" placeholder="Their reply, 'signed estimate copy', call note…"></textarea></div>
    <button class="btn block" onclick="doApprove()">Record approval</button>`);
}
function doApprove() {
  if (!f('apEv')) return toast('Note the approval evidence');
  step(cur.id, (o) => { o.approval = { v: lastOf(o.ests).v, ch: f('apCh'), ev: f('apEv') }; o.status = 'approved'; }, 'Customer approved', 'Approval recorded — take the advance').then((r) => r && closeSheet());
}
function shPay(kind) {
  const o = getO(), est = lastOf(o.ests);
  const sugg = kind === 'advance' ? Math.max(0, num(est && est.minAdv) - verified(o, 'advance')) : kind === 'balance' ? balance(o) : '';
  openSheet(`<h2>${kind === 'refund' ? 'Refund' : kind === 'balance' ? 'Balance payment' : 'Advance'}</h2>
    ${est && kind === 'advance' ? `<p class="sub">Minimum booking advance ${rupee(est.minAdv)} (${S.minAdv}%). Paying the metal value ${rupee(est.lock)} locks today's gold rate.</p>` : ''}
    <div class="field"><label>Amount ₹</label><input id="pyAmt" inputmode="decimal" value="${sugg || ''}"></div>
    ${kind === 'advance' && est ? `<div class="choiceRow" style="margin:-4px 0 12px"><button class="chip" onclick="$('pyAmt').value=${Math.max(0, est.minAdv - verified(o, 'advance'))}">Minimum ${rupee(est.minAdv)}</button><button class="chip" onclick="$('pyAmt').value=${Math.max(0, est.lock - verified(o, 'advance'))}">Lock rate ${rupee(est.lock)}</button></div>` : ''}
    <div class="two"><div class="field"><label>Mode</label><select id="pyMode">${opt(['UPI', 'Cash', 'Card', 'Bank transfer', 'Old gold', 'Other'], 'UPI')}</select></div>
    <div class="field"><label>Receipt / UTR no.</label><input id="pyRef"></div></div>
    ${S.verifyPay === false ? `<p class="hint">Payment verification is switched off: the payment counts at once.</p><button class="btn block" onclick="doPay('${kind}',true)">Record payment</button>` : `<p class="hint">${can('verify') ? 'You can verify it at once.' : 'A manager verifies the payment before it counts toward the advance.'}</p>
    <div class="actions"><button class="btn" onclick="doPay('${kind}',false)">Record</button>${can('verify') ? `<button class="btn ok" onclick="doPay('${kind}',true)">Record & verify</button>` : ''}</div>`}`);
}
function doPay(kind, ok) {
  if (S.verifyPay === false) ok = true;
  const amt = num(f('pyAmt')); if (!(amt > 0)) return toast('Enter the amount');
  step(cur.id, (o) => { o.pays = (o.pays || []).concat([{ id: uid(), kind, amt, mode: f('pyMode'), ref: f('pyRef'), ok: ok ? { by: me.name } : null }]); },
    `Payment recorded · ${kind} ${rupee2(amt)} ${f('pyMode')}${ok ? ' · verified' : ''}`, 'Payment recorded').then((r) => r && closeSheet());
}
// ---------------- admin: correct a recorded payment ----------------
const PAY_KINDS = [['advance', 'Advance'], ['balance', 'Balance'], ['refund', 'Refund']];
const PAY_MODES = ['UPI', 'Cash', 'Card', 'Bank transfer', 'Old gold', 'Other'];
function shPayEdit(pid) {
  if (me.role !== 'admin') return toast('Only an admin can change a recorded payment');
  const o = getO(), p = (o.pays || []).find((x) => x.id === pid); if (!p) return;
  openSheet(`<h2>Correct payment</h2><p class="sub">Recorded ${dtt(p.at)} by ${esc(p.by || '')}${p.ok ? ' · verified by ' + esc(p.ok.by) : ''}. Admin only — the change and the reason go into the order history.</p>
    <div class="two"><div class="field"><label>Amount ₹</label><input id="peAmt" inputmode="decimal" value="${num(p.amt)}"></div>
    <div class="field"><label>Type</label><select id="peKind">${opt(PAY_KINDS, p.kind)}</select></div></div>
    <div class="two"><div class="field"><label>Mode</label><select id="peMode">${opt(PAY_MODES.concat(PAY_MODES.includes(p.mode) || !p.mode ? [] : [p.mode]), p.mode || 'UPI')}</select></div>
    <div class="field"><label>Receipt / UTR no.</label><input id="peRef" value="${esc(p.ref || '')}"></div></div>
    <label class="check"><input type="checkbox" id="peOk" ${p.ok ? 'checked' : ''}> Verified</label>
    <div class="field"><label>Reason for the correction <i class="req">*</i></label><textarea id="peWhy" placeholder="e.g. typed 50000 instead of 5000"></textarea></div>
    <div class="actions"><button class="btn danger" onclick="doPayEdit('${pid}',true)">Delete payment</button><button class="btn" onclick="doPayEdit('${pid}',false)">Save correction</button></div>`);
}
function doPayEdit(pid, del) {
  if (me.role !== 'admin') return;
  const why = f('peWhy'); if (!why) return toast('Give the reason for the correction');
  const o = getO(), p = (o.pays || []).find((x) => x.id === pid); if (!p) return;
  const amt = num(f('peAmt'));
  if (!del && !(amt > 0)) return toast('Enter the amount');
  if (del && !confirm(`Delete the ${p.kind} payment of ${rupee2(p.amt)}?`)) return;
  const nw = { kind: $('peKind').value, amt, mode: $('peMode').value, ref: f('peRef') }, ok = $('peOk').checked;
  const ch = [];
  if (!del) {
    if (num(p.amt) !== amt) ch.push(`amount ${rupee2(p.amt)} → ${rupee2(amt)}`);
    if (p.kind !== nw.kind) ch.push(`type ${p.kind} → ${nw.kind}`);
    if ((p.mode || '') !== nw.mode) ch.push(`mode ${p.mode || '—'} → ${nw.mode}`);
    if ((p.ref || '') !== nw.ref) ch.push(`ref ${p.ref || '—'} → ${nw.ref || '—'}`);
    if (!!p.ok !== ok) ch.push(ok ? 'marked verified' : 'marked not verified');
    if (!ch.length) return toast('No changes');
  }
  const note = del ? `Payment deleted (admin) · ${p.kind} ${rupee2(p.amt)} ${p.mode || ''}${p.ref ? ' · ' + p.ref : ''} · ${why}` : `Payment corrected (admin) · ${ch.join('; ')} · ${why}`;
  step(cur.id, (x) => {
    if (del) { x.pays = (x.pays || []).filter((q) => q.id !== pid); return; }
    const q = x.pays.find((y) => y.id === pid);
    Object.assign(q, nw); q.ok = ok ? (q.ok || { by: me.name, at: Date.now() }) : null;
    q.edits = (q.edits || []).concat([{ by: me.name, at: Date.now(), why: ch.join('; ') + ' · ' + why }]);
  }, note, del ? 'Payment deleted' : 'Payment corrected').then((r) => r && closeSheet());
}
function shConfirm() {
  const o = getO(), est = lastOf(o.ests), adv = verified(o, 'advance');
  const canLock = adv >= est.lock, wv = noAdvWaived(o) && adv < est.minAdv;
  openSheet(`<h2>Confirm order</h2>
    <div class="kv"><span>Estimate</span><span>${esc(est.no || '')} · ${rupee(est.total)}</span></div>
    <div class="kv"><span>Verified advance</span><span><b>${rupee(adv)}</b></span></div>
    <div class="kv"><span>Minimum (${S.minAdv}%)</span><span style="color:${adv >= est.minAdv ? 'var(--ok)' : 'var(--bad)'}">${rupee(est.minAdv)}</span></div>
    <div class="kv"><span>Promised delivery</span><span>${dt(addWorkDays(today(), S.leadDays))} (${S.leadDays} working days)</span></div>
    ${wv ? `<div class="okBox">⭐ Special customer — admin ${esc(o.noAdv.ok.by)} approved confirming without advance.</div>` : adv < est.minAdv ? `<div class="badBox">The verified advance is below ${S.minAdv}%. Record and verify the advance first${isSpecialCust(o.cust.phone) ? ', or ask an admin to approve confirming without advance' : ''}.</div>` : ''}
    <label class="check"><input type="checkbox" id="cfLock" ${canLock ? '' : 'disabled'}><span><b>Lock the gold rate</b><br>${canLock ? 'The customer has paid the metal value; the final price uses today\'s rate.' : `Needs ${rupee(est.lock)} verified (metal value). Without it the final price uses the rate on delivery.`}</span></label>
    <button class="btn block" ${adv < est.minAdv && !wv ? 'disabled' : ''} onclick="doConfirm()">Confirm & issue order number${wv ? ' (without advance)' : ''}</button>`);
}
function doConfirm() {
  const lock = $('cfLock') && $('cfLock').checked;
  step(cur.id, (o) => { o.status = 'confirmed'; o.lock = lock ? 'full' : 'none'; }, 'Order confirmed' + (lock ? ' · gold rate locked' : ''), 'Order confirmed').then((r) => { if (r) { closeSheet(); toast('Order ' + r.ono + ' confirmed · due ' + dshort(r.promise)); } });
}
function shVendor() {
  const o = getO(), v = o.vendor || {}, pref = v.name || (o.items.find((it) => it.vendor) || {}).vendor || '';
  const vd = vendors.find((x) => x.name === pref);
  const etd = v.etd || addWorkDays(today(), vd ? vd.lead : 15);
  openSheet(`<h2>Vendor & ETD</h2>
    <div class="field"><label>Vendor</label><select id="vdName" onchange="vdChanged()"><option value="">Choose…</option>${opt(vendors.filter((x) => x.active !== false).map((x) => x.name), pref)}</select>
      ${can('vendors') ? '<p class="hint"><a href="#" onclick="closeSheet();openSub(\'vendors\');return false">Add vendors in Settings</a></p>' : ''}</div>
    <div class="two"><div class="field"><label>Vendor ETD</label><input type="date" id="vdEtd" value="${etd}" oninput="vdWarn()"></div>
    <div class="field"><label>Internal due (optional)</label><input type="date" id="vdDue" value="${v.due || ''}"></div></div>
    ${can('viewcost') ? `<div class="field"><label>Vendor cost ₹ (restricted)</label><input id="vdCost" inputmode="decimal" value="${v.cost || ''}"></div>` : ''}
    <div id="vdWarn"></div>
    <button class="btn block" onclick="doVendor()">${o.status === 'confirmed' ? 'Assign vendor' : 'Save'}</button>`);
  vdWarn();
}
function vdChanged() { const vd = vendors.find((x) => x.name === f('vdName')); if (vd && getO().status === 'confirmed') $('vdEtd').value = addWorkDays(today(), vd.lead); vdWarn(); }
function vdWarn() {
  const o = getO(), e = f('vdEtd'); if (!e) return;
  const need = addWorkDays(e, S.qcBuffer);
  $('vdWarn').innerHTML = o.promise && need > o.promise ? `<div class="warnBox">ETD + ${S.qcBuffer} QC days = ${dt(need)}, after the promised ${dt(o.promise)}. Saving moves the promise (your approval is logged). Update the customer.</div>` : '';
}
function doVendor() {
  const name = f('vdName'), etd = f('vdEtd'); if (!name || !etd) return toast('Choose the vendor and ETD');
  step(cur.id, (o) => {
    o.vendor = Object.assign({}, o.vendor || {}, { name, etd, due: f('vdDue') || addWorkDays(etd, S.qcBuffer) });
    if ($('vdCost')) o.vendor.cost = num(f('vdCost')) || null;
    o.status = o.status === 'confirmed' ? 'vendor' : o.status;
  }, 'Vendor: ' + name + ' · ETD ' + dshort(etd), 'Saved').then((r) => r && closeSheet());
}
function shWorkOrder() {
  const o = getO(), v = o.vendor;
  window._woPh = (v.photos || []).slice();
  openSheet(`<h2>Work order · ${esc(v.name)}</h2><p class="sub">The card shows item, purity, colour, size, quantity, design no., weights and stones — no prices, advances or customer details.</p>
    <div class="field"><label>Extra photos for the vendor (sketch, CAD, reference)</label><div class="thumbs" id="woPh"></div></div>
    <div class="actions"><button class="btn" onclick="saveWoPhotos(true)">Send card on WhatsApp</button>${v.sentAt ? '' : '<button class="btn secondary" onclick="saveWoPhotos(false,true)">Mark as sent</button>'}</div>`);
  woPhotos();
}
function woPhotos() {
  $('woPh').innerHTML = _woPh.map((p, k) => `<div class="th"><img src="${esc(imgUrl(p))}" alt=""><button onclick="_woPh.splice(${k},1);woPhotos()">✕</button></div>`).join('') +
    '<button class="addPh" onclick="pickPhoto((r)=>{_woPh.push(r);woPhotos()},true)">📷<span>Camera</span></button><button class="addPh" onclick="pickPhoto((r)=>{_woPh.push(r);woPhotos()},false)">🖼<span>Gallery</span></button>';
}
async function saveWoPhotos(send, markOnly) {
  const o = getO();
  if (JSON.stringify(_woPh) !== JSON.stringify(o.vendor.photos || []) || markOnly) {
    const r = await step(o.id, (x) => { x.vendor.photos = _woPh.slice(); if (markOnly && !x.vendor.sentAt) x.vendor.sentAt = Date.now(); }, markOnly ? 'Work order marked as sent' : 'Vendor photos updated');
    if (!r) return;
  }
  closeSheet();
  if (send) sendWorkOrder(o.id);
}
function shAck() {
  openSheet(`<h2>Vendor acknowledged</h2><div class="field"><label>Vendor job / reference no.</label><input id="akRef"></div><button class="btn block" onclick="doAck()">Mark in production</button>`);
}
function doAck() { step(cur.id, (o) => { o.vendor.ackAt = Date.now(); o.vendor.ref = f('akRef'); if (!o.vendor.sentAt) o.vendor.sentAt = Date.now(); o.status = 'production'; }, 'Vendor acknowledged · in production', 'In production').then((r) => r && closeSheet()); }
function shFollow() {
  openSheet(`<h2>Vendor follow-up</h2>
    <div class="field"><label>How</label><div class="choiceRow">${['WhatsApp', 'Call', 'Visit'].map((x, i) => `<button class="chip ${i ? '' : 'active'}" onclick="document.querySelectorAll('#fuCh .chip,.fuc').forEach(b=>b.classList.remove('active'));this.classList.add('active');window._fuCh='${x}'" >${x}</button>`).join('')}</div></div>
    <div class="field"><label>Progress / note</label><textarea id="fuNote"></textarea></div>
    <div class="field"><label>Next follow-up</label><input type="date" id="fuNext" value="${addWorkDays(today(), 2)}"></div>
    <div class="actions">${vendorPhone(getO().vendor.name) ? `<button class="btn secondary" onclick="callNo('${esc(vendorPhone(getO().vendor.name))}')">Call vendor</button>` : ''}<button class="btn" onclick="doFollow()">Save</button></div>`);
  window._fuCh = 'WhatsApp';
}
function doFollow() {
  if (!f('fuNote')) return toast('Add a note');
  step(cur.id, (o) => { o.fu = (o.fu || []).concat([{ at: Date.now(), by: me.name, ch: window._fuCh, note: f('fuNote'), next: f('fuNext') }]); }, 'Vendor follow-up · ' + f('fuNote'), 'Follow-up saved').then((r) => r && closeSheet());
}
function shEtd() {
  const o = getO();
  openSheet(`<h2>Change ETD</h2><div class="field"><label>New vendor ETD</label><input type="date" id="vdEtd" value="${o.vendor.etd}" oninput="vdWarn()"></div>
    <div class="field"><label>Reason <i class="req">*</i></label><textarea id="etReason"></textarea></div><div id="vdWarn"></div><button class="btn block" onclick="doEtd()">Save</button>`);
}
function doEtd() {
  if (!f('etReason')) return toast('Give the reason');
  const e = f('vdEtd');
  step(cur.id, (o) => { o.vendor.etd = e; }, `ETD changed to ${dshort(e)} · ${f('etReason')}`, 'ETD changed — consider updating the customer').then((r) => r && closeSheet());
}
function shReceive() {
  const o = getO(), v = o.vendor || {};
  window._rcPh = [];
  openSheet(`<h2>Receive in store</h2>
    <div class="two"><div class="field"><label>Vendor</label><select id="rcVen">${opt(vendors.map((x) => x.name).concat(vendors.some((x) => x.name === v.name) ? [] : [v.name || '']).filter(Boolean), v.name)}</select></div>
    <div class="field"><label>Date</label><input type="date" id="rcDate" value="${today()}"></div></div>
    <div class="two"><div class="field"><label>Vendor invoice / challan no.</label><input id="rcInv" value="${esc(v.ref || '')}"></div>
    <div class="field"><label>Pieces received</label><input id="rcPcs" inputmode="numeric" value="${o.items.reduce((t, it) => t + Math.max(1, num(it.qty)), 0)}"></div></div>
    ${o.items.map((it, i) => `<div class="stone"><b>Item ${i + 1}: ${esc([it.cat, it.product].filter(Boolean).join(' · '))}</b> <span class="hint">ordered ${purShort(it.purity)} · G ${g3(it.gwt)} · N ${g3(it.wt)}</span>
      <div class="three" style="margin-top:8px"><div class="field"><label>Purity</label><select id="rcP${i}">${opt(PURITIES.map((p) => [p[0], purShort(p[0])]), it.purity)}</select></div>
      <div class="field"><label>Gross wt (g)</label><input id="rcG${i}" inputmode="decimal"></div>
      <div class="field"><label>Net wt (g) *</label><input id="rcW${i}" inputmode="decimal"></div></div>${czRecvHtml(it)}</div>`).join('')}
    <div class="field"><label>Photos of the piece as received</label><div class="thumbs" id="rcPh"></div></div>
    <div class="field"><label>Deviations from the order</label><textarea id="rcDev"></textarea></div>
    <button class="btn block" onclick="doReceive()">Receive & send to QC</button>`);
  rcPhotos();
}
function rcPhotos() {
  $('rcPh').innerHTML = _rcPh.map((p, k) => `<div class="th"><img src="${esc(imgUrl(p))}" alt=""><button onclick="_rcPh.splice(${k},1);rcPhotos()">✕</button></div>`).join('') +
    '<button class="addPh" onclick="pickPhoto((r)=>{_rcPh.push(r);rcPhotos()},true)">📷<span>Camera</span></button><button class="addPh" onclick="pickPhoto((r)=>{_rcPh.push(r);rcPhotos()},false)">🖼<span>Gallery</span></button>';
}
function doReceive() {
  const o = getO(), wts = {}, gwts = {}, purs = {}, dev = [];
  for (let i = 0; i < o.items.length; i++) {
    const it = o.items[i], w = num(f('rcW' + i));
    if (!(w > 0)) return toast('Enter the net weight of item ' + (i + 1));
    wts[it.id] = w; gwts[it.id] = num(f('rcG' + i)) || null; purs[it.id] = $('rcP' + i).value;
    if (purs[it.id] !== it.purity) dev.push(`Item ${i + 1} received in ${purShort(purs[it.id])}, ordered ${purShort(it.purity)}`);
  }
  const dia = czRecvRead(o); if (typeof dia === 'string') return toast(dia);
  const note = [f('rcDev')].concat(dev).filter(Boolean).join('; ');
  step(cur.id, (x) => { x.recv = (x.recv || []).concat([{ vendor: f('rcVen'), date: f('rcDate'), vinv: f('rcInv'), ref: f('rcInv'), wts, gwts, purs, dia, photos: _rcPh.slice(), pcs: num(f('rcPcs')), dev: note }]); x.status = 'received'; },
    'Received in store' + (f('rcInv') ? ' · vendor invoice ' + f('rcInv') : '') + ' · QC pending', 'Received — QC pending').then((r) => r && closeSheet());
}
function shQC() {
  openSheet(`<h2>QC inspection</h2>${QC_CHECKS.map((c, i) => `<label class="check"><input type="checkbox" id="qc${i}" onchange="qcState()"><span>${esc(c)}</span></label>`).join('')}
    <div class="field" style="margin-top:10px"><label>Notes / rejection reason</label><textarea id="qcNote"></textarea></div>
    <div class="actions"><button class="btn danger" onclick="doQC(false)">Reject</button><button class="btn ok" id="qcOk" disabled onclick="doQC(true)">Approve</button></div>
    <p class="hint">Signed as ${esc(me.name)}.</p>`);
}
function qcState() { $('qcOk').disabled = !QC_CHECKS.every((c, i) => $('qc' + i).checked); }
function doQC(ok) {
  if (!ok && !f('qcNote')) return toast('Write the rejection reason');
  const checks = {}; QC_CHECKS.forEach((c, i) => { checks[c] = $('qc' + i).checked; });
  step(cur.id, (o) => { o.qc = (o.qc || []).concat([{ ok, checks, note: f('qcNote') }]); o.status = ok ? 'qc_ok' : 'qc_fail'; }, ok ? 'QC approved' : 'QC rejected · ' + f('qcNote'), ok ? 'QC approved' : 'QC rejected').then((r) => r && closeSheet());
}
function shRework() {
  const q = lastOf(getO().qc);
  openSheet(`<h2>Send for rework</h2><div class="field"><label>Instructions for the vendor</label><textarea id="rwNote">${esc(q ? q.note : '')}</textarea></div>
    <div class="field"><label>New ETD</label><input type="date" id="rwEtd" value="${addWorkDays(today(), 5)}"></div><button class="btn block" onclick="doRework()">Send back to vendor</button>`);
}
function doRework() {
  const e = f('rwEtd');
  step(cur.id, (o) => { o.status = 'rework'; o.vendor.dispAt = null; if (e) o.vendor.etd = e; }, 'Sent for rework · ' + f('rwNote'), 'Sent for rework').then((r) => r && closeSheet());
}
// ---------------- final price: actual weights + editable stones, making before/after, HUID, other; advance; balance ----------------
const FIN_EDIT = ['stones', 'mkMode', 'mk', 'mkPg', 'mkD', 'mkPgD', 'huid', 'other', 'tag', 'tagPh'];
function finalCalc(o, extra, disc, ship, ov) {
  const lock = o.lock === 'full', rates = lock ? o.lockRates : S.rates;
  const rc = lastOf(o.recv) || {}, wts = rc.wts || {}, purs = rc.purs || {};
  const prev = lastOf(o.finals), pit = (id) => ((prev && prev.items) || []).find((x) => x.id === id);
  const items = o.items.map((it) => {
    const x = Object.assign({}, it, { wt: wts[it.id] || it.wt, gwt: (rc.gwts || {})[it.id] || it.gwt, purity: purs[it.id] || it.purity });
    const src = (ov && ov.items && ov.items[it.id]) || pit(it.id);   // edits made on this sheet, else the last saved final
    if (src) FIN_EDIT.forEach((k) => { if (src[k] !== undefined) x[k] = clone(src[k]); });
    if (!ov) czFromRecv(x, rc);   // actual diamond weight typed at receiving
    return x;
  });
  const dsc = disc == null ? num(o.disc) : num(disc);
  const sh = ship === undefined ? ((prev || {}).shipInfo || null) : ship;
  const pr = prev && prev.rSel ? prev : null;   // round off chosen on this sheet; default up to the next ₹50
  const rTo = ov && ov.roundTo != null ? num(ov.roundTo) : pr ? pr.roundTo : 50;
  const rMode = (ov && ov.roundMode) || (pr && pr.roundMode) || 'up';
  const b = priceOrder(items, rates, dsc, extra, null, rTo, sh ? sh.rate : 0, rMode);
  if (sh) { b.shipInfo = sh; b.shipBy = sh.by; }
  const est = lastOf(o.ests) || {}, v = b.total - num(est.total), pct = est.total ? Math.round(v * 10000 / est.total) / 100 : 0;
  const dv = b.disc + b.mkSave, dPct = (b.sub + b.mkSave) ? dv * 100 / (b.sub + b.mkSave) : 0;
  const paid = verified(o), unver = (o.pays || []).filter((p) => !p.ok && p.kind !== 'refund').reduce((t, p) => t + num(p.amt), 0);
  return Object.assign(b, { rates: clone(rates), items, discIn: dsc, discNeedsOk: dv > 0 && dPct > num(S.discLimit), basis: lock ? 'Gold rate locked at confirmation' : "Today's rate · " + dtt(S.rates.at),
    estTotal: num(est.total), var: v, varPct: pct, needCust: Math.abs(pct) > num(S.tol), save: saveOfB(b), paid, unverified: unver, balance: Math.max(0, b.total - paid) });
}
let FN = null; // working copy of the editable item fields while the Final price sheet is open
function shFinal() {
  const o = getO(), last = lastOf(o.finals), base = finalCalc(o, 0);
  FN = { items: {}, roundTo: base.roundTo, roundMode: base.roundMode };
  base.items.forEach((it) => { FN.items[it.id] = {}; FIN_EDIT.forEach((k) => { FN.items[it.id][k] = clone(it[k] === undefined ? (k === 'stones' ? [] : '') : it[k]); }); });
  if (!last) base.items.forEach((it) => { FN.items[it.id].other = ''; });   // estimate's other charges are cleared for the final price
  openSheet(`<h2>Final price</h2><p class="sub">${esc(base.basis)} · actual weights${(lastOf(o.recv) || {}).purs ? ' and purity' : ''} from the receipt.</p>
    <div id="fnItems"></div>
    <div class="two"><div class="field"><label>Additional approved charges ₹</label><input id="fnEx" inputmode="decimal" value="${last ? last.extra || '' : ''}" oninput="fnLive()"></div>
 <div class="field"><label>Extra discount ₹</label><input id="fnDisc" inputmode="decimal" value="${last ? last.discIn || '' : num(o.disc) || ''}" oninput="fnLive()"></div></div>
    <p class="hint">Delivery charges are not part of this price: the customer chooses store pickup or courier after seeing it, and courier charges are added at settlement.</p>
    <div class="two"><div class="field"><label>Round off</label><select id="fnRound" onchange="const v=this.value.split(':');FN.roundTo=num(v[0]);FN.roundMode=v[1];fnLive()">${opt([['50:up', 'Up to next ₹50'], ['100:up', 'Up to next ₹100'], ['10:up', 'Up to next ₹10'], ['50:nearest', 'Nearest ₹50'], ['1:up', 'No rounding']], FN.roundTo + ':' + FN.roundMode)}</select></div>
      <div class="field"><label>Making charge on the customer card</label><select id="fnMk"><option value="">Default (${esc((MK_SHOW.find((m) => m[0] === (S.mkShow || 'type')) || [])[1] || '')})</option>${opt(MK_SHOW, o.mkShow || '')}</select></div></div>
    <div id="fnBox"></div>
    <div class="actions"><button class="btn secondary" onclick="doFinal(false)">Save final price</button><button class="btn" onclick="doFinal(true)">${can('approvefinal') ? 'Save, approve &amp; send to customer' : 'Save &amp; send for approval'}</button></div>`);
  if (!$('fnRound').value) $('fnRound').value = '50:up';
  fnItems(); fnLive();
  if (!o.items.some((it) => FN.items[it.id].tag)) setTimeout(() => tagAsk(o.items[0].id), 250);
}
const fnStoneRow = (id, k, s) => s.cz ? czFnRow(id, k, s) : `<div class="fnStone"><label><span>Stone</span><select onchange="fnSet('${id}',${k},'type',this.value)">${opt(STONES, s.type || 'labgrown')}</select></label>
  <label><span>Qty</span><input inputmode="decimal" value="${esc(String((s.unit || 'ct') === 'ct' ? s.ct || '' : (s.unit === 'pc' ? s.pcs : s.wtg) || ''))}" oninput="fnSet('${id}',${k},'q',this.value)"></label>
  <label><span>Unit</span><select onchange="fnSet('${id}',${k},'unit',this.value)">${opt([['ct', 'ct'], ['pc', 'pcs'], ['g', 'g']], s.unit || 'ct')}</select></label>
  <label><span>Rate ₹</span><input inputmode="decimal" value="${s.rate === '' || s.rate == null ? '' : esc(String(s.rate))}" oninput="fnSet('${id}',${k},'rate',this.value)"></label>
  <label><span>Amount ₹</span><input inputmode="decimal" id="fnSA_${id}_${k}" value="${stoneCharge(s) || ''}" oninput="fnSet('${id}',${k},'amt',this.value)"></label>
  <button onclick="FN.items['${id}'].stones.splice(${k},1);fnItems();fnLive()" title="Remove stone">✕</button></div>`;
function fnItems() {
  const o = getO();
  $('fnItems').innerHTML = o.items.map((it, i) => {
    const e = FN.items[it.id], md = e.mkMode || 'pct';
    const mkIn = (key, ph) => `<input inputmode="decimal" placeholder="${ph}" value="${esc(String(e[key] == null ? '' : e[key]))}" oninput="FN.items['${it.id}'].${key}=this.value;fnLive()">`;
    const before = md === 'pct' ? mkIn('mk', '%') : md === 'pg' ? mkIn('mkPg', '₹/g') : md === 'flat' ? mkIn('mk', '₹/pc') : `<div class="wtRow" style="margin:0">${mkIn('mkPg', '₹/g')}${mkIn('mk', '%')}</div>`;
    const after = md === 'pct' ? mkIn('mkD', 'same') : md === 'pg' ? mkIn('mkPgD', 'same') : md === 'flat' ? mkIn('mkD', 'same') : `<div class="wtRow" style="margin:0">${mkIn('mkPgD', '₹/g')}${mkIn('mkD', '%')}</div>`;
    return `<div class="stone"><b>Item ${i + 1}: ${esc([it.cat, it.product].filter(Boolean).join(' · '))}</b> <span class="hint" id="fnLine_${it.id}"></span>
      <div class="field" style="margin-top:8px"><label>Making · ${esc((MK_MODES.find((m) => m[0] === md) || [0, md])[1])}</label>
        <div class="two"><div><span class="hint">Before (quoted)</span>${before}</div><div><span class="hint">After discount</span>${after}</div></div></div>
      <div class="choiceRow" style="margin:8px 0"><button class="chip" onclick="scanTagFor('${it.id}')">📷 Scan product tag</button><button class="chip" onclick="scanTagFor('${it.id}',true)">🖼 Tag photo</button></div>
      ${tagSummary(it.id)}
      <div class="field"><label>Stones</label>${(e.stones || []).map((s, k) => fnStoneRow(it.id, k, s)).join('') || '<p class="hint">No stones.</p>'}
        <button class="btn small soft" onclick="FN.items['${it.id}'].stones.push({type:'labgrown',unit:'ct',ct:'',rate:''});fnItems();fnLive()">+ Add stone</button></div>
      <div class="two"><div class="field"><label>HUID pieces (₹${num(S.huidRate != null ? S.huidRate : 80)} each)</label><input inputmode="numeric" value="${esc(String(e.huid || ''))}" placeholder="0 if no HUID" oninput="FN.items['${it.id}'].huid=this.value;fnLive()"></div>
        <div class="field"><label>Other charges ₹</label><input inputmode="decimal" value="${esc(String(e.other || ''))}" oninput="FN.items['${it.id}'].other=this.value;fnLive()"></div></div></div>`;
  }).join('');
}
function fnSet(id, k, key, v) {
  const s = FN.items[id].stones[k];
  if (s.cz && key === 'q') { czSetAct(s, v); key = 'act'; }
  if (key === 'type' || key === 'unit') { if (key === 'unit') { const q = (s.unit || 'ct') === 'ct' ? s.ct : s.unit === 'pc' ? s.pcs : s.wtg; s.unit = v; s.ct = v === 'ct' ? q : ''; s.pcs = v === 'pc' ? q : ''; s.wtg = v === 'g' ? q : ''; } else s.type = v; }
  else if (key === 'q') { const u = s.unit || 'ct'; if (u === 'ct') s.ct = v; else if (u === 'pc') s.pcs = v; else s.wtg = v; }
  else if (key === 'rate') s.rate = v;
  else if (key === 'amt') { s.rate = ''; s.charge = num(v); }   // a typed amount replaces quantity × rate
  if (key !== 'amt') { const a = $(`fnSA_${id}_${k}`); if (a) a.value = stoneCharge(s) || ''; }
  fnLive();
}
const fnShipVal = () => null;   // delivery is chosen by the customer after the final price (shDelivery)
const fnCalcNow = (o) => finalCalc(o, num(f('fnEx')), f('fnDisc'), fnShipVal(), FN);
function fnLive() {
  const b = fnCalcNow(getO());
  b.lines.forEach((l, i) => { const e = $('fnLine_' + b.items[i].id); if (e) e.textContent = `${purShort(b.items[i].purity)} · N ${g3(l.wt)} · ${rupee(l.sub)}`; });
  $('fnBox').innerHTML = breakdownHtml(b, b.items, { label: 'Final price' })
    + `<div class="kv"><span>Advance paid${b.unverified ? ' (verified)' : ''}</span><span>−${rupee(b.paid)}</span></div>`
    + (b.unverified ? `<div class="kv"><span class="hint">Unverified payments not deducted</span><span class="hint">${rupee(b.unverified)}</span></div>` : '')
    + `<div class="kv tot"><span>Balance payable</span><span>${rupee(b.balance)}</span></div>
    <div class="kv"><span>Estimate</span><span>${rupee(b.estTotal)}</span></div>
    <div class="kv"><span>Difference</span><span class="${b.needCust ? 'overdue' : ''}">${b.var >= 0 ? '+' : ''}${rupee(b.var)} (${b.varPct}%)</span></div>
    ${czMissing(b.items) ? `<div class="warnBox">Actual diamond weight not entered: this price uses the ESTIMATED weight. Enter the actual weight before approval.</div>` : ''}
    ${b.discNeedsOk ? `<div class="warnBox">Discount is above the ${S.discLimit}% sales limit — the manager approves it with the final price.</div>` : ''}`;
}
function doFinal(send) {
  const approve = send && can('approvefinal'), id = cur.id, bad = czBadAct();
  if (bad) return toast(bad);
  if (send && czMissing(fnCalcNow(getO()).items)) return toast('Enter the actual diamond weight first');
  step(id, (o) => {
    const b = fnCalcNow(o); o.ship = null; o.delivery = null; b.v = (o.finals || []).length + 1; b.at = Date.now(); b.by = me.name; b.rSel = 1;
    o.finals = (o.finals || []).concat([b]); o.status = 'final'; o.mkShow = $('fnMk').value;
  }, 'Final price calculated', 'Final price saved').then((r) => {
    if (!r) return;
    closeSheet();
    if (approve) step(id, (o) => { o.status = 'final_ok'; }, 'Final price approved', 'Final price approved').then((r2) => r2 && setTimeout(() => sendReady(id), 300));
    else if (send) toast('Saved — a manager approves it, then the card goes to the customer');
  });
}
// ---------------- delivery: after the customer has the final price, record pickup or courier; courier charges go into the final settlement ----------------
function shDelivery() {
  const o = getO(), fin = lastOf(o.finals), d = o.delivery || {}, r0 = (S.shipRates || [])[0] || { name: 'Courier', rate: 0 };
  openSheet(`<h2>Pickup or courier?</h2><p class="sub">Final price ${rupee(fin.total)} incl. GST. Record what the customer chose — courier charges are added to the final settlement.</p>
    <div class="choiceRow" style="margin-bottom:12px"><button class="chip ${d.mode !== 'courier' ? 'on' : ''}" id="dvP" onclick="dvMode('pickup')">🏬 Pickup in store</button><button class="chip ${d.mode === 'courier' ? 'on' : ''}" id="dvC" onclick="dvMode('courier')">🚚 Courier delivery</button></div>
    <div id="dvBox" ${d.mode === 'courier' ? '' : 'hidden'}>
      <div class="two"><div class="field"><label>Courier</label><select id="dvBy" onchange="const r=(S.shipRates||[]).find(x=>x.name===this.value);if(r)$('dvRate').value=r.rate;dvLive()">${opt((S.shipRates || []).map((r) => [r.name, r.name + ' · ₹' + r.rate]).concat(d.by && !(S.shipRates || []).some((r) => r.name === d.by) ? [[d.by, d.by]] : []), d.by || r0.name)}</select></div>
        <div class="field"><label>Delivery charges ₹</label><input id="dvRate" inputmode="decimal" value="${d.rate != null ? d.rate : r0.rate || 0}" oninput="dvLive()"></div></div>
      <div class="field"><label>Delivery address <i class="req">*</i></label><textarea id="dvAddr" placeholder="Full address with PIN code">${esc(d.addr || (o.cust || {}).addr || '')}</textarea></div></div>
    <div class="field"><label>Customer's confirmation</label><input id="dvEv" value="${esc(d.ev || '')}" placeholder="e.g. WhatsApp reply 'courier please'"></div>
    <div id="dvSum"></div>
    <button class="btn block" onclick="doDelivery()">Save &amp; send confirmation to customer</button>`);
  window._dvMode = d.mode === 'courier' ? 'courier' : 'pickup'; dvLive();
}
function dvMode(m) { window._dvMode = m; $('dvP').classList.toggle('on', m === 'pickup'); $('dvC').classList.toggle('on', m === 'courier'); $('dvBox').hidden = m !== 'courier'; dvLive(); }
function dvFinal(o) {   // the final price with (courier) or without (pickup) delivery charges, same items / discount / rounding
  const fin = lastOf(o.finals), ship = _dvMode === 'courier' ? { by: $('dvBy').value, rate: num($('dvRate').value), addr: f('dvAddr') } : null;
  const ov = { items: {}, roundTo: fin.roundTo, roundMode: fin.roundMode };
  (fin.items || []).forEach((it) => { ov.items[it.id] = {}; FIN_EDIT.forEach((k) => { if (it[k] !== undefined) ov.items[it.id][k] = clone(it[k]); }); });
  return finalCalc(o, fin.extra, fin.discIn, ship, ov);
}
function dvLive() {
  const o = getO(), b = dvFinal(o);
  $('dvSum').innerHTML = (b.ship ? `<div class="kv"><span>Delivery · ${esc(b.shipBy || '')}</span><span>${rupee2(b.ship)} + GST</span></div>` : '')
    + `<div class="kv tot"><span>Final settlement</span><span>${rupee(b.total)}</span></div><div class="kv"><span>Paid (verified)</span><span>−${rupee(b.paid)}</span></div><div class="kv tot"><span>Balance payable</span><span>${rupee(b.balance)}</span></div>`;
}
function doDelivery() {
  const o = getO(), courier = _dvMode === 'courier';
  if (courier && !f('dvAddr')) return toast('Enter the delivery address');
  const b = dvFinal(o), fin = lastOf(o.finals), id = o.id;
  const dv = { mode: courier ? 'courier' : 'pickup', by: courier ? $('dvBy').value : '', rate: courier ? num($('dvRate').value) : 0, addr: courier ? f('dvAddr') : '', ev: f('dvEv'), at: Date.now(), who: me.name };
  const changed = b.total !== fin.total;
  step(id, (x) => {
    x.delivery = dv; x.ship = courier ? { by: dv.by, rate: dv.rate, addr: dv.addr } : null;
    if (changed) { b.v = (x.finals || []).length + 1; b.at = Date.now(); b.by = me.name; b.rSel = 1; b.ok = fin.ok; b.valid = fin.valid; b.deliv = dv.mode; x.finals = (x.finals || []).concat([b]); }
  }, courier ? `Customer chose courier · ${dv.by} ₹${dv.rate} · final settlement ${rupee(b.total)}` : 'Customer chose store pickup' + (changed ? ' · delivery charges removed' : ''), 'Delivery choice saved').then((r) => {
    if (!r) return;
    closeSheet();
    const x = orders.find((q) => q.id === id) || o, bal = Math.max(0, b.total - verified(x)); x.ono = x.ono || o.ono || "";
    const t = courier
      ? `Dear ${x.cust.name}, thank you for confirming courier delivery of your Yamie order ${x.ono} by ${dv.by}.\nFinal amount incl. delivery and GST: ${rupee(b.total)}\nPaid: ${rupee(verified(x))}\nBalance payable: ${rupee(bal)}\nWe will dispatch it to: ${dv.addr} once the balance is received, and share the tracking number. — ${S.shop}`
      : `Dear ${x.cust.name}, thank you — your Yamie order ${x.ono} will be kept ready for pickup at our store.\nFinal amount incl. GST: ${rupee(b.total)}\nPaid: ${rupee(verified(x))}\nBalance payable at pickup: ${rupee(bal)}\n${S.shopAddr || ''} — ${S.shop}`;
    openWa(x.cust.phone, t);
  });
}
// Advance / payments and balance under a final price (overview + approval)
function payRows(o, total) {
  const paid = verified(o), unv = (o.pays || []).filter((p) => !p.ok && p.kind !== 'refund').reduce((t, p) => t + num(p.amt), 0);
  return `<div class="kv"><span>Advance paid${unv ? ' (verified)' : ''}</span><span>−${rupee(paid)}</span></div>`
    + (unv ? `<div class="kv"><span class="hint">Unverified payments — verify to deduct</span><span class="hint">${rupee(unv)}</span></div>` : '')
    + `<div class="kv tot"><span>Balance payable</span><span>${rupee(Math.max(0, num(total) - paid))}</span></div>`;
}
function shApproveFinal() {
  const o = getO(), fin = lastOf(o.finals);
  openSheet(`<h2>Approve final price</h2>${breakdownHtml(fin, fin.items, { label: 'Final price' })}
    <div class="kv"><span>Estimate · difference</span><span>${rupee(fin.estTotal)} · ${fin.var >= 0 ? '+' : ''}${fin.varPct}%</span></div>
    ${payRows(o, fin.total)}
    ${fin.discNeedsOk ? `<div class="warnBox">Includes a discount of ${rupee(fin.disc)} above the ${S.discLimit}% sales limit — approving also approves the discount.</div>` : ''}
    ${fin.shipInfo ? `<div class="kv"><span>Ship to</span><span style="text-align:right">${esc(fin.shipInfo.addr)}</span></div>` : ''}
    ${czMissing(fin.items) ? '<div class="badBox">The actual diamond weight is not entered. Open Final price and enter it, then approve.</div>' : ''}
    <button class="btn block" ${czMissing(fin.items) ? 'disabled' : ''} onclick="doApproveFinal()">Approve final price</button>`);
}
function doApproveFinal() {
  step(cur.id, (o) => { o.status = 'final_ok'; }, 'Final price approved' + (lastOf(getO().finals).discNeedsOk ? ' (with discount)' : ''), 'Final price approved').then((r) => r && closeSheet());
}
function shInvoice() {
  const o = getO();
  openSheet(`<h2>ERP invoice</h2><div class="field"><label>Invoice number</label><input id="ivNo" value="${esc((o.inv || {}).no || '')}"></div>
    <div class="field"><label>Invoiced amount ₹</label><input id="ivAmt" inputmode="decimal" value="${(o.inv || {}).amt || lastOf(o.finals).total}"></div><p class="hint">Entered by hand — no ERP connection yet.</p>
    <button class="btn block" onclick="doInvoice()">Save</button>`);
}
function doInvoice() {
  if (!f('ivNo') || !(num(f('ivAmt')) > 0)) return toast('Enter the invoice number and amount');
  step(cur.id, (o) => { o.inv = { no: f('ivNo'), amt: num(f('ivAmt')), at: Date.now(), by: me.name }; }, 'ERP invoice ' + f('ivNo') + ' · ' + rupee2(num(f('ivAmt'))), 'Invoice linked').then((r) => r && closeSheet());
}
function shClose() {
  const o = getO(), gaps = [];
  if (!o.inv) gaps.push('ERP invoice not linked');
  if (o.inv && balance(o) > 1) gaps.push('Balance ' + rupee(balance(o)) + ' not received / verified');
  if ((o.pays || []).some((p) => !p.ok)) gaps.push('Unverified payments');
  openSheet(`<h2>Hand over & close</h2>
    ${o.delivery && o.delivery.mode === 'courier' ? `<div class="okBox">Courier · ${esc(o.delivery.by)} · ${esc(o.delivery.addr)}</div>` : ''}
    <div class="field"><label>Delivered to</label><input id="hoTo" value="${esc(o.cust.name)}"></div>
    <div class="field"><label>${o.delivery && o.delivery.mode === 'courier' ? 'Courier tracking no.' : 'Acknowledgement'}</label><input id="hoEv" placeholder="${o.delivery && o.delivery.mode === 'courier' ? 'AWB / tracking number' : 'Signed receipt, OTP, photo…'}"></div>
    ${gaps.length ? `<div class="badBox">${gaps.map(esc).join('<br>')}</div>${me.role === 'admin' || can('cancel') ? '<div class="field"><label>Manager exception — reason to close anyway</label><textarea id="hoEx"></textarea></div>' : ''}` : '<div class="okBox">Invoice, payment and handover all in order.</div>'}
    <button class="btn block" onclick="doClose()">Close order</button>`);
}
function doClose() {
  if (!f('hoTo')) return toast('Who collected it?');
  step(cur.id, (o) => { o.handover = { to: f('hoTo'), ev: f('hoEv'), exception: f('hoEx') }; o.status = 'closed'; }, 'Handed over to ' + f('hoTo') + ' · closed', 'Order closed').then((r) => r && closeSheet());
}
function shUpdate() {
  const o = getO();
  const t = `Dear ${o.cust.name}, an update on your Yamie order ${o.ono}: ${stLabel(o.status).toLowerCase()}. Expected delivery ${dt(o.promise)}. Thank you — ${S.shop}`;
  openSheet(`<h2>Update customer</h2><div class="field"><label>Message</label><textarea id="upTx" style="min-height:120px">${esc(t)}</textarea></div><button class="btn block" onclick="doUpdate()">Open WhatsApp</button>`);
}
function doUpdate() { const o = getO(), t = f('upTx'); openWa(o.cust.phone, t); step(o.id, () => {}, 'Shared · customer update'); closeSheet(); }
function shOutcome() {
  const o = getO(), opts = o.ono ? [['hold', 'Put on hold'], ['lost', 'Cancel order']] : [['hold', 'Put on hold'], ['lost', 'Lost / declined']];
  openSheet(`<h2>${o.ono ? 'Hold / cancel order' : 'Hold / mark lost'}</h2><div class="field"><label>Outcome</label><select id="ocT">${opt(opts, 'hold')}</select></div>
    <div class="field"><label>Reason <i class="req">*</i></label><textarea id="ocR"></textarea></div>
    ${o.ono && verified(o) > 0 ? `<div class="warnBox">${rupee(verified(o))} has been paid. Refund or adjust it and record that under Payments.</div>` : ''}
    <button class="btn block danger" onclick="doOutcome()">Save</button>`);
}
function doOutcome() {
  if (!f('ocR')) return toast('Give the reason');
  const t = f('ocT');
  step(cur.id, (o) => { o.outcome = { reason: f('ocR') }; o.status = t; }, (t === 'hold' ? 'On hold · ' : 'Lost / cancelled · ') + f('ocR'), 'Saved').then((r) => r && closeSheet());
}

function shMkShow() {
  const o = getO();
  openSheet(`<h2>Making charge on customer cards</h2><p class="sub">For this ${o.ono ? 'order' : 'estimate'} only. Default: ${esc((MK_SHOW.find((m) => m[0] === (S.mkShow || 'type')) || [])[1] || '')}.</p>
    ${MK_SHOW.map(([k, l]) => `<button class="btn ${mkShowOf(o) === k ? '' : 'secondary'} block" style="margin-bottom:8px" onclick="step(cur.id,(x)=>{x.mkShow='${k}'},'Making on card: ${esc(l)}','Saved').then((r)=>r&&closeSheet())">${esc(l)}</button>`).join('')}`);
}

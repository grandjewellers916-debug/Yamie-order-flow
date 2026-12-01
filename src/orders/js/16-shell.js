// ======================================================================
// Inside the Orders & Repairs shell: data for the shell's dashboard and pages, and the shell's links into Orders.
// ======================================================================
/** Group of a to-do line, for "Today's tasks" on the dashboard: [key, label]. */
function taskGroup(text) {
  const G = [[/^Follow up estimate/, 'fu-est', 'Follow up estimates'], [/^Estimate expired/, 'est-exp', 'Re-issue expired estimates'], [/^Estimate valid till/, 'est-soon', 'Estimates about to expire'],
    [/^Verify payment/, 'verify', 'Verify payments'], [/^Take advance/, 'advance', 'Take advances'], [/confirm the order|Approve: confirm/, 'confirm', 'Confirm orders'],
    [/^Assign vendor/, 'vendor', 'Assign vendors'], [/^Send work order/, 'wo', 'Send work orders'], [/ETD|Vendor follow-up/, 'fu-vendor', 'Follow up with vendors'],
    [/^QC/, 'qc', 'QC checks'], [/final price/i, 'final', 'Final prices'], [/order-ready card/, 'ready', 'Send order-ready cards'],
    [/^Not collected/, 'collect', 'Call customers to collect'], [/^Promised delivery passed/, 'late', 'Late orders (promise passed)'], [/^Final price expired/, 'final', 'Final prices']];
  for (const [re, k, l] of G) if (re.test(text)) return [k, l];
  return ['review', 'Reviews & other'];
}
function shellSummary() {
  if (!EMB || !me) return;
  const tasks = allTasks();
  const recs = orders.map((o) => ({
    id: o.id, ref: refOf(o), cust: (o.cust || {}).name || '', phone: (o.cust || {}).phone || '', items: itemsText(o), st: (ST[o.status] || [o.status])[0], status: o.status, stage: stage(o),
    val: orderValue(o), bal: balance(o), promise: o.promise || '', etd: (o.vendor && o.vendor.etd) || '', vendor: (o.vendor && o.vendor.name) || '', created: o.createdAt || 0, conf: o.confirmedAt || 0, readyAt: o.readyAt || 0, upd: o.updatedAt || 0,
    late: isOverdue(o), fromPc: !!(o.fromPc && !o.fromPc.seen), noAdvWait: typeof noAdvState === 'function' && o.status === 'approved' && noAdvState(o) === 'wait',
    keys: (o.items || []).map((it) => [it.designNo, it.model, it.sku, it.key].filter(Boolean).join(' ')).join(' '),
  }));
  const pays = [];
  if (can('reports') || can('verify')) orders.forEach((o) => (o.pays || []).forEach((p) => pays.push({ id: o.id, ref: refOf(o), cust: (o.cust || {}).name || '', amt: (p.kind === 'refund' ? -1 : 1) * num(p.amt), kind: p.kind, mode: p.mode || '', at: p.at || 0, ok: !!p.ok, okAt: (p.ok && p.ok.at) || 0, by: p.by || '' })));
  EMB.summary('o', {
    name: me.name, role: me.role, shop: S.shop, addr: S.shopAddr || '', rates: S.rates || {}, pcUrl: S.priceCheckUrl || '',
    canNew: can('enquiry'), canMoney: can('reports'), canVerify: can('verify'), grand: typeof openGrand === 'function' && can('grand'),
    recs, pays: pays.sort((a, b) => b.at - a.at).slice(0, 300),
    tasks: tasks.map((x) => { const g = taskGroup(x.text); return { id: x.o.id, text: x.text, c: x.c, g: g[0], gl: g[1], sub: `${refOf(x.o)} · ${(x.o.cust || {}).name || ''} · ${itemsText(x.o)}`, at: x.at }; }),
    taskN: tasks.length,
  });
}
/** Shell → Orders: { filter } list, { id } order, { new: 1 } enquiry, { grand: 1 }, { view: 'reports'|'more' }, { sub: 'vendors'|'pin'|… } a More page. */
window.YOR_go = function (a) {
  if (!me || !a) return;
  if ($('sheetBg').classList.contains('on')) closeSheet();
  if (a.id) return openOrder(a.id);
  if (a.new) return newEnquiry();
  if (a.grand && typeof openGrand === 'function') return openGrand();
  if (a.sub) return openSub(a.sub);
  if (a.view === 'reports') return go('vReports');
  if (a.view === 'more') return go('vMore');
  if (a.filter) { cur.filter = a.filter; return go('vOrders'); }
  go('vHome');
};

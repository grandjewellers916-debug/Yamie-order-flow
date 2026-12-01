// ======================================================================
// Inside the Orders & Repairs shell: figures for the shell's Home dashboard, and the shell's links into Orders.
// ======================================================================
function shellSummary() {
  if (!EMB || !me) return;
  const t = today(), c = (f) => orders.filter((o) => passFilter(o, f)).length;
  const sameDay = (ms) => ms && ymd(ms) === t;
  const tasks = allTasks();
  const paidToday = orders.reduce((s, o) => s + (o.pays || []).filter((p) => p.ok && sameDay(p.ok.at)).reduce((a, p) => a + (p.kind === 'refund' ? -num(p.amt) : num(p.amt)), 0), 0);
  const open = orders.filter((o) => ['ord', 'ready'].includes(stage(o)) && o.status !== 'hold');
  EMB.summary('o', {
    name: me.name, role: me.role, shop: S.shop, rates: S.rates || {}, pcUrl: S.priceCheckUrl || '',
    canNew: can('enquiry'), canMoney: can('reports'), grand: typeof openGrand === 'function' && can('grand'),
    counts: { enq: c('enq'), estimate: c('estimate'), approved: c('approved'), vendorq: c('vendorq'), qcq: c('qcq'), ready: c('ready'), overdue: c('overdue'), ord: c('ord'), pc: orders.filter((o) => o.fromPc && !o.fromPc.seen && stage(o) === 'enq').length },
    today: { enq: orders.filter((o) => sameDay(o.createdAt)).length, confirmed: orders.filter((o) => sameDay(o.confirmedAt)).length, paid: paidToday },
    money: can('reports') ? { open: open.reduce((s, o) => s + orderValue(o), 0), due: open.reduce((s, o) => s + balance(o), 0) } : null,
    tasks: tasks.slice(0, 12).map((x) => ({ id: x.o.id, text: x.text, c: x.c, sub: `${refOf(x.o)} · ${(x.o.cust || {}).name || ''} · ${itemsText(x.o)}`, at: x.at })),
    taskN: tasks.length,
  });
}
/** Shell Home → Orders: { filter } opens the list, { id } an order, { new: 1 } a new enquiry, { grand: 1 } Grand orders. */
window.YOR_go = function (a) {
  if (!me || !a) return;
  if (a.id) return openOrder(a.id);
  if (a.new) return newEnquiry();
  if (a.grand && typeof openGrand === 'function') return openGrand();
  if (a.filter) { cur.filter = a.filter; return go('vOrders'); }
  go('vHome');
};

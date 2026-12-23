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
    canNew: can('enquiry'), canMoney: can('reports'), canVerify: can('verify'), grand: typeof openGrand === 'function' && can('grand'), ns: typeof openNs === 'function' && (can('newStock') || can('newStockAll') || can('nsAcct')),
    recs, pays: pays.sort((a, b) => b.at - a.at).slice(0, 300),
    tasks: tasks.map((x) => { const g = taskGroup(x.text); return { id: x.o.id, text: x.text, c: x.c, g: g[0], gl: g[1], sub: `${refOf(x.o)} · ${(x.o.cust || {}).name || ''} · ${itemsText(x.o)}`, at: x.at }; }),
    taskN: tasks.length,
    users: me.role === 'admin' ? users.map((u) => ({ id: u.id, name: u.name, role: u.role, phone: u.phone || '', active: u.active !== false, mustChange: !!u.mustChange })) : [],
    autoLock: S.autoLock, meId: me.id,
  });
}
/** Shell → Orders: { filter } list, { id } order, { new: 1 } enquiry, { grand: 1 }, { view: 'reports'|'more' }, { sub: 'vendors'|'pin'|… } a More page. */
window.YOR_go = function (a) {
  if (!me || !a) return;
  if ($('sheetBg').classList.contains('on')) closeSheet();
  if (a.id) return openOrder(a.id);
  if (a.new) return newEnquiry();
  if (a.grand && typeof openGrand === 'function') return openGrand();
  if (a.ns && typeof openNs === 'function') return openNs(a.ns === 'acct' ? 'acct' : '');
  if (a.cz) return czTools();
  if (a.sub) return openSub(a.sub);
  if (a.view === 'reports') return go('vReports');
  if (a.view === 'more') return go('vMore');
  if (a.filter) { cur.filter = a.filter; return go('vOrders'); }
  go('vHome');
};

// ---------------- full-width order table (computer, inside the shell) ----------------
cur.sort = cur.sort || ['upd', -1];
const TCOLS = [['cust', 'Customer'], ['ref', 'Ref'], ['items', 'Items'], ['status', 'Status'], ['val', 'Value', 'n'], ['bal', 'Balance', 'n'], ['due', 'Promise / ETD'], ['upd', 'Updated']];
function tSortVal(o, k) {
  switch (k) {
    case 'cust': return ((o.cust || {}).name || '').toLowerCase();
    case 'ref': return refOf(o);
    case 'items': return itemsText(o).toLowerCase();
    case 'status': return (ST[o.status] || [o.status])[0];
    case 'val': return orderValue(o);
    case 'bal': return balance(o);
    case 'due': return o.promise || (o.vendor && o.vendor.etd) || '9999';
    default: return o.updatedAt || o.createdAt || 0;
  }
}
function tSort(k) { cur.sort = cur.sort[0] === k ? [k, -cur.sort[1]] : [k, ['val', 'bal', 'upd'].includes(k) ? -1 : 1]; renderListBody(); }
function tableHtml(list) {
  const [k, d] = cur.sort;
  list = list.slice().sort((a, b) => { const x = tSortVal(a, k), y = tSortVal(b, k); return (x < y ? -1 : x > y ? 1 : 0) * d; });
  const dueTxt = (o) => { const etd = o.vendor && o.vendor.etd; if (stage(o) !== 'ord') return ''; return `${o.promise ? 'Promise ' + dshort(o.promise) : ''}${etd ? `<small>ETD ${dshort(etd)}${o.vendor.name ? ' · ' + esc(o.vendor.name) : ''}</small>` : ''}`; };
  return `<div class="otab"><table><thead><tr><th></th>${TCOLS.map(([c, l, n]) => `<th class="${n || ''}" onclick="tSort('${c}')">${l}${k === c ? (d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>
    ${list.map((o) => { const ph = firstPhoto(o), c = o.cust || {}, bal = balance(o); return `<tr onclick="openOrder('${o.id}')">
      <td class="ph">${ph ? `<img src="${esc(imgUrl(ph))}" loading="lazy" alt="">` : `<span>${esc((c.name || '?')[0].toUpperCase())}</span>`}</td>
      <td><b>${esc(c.name || '—')}</b><small>${esc(c.phone || '')}</small></td>
      <td class="nw">${esc(refOf(o))}${o.fromPc && !o.fromPc.seen ? '<small class="pcn">From Price Check</small>' : ''}</td>
      <td class="wrap">${esc(itemsText(o))}</td>
      <td>${pill(o)}</td>
      <td class="n">${orderValue(o) ? rupee(orderValue(o)) : '—'}</td>
      <td class="n ${bal && stage(o) === 'ready' ? 'due' : ''}">${bal ? rupee(bal) : '—'}</td>
      <td class="nw ${isOverdue(o) ? 'overdue' : ''}">${dueTxt(o) || '—'}</td>
      <td class="nw">${ago(o.updatedAt || o.createdAt)}<small>${esc(o.updatedBy || '')}</small></td></tr>`; }).join('')}
    </tbody></table><div class="tfoot">${list.length} ${list.length === 1 ? 'record' : 'records'} · open value ${rupee(list.filter((o) => ['ord', 'ready'].includes(stage(o))).reduce((s, o) => s + orderValue(o), 0))}</div></div>`;
}

// ---------------- shell Settings → Users & sign-in (admin): staff logins are shared by Orders and Repairs ----------------
window.YOR_staff = {
  /** add / edit a staff login: { id?, name, phone, role, pin?, active? } → resolves to the new list, throws with the server's message */
  async save(u) {
    const d = await api('user', { user: u });
    applyCfg(d); cacheLocal(); try { refresh(); } catch (e) { /* not drawn yet */ }
    shellSummary();
    return d.users;
  },
  /** auto-lock minutes for both sections (Orders setting; 0 = off) */
  async autoLock(n) {
    const st = clone(S); st.autoLock = Math.max(0, Math.round(+n || 0));
    const d = await api('settings', { settings: st });
    applyCfg(d); cacheLocal(); shellSummary();
    EMB.ready('o', { autoLock: S.autoLock });
    return S.autoLock;
  },
};

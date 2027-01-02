// Shared stock logic — used by the browser app and the server function.
export const SECTIONS = [
  { key: 'counter', label: 'Counter display', short: 'Counter' },
  { key: 'tray', label: 'Buffer trays', short: 'Trays' },
  { key: 'box', label: 'Boxes', short: 'Boxes' },
];
export const DEFAULT_SETTINGS = {
  shopName: 'Yamie Fine Jewellery',
  itemTypes: ['Ring', 'Stud', 'Pendant', 'Set', 'Bracelet', 'Necklace', 'Bangle', 'Chain', 'Nosepin', 'Coin', 'Findings', 'Mixed'],
  purities: ['22K', '18K', '14K', '9K', 'PT950', '925', 'Silver', 'Mixed'],
  categories: ['Gold', 'Diamond', 'Platinum', 'Lab-grown', 'Kids', 'Gents', 'Silver'],
  boxFullEvery: 2,     // v1.71 boxes: weight check every day, full piece count every N days (1 = daily, 0 = never)
  boxFullAnchor: '2026-12-09',   // a full-count day; every N days from here
  boxFullForce: '',
  eveOpen: '17:00',    // v2.48 evening stock count and closing cash open at this time (admin can start earlier)    // a date on which a manager asked for a full box count
  cashBundle: { def: 100, per: {} },   // v1.74 notes per bundle (default 100; per-denomination override)
  cashPhotoReq: true,   // v1.74 evening closing needs a photo of the ERP report
  cashVerifyPin: true,  // v1.74 verifier re-enters their PIN
  wtTol: 0.010,        // grams allowed either way on box weight checks
  blind: false,
  spotPct: 0,
  reqPhotos: false,    // require one photo per piece for each item before submit
  waNumber: '',        // admin WhatsApp number for reports
  erpBasis: 'pcs',   // v2.54 Praveen: match app stock with ERP Pc
  erpItemMap: { Ring: 'G-Ring', Stud: 'G-Earring', Pendant: 'G-Pendant', Set: 'G- Jewellery Set', Bracelet: 'G-Bracelet', Necklace: 'G-Necklace', Bangle: 'G-Bangle', Chain: 'G-Chain', Nosepin: 'G-Nosepins', Coin: 'G-Gold Coin', Findings: 'Findings', Mixed: 'G-Diamond Jewellery' },
  erpIgnore: ['Findings Loose (18)', 'Findings Loose (22)', 'Findings loose (9K)', 'MM - GOLD PART', 'NEW GOLD ORNAMETS'],   // v1.97 ERP rows disregarded when matching stock
  erpOrder: ['Findings', 'G- Jewellery Set', 'G-Bangle', 'G-Bracelet', 'G-Chain', 'G-Diamond Jewellery', 'G-Earring', 'G-Gold Coin', 'G-Necklace', 'G-Nosepins', 'G-Pendant', 'G-Ring', 'Tanih - CVD Jewellery'],   // v1.63 Praveen's report order
  erpCatMap: { Diamond: 'G-Diamond Jewellery', 'Lab-grown': 'Tanih - CVD Jewellery' },
  erpTanih: 'Tanih - CVD Jewellery', erpSilver: 'Silver Jewellery', erpPlatinum: 'YFJ - PLATINUM MM',   // ERP ornament for all Platinum jewellery
  // Location model (v1.8)
  // v1.37 ERP label code per item: barcode = code + label number (e.g. Bangle 14368 → BGL14368)
  labelCodes: [['Bangle', 'BGL'], ['Birthstone Ring', 'BRS'], ['Bracelet', 'BCL'], ['Chain', 'CHN'], ['Designer Set', 'DSS'], ['Diamond Ornament', 'DIA'], ['Hooks & Findings', 'ACC'], ['Locket', 'LKT'], ['Navaratna Ring', 'JWL'], ['Necklace', 'NCL'], ['Nosepins (18K)', 'NSP'], ['Ring', 'RNG'], ['Stud', 'STD'], ['Thali', 'TLY']].map(([item, code]) => ({ item, code })),
  // v1.29 main locations → sub locations; kind = counter / tray / box (how it is counted; weight for boxes only)
  // v1.54 six main locations: Counter Display · Shelf Display · Floating Counters · Buffer Trays · Buffer Boxes · Grand Location
  mainLocs: [
    { name: 'Counter Display', kind: 'counter', subs: [] },
    { name: 'Shelf Display', kind: 'counter', subs: [] },
    { name: 'Floating Counters', kind: 'counter', subs: [] },
    { name: 'Buffer Trays', kind: 'tray', subs: [] },
    { name: 'Buffer Boxes', kind: 'box', subs: [{ name: 'Gold boxes' }, { name: 'Mixed' }, { name: 'Sales Return' }, { name: 'Samples/Repairs' }, { name: 'Partner Drawings' }, { name: 'Photoshoot items' }] },
    { name: 'Grand Location', kind: 'box', subs: [{ name: 'Mixed items' }, { name: 'Trays', kind: 'tray' }] },
  ],
  areas: ['Counter Display', 'Shelf Display', 'Floating Counters', 'Buffer Trays', 'Buffer Boxes', 'Grand Location'],
  subDisplays: [],
  // v1.54 names shown for product categories whose stored name differs (stored names stay — they are part of stock records)
  itemLabels: { Set: 'Jewellery Set', Coin: 'Gold coins' },
  // v1.56 counting teams: [{ id, name, members: [userId], scope: ['a|Main', 's|Main|Sub', 'g|sec|Group', 'l|locId'] }]
  teams: [],
  teamStrict: false,
  spots: ['Cash Counter Area', 'Locker Area', 'Platinum Area', 'Free standing counter'],   // physical position (before v1.29 this was the main location)
  jtypes: ['Plain Gold Jewellery', 'Diamond Jewellery', 'Platinum', 'Tanih - CVD Jewellery', 'Silver', 'Mixed'],     // app count is matched against ERP labels ('lbl') or pieces ('pcs')
  reasons: ['Item sold, not updated', 'Moved to another tray', 'Sent for repair / approval', 'Label missing / wrong tag', 'Found extra item', 'Other'],
};
export const PERMS = {
  count: 'Count / verify stock',
  move: 'Stock in / out / move',
  setup: 'Set up locations & set counts',
  accept: 'Accept count variances',
  close: 'Close day',
  reports: 'Consolidated & history',
  alerts: 'Receive alerts & reports',
  erp: 'Enter ERP closing (Pc / Lbl)',
  verifyAll: 'Use “Verify all” (mark every item Yes)',
  testCount: 'Test count mode (practice counts — checked but not saved)',
  users: 'Manage users',
  cash: 'Cash closing — count & save draft',
  cashVerify: 'Cash closing — verify & close',
  docs: 'View business documents & bank details',
  docsEdit: 'Add / edit business documents',
  share: 'Share & download reports (Excel, PDF, WhatsApp)',
  docsShare: 'Share business documents (WhatsApp, print, download, copy)',
  special: 'Bullion boxes & Grand-Yamie stock (view, receipts, issues)',
  grandBul: 'Grand staff — Grand bullion at Grand (entries, day-end balance)',
  coins: 'Gold coin prices — enter Bhima prices & save',
  coinSet: 'Gold coins — margin, rounding & disclaimers',
  rates: 'Gold rates — set & announce (kiosk, website, SOP phones)',
};
// v1.17 Cash closing
export const CASH_DENOMS = [500, 200, 100, 50, 20, 10, 5];
export const CASH_COUNTERS = ['Cash / Billing', 'Counter 1', 'Counter 2', 'Counter 3', 'Other'];
// v1.18: two cash counts a day — Morning (checked against the previous evening closing, carried forward) and Evening (closing, checked against ACME)
/** v1.74 bundle size per denomination from settings.cashBundle {def, per:{500:100,...}} (default 100 notes). A chit stores the sizes it was counted with (rec.bs) so history never changes. */
export const cashBS = (st) => Object.fromEntries(CASH_DENOMS.map((d) => [d, Math.max(1, Math.floor(+(st?.cashBundle?.per?.[d]) || +(st?.cashBundle?.def) || 100))]));
const bsOf = (r, d) => Math.max(1, Math.floor(+(r?.bs?.[d]) || 100));
export const CASH_SHIFTS = ['Morning', 'Evening'];
export const isMorning = (r) => r?.shift === 'Morning';
/** Totals of a cash count: A = bundles of 100 notes, B = loose notes + coins.
 *  Morning: expected = carried-forward opening (previous evening closing). Evening: expected = ACME closing balance.
 *  variance = counted − expected (null when there is nothing to compare). */
export function cashCalc(r) {
  let a = 0, b = 0;
  for (const d of CASH_DENOMS) { const x = (r.denoms || []).find((y) => +y.note === d) || {}; a += Math.max(0, Math.floor(+x.bundles || 0)) * bsOf(r, d) * d; b += Math.max(0, Math.floor(+x.loose || 0)) * d; }
  b += Math.max(0, Math.round((+r.coins || 0) * 100) / 100);
  const gt = Math.round((a + b) * 100) / 100;
  let expected = null;
  if (isMorning(r)) expected = r.opening ? +r.opening.gt : null;
  else if (r.acme !== '' && r.acme != null && !isNaN(+r.acme)) expected = +r.acme;
  const variance = expected == null ? null : Math.round((gt - expected) * 100) / 100;
  const result = variance == null ? (isMorning(r) ? 'nobase' : 'pending') : variance === 0 ? 'tallied' : variance > 0 ? 'excess' : 'short';
  return { a, b, gt, expected, variance, result };
}
/** Notes per denomination (bundles × 100 + loose) — to compare a morning count with the carried-forward closing. */
export const cashNotes = (r, d) => { const x = (r?.denoms || []).find((y) => +y.note === d) || {}; return Math.floor(+x.bundles || 0) * bsOf(r, d) + Math.floor(+x.loose || 0); };
// v1.19 Business documents (credentials vault)
// v1.20 motor vehicle documents (grouped by vehicle number)
export const VEHICLE_DOC_TYPES = ['Vehicle RC', 'Vehicle Insurance', 'Vehicle PUC', 'Vehicle Road Tax', 'Vehicle Permit / Fitness', 'Driving Licence'];
export const DOC_TYPES = ['Shop Location', 'GST Certificate', 'Trade Licence', 'Shop & Establishment', 'BIS Hallmarking', 'PAN Card', 'Udyam / MSME', 'Insurance', 'Bank Account', 'UPI QR Code', ...VEHICLE_DOC_TYPES, 'Other'];
export const isVehicleDoc = (d) => VEHICLE_DOC_TYPES.includes(d?.type);
/** Expiry reminders (v1.20). remind = days before expiry for the first reminder (default 30).
 *  Reminder days: remind, 15, 7, 3, 1, 0 (expiry day), then every 7 days while expired. */
export const DOC_REMIND_DEFAULT = 30;
export function docDaysLeft(d, today) { if (!d?.expiry) return null; return Math.round((Date.parse(d.expiry + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5); }
export function docReminderDue(d, today) {
  const n = docDaysLeft(d, today); if (n == null || d.remindOff) return false;
  const first = +d.remind || DOC_REMIND_DEFAULT;
  if (n < 0) return (-n) % 7 === 0;
  return [first, 15, 7, 3, 1, 0].filter((x) => x <= first).includes(n);
}
export const docWatch = (d, today) => { const n = docDaysLeft(d, today); return n != null && !d.remindOff && n <= (+d.remind || DOC_REMIND_DEFAULT); };
export const ROLE_PERMS = {
  admin: Object.keys(PERMS),
  manager: ['count', 'move', 'setup', 'accept', 'close', 'reports', 'alerts', 'erp', 'verifyAll', 'cash', 'cashVerify', 'docs', 'docsShare', 'share', 'special', 'coins', 'rates'],
  staff: ['count', 'cash'],
};
// End-of-day transaction types. dir +1 = stock in, −1 = stock out. admin: only admin may enter.
export const TXN_TYPES = [
  { k: 'sale', label: 'Sales', dir: -1 },
  { k: 'platSale', label: 'Platinum sales', dir: -1 },   // v2.49 invoice series YPS
  { k: 'salesReturn', label: 'Sales returns', dir: 1 },
  { k: 'newStock', label: 'New stock in', dir: 1 },
  { k: 'withdrawal', label: 'Stock withdrawal', dir: -1, admin: true },
  { k: 'smithReceipt', label: 'Smith receipts', dir: 1 },
  { k: 'smithIssue', label: 'Smith issues', dir: -1 },
  { k: 'repairIssue', label: 'Repair issues', dir: -1 },
  { k: 'partnerDrawing', label: 'Partner drawings', dir: -1 },
  { k: 'sample', label: 'Samples', dir: -1 },
  { k: 'grandApproval', label: 'Grand approval sales', dir: -1 },
];
// v2.45 invoice number required for these entry types (prefix + number); the same number is checked against earlier entries
// v2.48 a stock entry today (not a count correction) makes the location's count mandatory
export const movedToday = (mvs, id) => (mvs || []).some((m) => !m.void && m.kind !== 'set' && m.kind !== 'accept' && (m.legs || []).some((g) => g.locId === id && (Object.values(g.lines || {}).some((n) => n) || g.wt)));
export const hmOf = (ms = Date.now()) => new Date(ms + 5.5 * 3600e3).toISOString().slice(11, 16);   // IST HH:MM
export const hm12 = (hm) => { const [h, m] = String(hm || '17:00').split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
// v2.52 smiths / suppliers picked in data entry
export const PARTY_OF = { smithIssue: 'smith', smithReceipt: 'smith', repairIssue: 'smith', newStock: 'supplier', partnerDrawing: 'partner' };   // v2.57 partner drawings kept under the partner's name
export const PARTY_NEED = { smithIssue: true, smithReceipt: true, partnerDrawing: true };   // required once the list has someone of that kind
export const REF_RULES = {
  sale: { pfx: ['YGS', 'YOSB'], label: 'Invoice no.', hint: 'YGS = normal sales · YOSB = order sales bill' },
  platSale: { pfx: ['YPS'], label: 'Invoice no.', hint: 'YPS = platinum sales' },
  salesReturn: { pfx: ['YSR'], label: 'Sales return no.', hint: 'YSR = sales return' },
  newStock: { pfx: [], label: 'Purchase invoice no.', hint: 'Supplier / purchase invoice number' },
};
export const refNorm = (x) => String(x || '').toUpperCase().replace(/\s+/g, '').slice(0, 60);
export const refKey = (x) => refNorm(x).replace(/[^A-Z0-9]/g, '');
export const refJoin = (pfx, num) => { const n = refNorm(num); if (!pfx) return n; return n.startsWith(pfx) ? n : pfx + n; };
export function refCheck(txn, ref) {
  const R = REF_RULES[txn]; if (!R) return '';
  const r = refNorm(ref); if (!r) return `${R.label} is required`;
  if (R.pfx.length && !R.pfx.some((p) => r.startsWith(p) && /\d/.test(r.slice(p.length)))) return `${R.label} must start with ${R.pfx.join(' or ')} and have a number`;
  if (!R.pfx.length && !/[0-9]/.test(r)) return `${R.label} needs a number`;
  return '';
}
export const REASONS = {
  in: TXN_TYPES.filter((t) => t.dir > 0).map((t) => t.label),
  out: TXN_TYPES.filter((t) => t.dir < 0).map((t) => t.label),
};
export const roundOf = (day) => day?.round || 'morning';
export const roundCounts = (counts, round) => (counts || []).filter((c) => (c.round || 'morning') === round);

export const sumLines = (l) => Object.values(l || {}).reduce((a, b) => a + (+b || 0), 0);
export const r3 = (n) => Math.round((+n || 0) * 1000) / 1000;
const blank = () => ({ lines: {}, wt: 0 });
const clone = (s) => ({ lines: { ...(s?.lines || {}) }, wt: +(s?.wt || 0) });

export function applyLeg(st, leg) {
  for (const [t, n] of Object.entries(leg.lines || {})) {
    const v = (st.lines[t] || 0) + (+n || 0);
    if (v) st.lines[t] = v; else delete st.lines[t];
  }
  st.wt = r3(st.wt + (+leg.wt || 0));
}

/** expected[locId] = opening + all non-void legs */
export function computeExpected(opening, mvs) {
  const exp = {};
  for (const [id, s] of Object.entries(opening || {})) exp[id] = clone(s);
  for (const mv of mvs || []) {
    if (mv.void) continue;
    for (const leg of mv.legs || []) applyLeg(exp[leg.locId] ||= blank(), leg);
  }
  return exp;
}

/** in/out totals per loc per item type */
export function flows(mvs) {
  const f = {};
  for (const mv of mvs || []) {
    if (mv.void) continue;
    for (const leg of mv.legs || []) {
      const x = (f[leg.locId] ||= { in: {}, out: {}, wtIn: 0, wtOut: 0 });
      for (const [t, n] of Object.entries(leg.lines || {})) {
        if (n > 0) x.in[t] = (x.in[t] || 0) + n; else if (n < 0) x.out[t] = (x.out[t] || 0) - n;
      }
      if (leg.wt > 0) x.wtIn = r3(x.wtIn + leg.wt); else if (leg.wt < 0) x.wtOut = r3(x.wtOut - leg.wt);
    }
  }
  return f;
}

export function latestCounts(counts) {
  const m = {};
  for (const c of counts || []) if (!c.void && (!m[c.locId] || c.at > m[c.locId].at)) m[c.locId] = c;
  return m;
}

/** status of one location: pending | ok | var | stale */
export function locStatus(exp, count, mvs, locId, settings) {
  const e = exp || blank();
  if (!count) return { state: 'pending', diff: {}, diffTotal: 0, wtDiff: 0 };
  const tol = +(settings?.wtTol ?? DEFAULT_SETTINGS.wtTol);
  const mode = count.mode || 'count';
  const diff = {}; let diffTotal = 0, absTotal = 0, wtDiff = 0, bad = false;
  if (mode !== 'weight') {
    const keys = new Set([...Object.keys(e.lines), ...Object.keys(count.lines || {})]);
    for (const t of keys) {
      const d = (+(count.lines || {})[t] || 0) - (e.lines[t] || 0);
      if (d) { diff[t] = d; diffTotal += d; absTotal += Math.abs(d); bad = true; }
    }
  }
  if (mode !== 'count' && (e.wt || 0) > 0) {   // no weight baseline yet → first verified weight becomes the baseline
    wtDiff = r3((+count.wt || 0) - (e.wt || 0));
    if (Math.abs(wtDiff) > tol + 1e-9) bad = true;
  }
  const stale = (mvs || []).some((mv) => !mv.void && mv.countId !== count.id && ((mv.at > count.at && (mv.legs || []).some((l) => l.locId === locId)) || (mv.editedAt > count.at && (mv.editLocs || []).includes(locId))));   // v1.93 an entry edited after the count needs a recount there
  return { state: stale ? 'stale' : bad ? 'var' : 'ok', diff, diffTotal, absTotal, wtDiff, mode };
}

/** Full picture of a day. */
export function summarize(locs, opening, mvs, counts, settings) {
  const exp = computeExpected(opening, mvs);
  const fl = flows(mvs);
  const last = latestCounts(counts);
  const status = {};
  const sec = {};
  const byType = {};   // item type -> {counter:{op,in,out,exp,cnt,chkExp}, ...}
  const byJt = {};     // jewellery type -> same
  const lines = [];    // one record per location × item line (with jewellery type and metal)
  const byPurity = {}; const byCat = {};
  const all = locs.filter((l) => l.active !== false || sumLines(exp[l.id]?.lines));
  for (const s of SECTIONS) sec[s.key] = { locs: 0, ok: 0, var: 0, stale: 0, pending: 0, opening: 0, in: 0, out: 0, expected: 0, counted: 0, checkedExp: 0, wtOpening: 0, wtExpected: 0 };
  for (const l of all) {
    const e = exp[l.id] || blank(); const o = opening?.[l.id] || blank(); const f = fl[l.id] || { in: {}, out: {} };
    const st = locStatus(e, last[l.id], mvs, l.id, settings); status[l.id] = st;
    const S = sec[l.sec]; if (!S) continue;
    S.locs++; S[st.state]++;
    S.opening += sumLines(o.lines); S.expected += sumLines(e.lines); S.in += sumLines(f.in); S.out += sumLines(f.out);
    S.wtOpening = r3(S.wtOpening + (o.wt || 0)); S.wtExpected = r3(S.wtExpected + (e.wt || 0));
    const c = last[l.id]; const counted = c && c.mode !== 'weight';
    if (counted) { S.counted += sumLines(c.lines); S.checkedExp += sumLines(e.lines); }
    const types = new Set([...Object.keys(e.lines), ...Object.keys(o.lines), ...Object.keys(f.in), ...Object.keys(f.out), ...Object.keys(counted ? c.lines || {} : {})]);
    for (const t of types) {
      const it = itemOf(t), jt = jtOfLine(l, t);
      const rec = { locId: l.id, sec: l.sec, key: t, item: it, jt, purity: purOfLine(l, t), metal: jtMetal(jt), op: o.lines[t] || 0, in: f.in[t] || 0, out: f.out[t] || 0, exp: e.lines[t] || 0, cnt: counted ? +(c.lines || {})[t] || 0 : 0, chkExp: counted ? e.lines[t] || 0 : 0, counted: !!counted };
      lines.push(rec);
      for (const [map, k] of [[byType, it], [byJt, jt]]) {
        const B = ((map[k] ||= {})[l.sec] ||= { op: 0, in: 0, out: 0, exp: 0, cnt: 0, chkExp: 0 });
        B.op += rec.op; B.in += rec.in; B.out += rec.out; B.exp += rec.exp; B.cnt += rec.cnt; B.chkExp += rec.chkExp;
      }
    }
    const pk = l.purity || '—'; const ck = l.cat || '—';
    byPurity[pk] = (byPurity[pk] || 0) + sumLines(e.lines);
    byCat[ck] = (byCat[ck] || 0) + sumLines(e.lines);
  }
  const total = { locs: 0, ok: 0, var: 0, stale: 0, pending: 0, opening: 0, in: 0, out: 0, expected: 0, counted: 0, checkedExp: 0 };
  for (const S of Object.values(sec)) for (const k of Object.keys(total)) total[k] += S[k];
  return { exp, flows: fl, last, status, sec, total, byType, byJt, lines, byPurity, byCat };
}

export function closingOf(opening, mvs) {
  const exp = computeExpected(opening, mvs);
  for (const k of Object.keys(exp)) if (!sumLines(exp[k].lines) && !exp[k].wt) delete exp[k];
  return exp;
}

/** Closing for the day: book stock, but a box whose weight was verified within tolerance
 *  carries the verified weight forward (absorbs polishing / scale drift). */
export function closingVerified(locs, opening, mvs, counts, settings) {
  const close = closingOf(opening, mvs);
  const last = latestCounts(counts);
  for (const l of locs || []) {
    if (l.sec !== 'box') continue;
    const c = last[l.id]; if (!c || c.mode === 'count' || c.wt == null) continue;
    const st = locStatus(close[l.id] || blank(), c, mvs, l.id, settings);
    if (st.state === 'ok') (close[l.id] ||= blank()).wt = r3(c.wt);
  }
  return close;
}

/** v2.28 One day of every location for the date-wise history: opening, in, out, corrections, closing (pcs + g) and the entries behind them.
 *  Closing is the figure carried to the next day (the saved closing of a closed day, else the live book stock). */
export function locHistoryDay(day, mvs, only) {
  const opening = day.opening || {}; const book = computeExpected(opening, mvs);
  const close = day.status === 'closed' && day.closing ? day.closing : book; const out = {};
  const at = (id) => (out[id] ||= { op: { ...(opening[id]?.lines || {}) }, opWt: r3(opening[id]?.wt), in: 0, out: 0, adj: 0, cl: { ...(close[id]?.lines || {}) }, clWt: r3(close[id]?.wt), ev: [] });
  for (const id of new Set([...Object.keys(opening), ...Object.keys(close)])) if (!only || id === only) at(id);
  for (const m of mvs || []) for (const g of m.legs || []) {
    if (only && g.locId !== only) continue;
    const L = Object.fromEntries(Object.entries(g.lines || {}).filter(([, n]) => n)); if (!Object.keys(L).length && !g.wt) continue;
    const X = at(g.locId);
    if (!m.void) for (const n of Object.values(L)) { if (m.kind === 'set' || m.kind === 'accept') X.adj += n; else if (n > 0) X.in += n; else X.out -= n; }
    X.ev.push({ at: m.at, by: m.by, kind: m.kind, reason: m.reason || '', note: m.note || '', lines: L, wt: r3(g.wt), ...(m.void ? { void: m.void.byName || m.void.by || true } : {}) });
  }
  return out;
}

/** ERP match. ERP rows are per ornament (e.g. "G-Ring", "G-Diamond Jewellery").
 *  App stock is mapped: category map wins (Diamond, Lab-grown, Platinum), else item-type map.
 *  A category mapped to '-' is not in the ERP report and is kept out of the match.
 *  ERP rows without Pc/Lbl (weight-only) are omitted — those live in Boxes as weight-only stock.
 *  which: 'closing' (app expected) or 'opening' (when the ERP report is for the previous day). */
// ---- Jewellery type per item line (v1.9) ----
// A location (tray / box / counter tray) has a jewellery type: Plain Gold, Diamond, Platinum or Mixed.
// Each stock line key is an item type, optionally with a jewellery type code: "Ring" or "Ring@D".
// A plain key means the location's own type (Plain Gold when the location is Mixed).
// v1.13: Tanih - CVD Jewellery (code T, lab-grown diamond, gold metal) and Silver (code S) added.
export const JTYPES = ['Plain Gold Jewellery', 'Diamond Jewellery', 'Tanih - CVD Jewellery', 'Platinum', 'Silver', 'Mixed'];
export const LINE_JTYPES = ['Plain Gold Jewellery', 'Diamond Jewellery', 'Tanih - CVD Jewellery', 'Platinum', 'Silver'];   // v1.54 main classifications: Gold, Diamond Studded, Lab-grown Diamond, Platinum, Silver
export const JT_CODE = { 'Plain Gold Jewellery': 'G', 'Diamond Jewellery': 'D', 'Tanih - CVD Jewellery': 'T', Platinum: 'P', Silver: 'S' };
export const JT_SHORT = { 'Plain Gold Jewellery': 'Gold', 'Diamond Jewellery': 'Diamond', 'Tanih - CVD Jewellery': 'Lab-grown', Platinum: 'Platinum', Silver: 'Silver' };
// v1.26 names shown to users (stored values unchanged): Gold, Diamond Jewellery, Platinum, Lab Grown, Silver
export const JT_LABEL = { 'Plain Gold Jewellery': 'Gold Jewellery', 'Diamond Jewellery': 'Diamond Studded Jewellery', 'Tanih - CVD Jewellery': 'Lab-grown Diamond Jewellery', Platinum: 'Platinum Jewellery', Silver: 'Silver Jewellery', Mixed: 'Mixed' };
export const JT_CLS = { 'Plain Gold Jewellery': 'g', 'Diamond Jewellery': 'd', 'Tanih - CVD Jewellery': 't', Platinum: 'p', Silver: 's' };
// Report metal of a jewellery type (Tanih CVD is set in gold → Gold).
export const METALS = ['Gold', 'Platinum', 'Silver'];
export const JT_METAL = { 'Plain Gold Jewellery': 'Gold', 'Diamond Jewellery': 'Gold', 'Tanih - CVD Jewellery': 'Gold', Platinum: 'Platinum', Silver: 'Silver' };
export const jtMetal = (jt) => JT_METAL[jt] || 'Gold';
/** v1.28 admin-managed jewellery types. settings.jtLabels {stored name: label}, settings.jtShort {name: short}, settings.jtHidden [names],
 *  settings.jtCustom [{ name, code (one letter, not G D P T S), label, short, metal }]. Mutates the shared lists/maps in place. */
const JT_BUILTIN = { order: ['Plain Gold Jewellery', 'Diamond Jewellery', 'Tanih - CVD Jewellery', 'Platinum', 'Silver'], code: { ...JT_CODE }, short: { ...JT_SHORT }, label: { ...JT_LABEL }, cls: { ...JT_CLS }, metal: { ...JT_METAL } };
export const JT_FREE_CODES = 'ABCEFHIJKLMNOQRUVWXYZ'.split('');
export function applyJewelleryTypes(st) {
  const custom = (st?.jtCustom || []).filter((c) => c && c.name && /^[A-Z]$/.test(c.code) && !'GDPTS'.includes(c.code));
  const hidden = st?.jtHidden || [];
  for (const o of [JT_CODE, JT_SHORT, JT_LABEL, JT_CLS, JT_METAL]) for (const k of Object.keys(o)) delete o[k];
  Object.assign(JT_CODE, JT_BUILTIN.code); Object.assign(JT_SHORT, JT_BUILTIN.short); Object.assign(JT_LABEL, JT_BUILTIN.label); Object.assign(JT_CLS, JT_BUILTIN.cls); Object.assign(JT_METAL, JT_BUILTIN.metal);
  for (const c of custom) { JT_CODE[c.name] = c.code; JT_SHORT[c.name] = c.short || c.label || c.name; JT_LABEL[c.name] = c.label || c.name; JT_CLS[c.name] = 'cu'; JT_METAL[c.name] = ['Gold', 'Platinum', 'Silver'].includes(c.metal) ? c.metal : 'Gold'; }
  for (const [k, v] of Object.entries(st?.jtLabels || {})) if (JT_CODE[k] && v) JT_LABEL[k] = String(v);
  for (const [k, v] of Object.entries(st?.jtShort || {})) if (JT_CODE[k] && v) JT_SHORT[k] = String(v);
  const order = [...JT_BUILTIN.order, ...custom.map((c) => c.name)].filter((j) => !hidden.includes(j) || j === 'Plain Gold Jewellery');
  const ord2 = Array.isArray(st?.jtOrder) ? [...st.jtOrder.filter((j) => order.includes(j)), ...order.filter((j) => !st.jtOrder.includes(j))] : order;
  LINE_JTYPES.length = 0; LINE_JTYPES.push(...ord2);
  JTYPES.length = 0; JTYPES.push(...ord2, 'Mixed');
  JT_LABEL.Mixed = 'Mixed';
  for (const k of Object.keys(ITEM_LABEL)) delete ITEM_LABEL[k];
  Object.assign(ITEM_LABEL, DEFAULT_SETTINGS.itemLabels, st?.itemLabels || {});
}
// v1.54 product category display names (stored item names unchanged): Set → Jewellery Set, Coin → Gold coins
export const ITEM_LABEL = { ...DEFAULT_SETTINGS.itemLabels };
export const itemLbl = (v) => ITEM_LABEL[v] || v;
// v1.10: key may also carry purity: "Ring@D#18K" (jewellery type D, purity 18K). "#-" = no purity.
export const itemOf = (k) => String(k).split(/[@#]/)[0];
export const defaultPur = (loc) => loc?.purity || '';
export function purOfLine(loc, k) { const m = /#(.*)$/.exec(String(k)); if (!m) return defaultPur(loc); return m[1] === '-' ? '' : m[1]; }
export const defaultJt = (loc) => (loc?.jtype && loc.jtype !== 'Mixed' && JT_CODE[loc.jtype] ? loc.jtype : 'Plain Gold Jewellery');
export function jtOfLine(loc, k) {
  const code = (/@([A-Z])/.exec(String(k)) || [])[1];
  if (code) return Object.keys(JT_CODE).find((n) => JT_CODE[n] === code) || 'Plain Gold Jewellery';
  return defaultJt(loc);
}
// v1.14: a location can hold several jewellery types (loc.jtypes). jtype = the single type, or 'Mixed' when 2+.
// Returns the ticked types; [] for an old 'Mixed' location without a list (any type).
export const locJts = (loc) => { const a = (loc?.jtypes || []).filter((j) => JT_CODE[j]); if (a.length) return LINE_JTYPES.filter((j) => a.includes(j)); return loc?.jtype && JT_CODE[loc.jtype] ? [loc.jtype] : []; };
export const normJts = (arr) => LINE_JTYPES.filter((j) => (arr || []).includes(j));
export const lineKey = (loc, item, jt, pur) => {
  let k = jt === defaultJt(loc) || !jt ? item : `${item}@${JT_CODE[jt] || 'G'}`;
  if (pur !== undefined && (pur || '') !== defaultPur(loc)) k += `#${pur || '-'}`;
  return k;
};
export const keyText = (loc, k) => { const p = purOfLine(loc, k); return `${JT_SHORT[jtOfLine(loc, k)]}${p && !/^mixed$/i.test(p) ? ' ' + p : ''} ${itemLbl(itemOf(k))}`; };   // v1.38: 'Mixed' purity is not an item name
export const lineMetal = (loc, k) => jtMetal(jtOfLine(loc, k));
export const metalOf = (loc) => (loc?.jtype ? jtMetal(loc.jtype) : loc?.cat === 'Platinum' ? 'Platinum' : loc?.cat === 'Silver' ? 'Silver' : 'Gold');
export const erpMetal = (name) => (/platinum/i.test(name || '') ? 'Platinum' : /silver/i.test(name || '') ? 'Silver' : 'Gold');
// ---- v1.32 shop holidays: Sundays + special holidays (no counts / reports expected) ----
export function holidayOf(st, date) {
  const H = st?.holidays || {}; const d = String(date || '');
  const sp = (H.dates || []).find((x) => x.date === d); if (sp) return sp.name || 'Holiday';
  if (H.sunday !== false && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + 'T12:00:00Z').getUTCDay() === 0) return 'Sunday';
  return '';
}
// ---- v1.29 main / sub locations ----
export const LOC_KINDS = { counter: 'Counter', tray: 'Tray', box: 'Box' };
export const mainLocsOf = (st) => (Array.isArray(st?.mainLocs) && st.mainLocs.length ? st.mainLocs : DEFAULT_SETTINGS.mainLocs);
export const mainOf = (st, name) => mainLocsOf(st).find((m) => m.name === name);
export const subKind = (m, sub) => (m?.subs || []).find((x) => x.name === sub)?.kind || m?.kind || 'box';
/** places (main + sub) that hold a section, e.g. box → Buffer Boxes › Gold boxes …, Grand Jewellers › Mixed items */
export function placesFor(st, sec) { const out = []; for (const m of mainLocsOf(st)) { if (m.subs?.length) { for (const x of m.subs) if (!sec || (x.kind || m.kind) === sec) out.push({ area: m.name, sub: x.name }); } else if (!sec || m.kind === sec) out.push({ area: m.name, sub: '' }); } return out; }
export const defaultPlace = (st, sec) => placesFor(st, sec)[0] || { area: '', sub: '' };
/** move a pre-v1.29 location to the new main / sub locations (old physical area kept as spot) */
export function placeLoc29(l, st) {
  const mains = mainLocsOf(st); const g = `${l.group || ''} ${l.name || ''} ${l.area || ''}`.toLowerCase();
  const ok = mains.some((m) => m.name === l.area && (!m.subs?.length || m.subs.some((x) => x.name === l.sub)));
  if (ok) return null;
  const spot = l.area && !mains.some((m) => m.name === l.area) && !/^(grand|partners?|repairs?|samples?)$/i.test(l.area) ? l.area : (l.spot || '');
  const find = (re, sec) => placesFor(st, sec).find((p) => re.test(`${p.area} ${p.sub}`));
  let p;
  if (/grand/.test(g)) p = find(new RegExp(l.sec === 'tray' ? 'grand.*tray' : 'grand.*mixed', 'i'), l.sec) || find(/grand/i);
  if (!p && l.sec === 'counter') p = /wall|shel/.test(`${l.sub || ''} ${g}`.toLowerCase()) ? find(/shel/i, 'counter') : find(/counter display.*counter$/i, 'counter');
  if (!p && l.sec === 'box') p = /\bmix/.test(g) ? find(/buffer boxes › mixed$|buffer boxes mixed$/i, 'box') || find(/gold box/i, 'box') : /return/.test(g) ? find(/return/i, 'box') : /sample|repair/.test(g) ? find(/sample|repair/i, 'box') : /partner/.test(g) ? find(/partner/i, 'box') : /photo/.test(g) ? find(/photo/i, 'box') : find(/gold box/i, 'box');
  p ||= defaultPlace(st, l.sec);
  return { area: p.area, sub: p.sub, spot };
}
/** Best guess of Main location / Sub display / Jewellery type for locations created before v1.8 */
export function deriveLocMeta(l) {
  const g = `${l.group || ''} ${l.name || ''}`.toLowerCase();
  const jtype = l.cat === 'Platinum' || /platinum/.test(g) ? 'Platinum' : l.cat === 'Silver' || /silver/.test(g) ? 'Silver' : l.cat === 'Lab-grown' || /\bcvd\b|tanih|lab.?grown/.test(g) ? 'Tanih - CVD Jewellery' : (l.cat === 'Diamond' || /diamond|\bdia\b/.test(g)) ? 'Diamond Jewellery' : 'Plain Gold Jewellery';
  let spot = '';
  if (l.sec === 'counter') spot = /platinum/.test(g) ? 'Platinum Area' : /locker/.test(g) ? 'Locker Area' : /cvd|green shelf|free/.test(g) ? 'Free standing counter' : 'Cash Counter Area';
  else spot = 'Locker Area';
  const p = placeLoc29({ ...l, area: '', sub: /wall|shelf/.test(g) ? 'Shelves' : '' }, DEFAULT_SETTINGS);
  return { area: p.area, sub: p.sub, spot, jtype };
}
export const erpKey = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const erpIgnoreList = (settings) => (Array.isArray(settings?.erpIgnore) ? settings.erpIgnore : DEFAULT_SETTINGS.erpIgnore);
export const erpIgnored = (name, settings) => erpIgnoreList(settings).some((x) => erpKey(x) === erpKey(name));
// v1.97 app item types in ERP report order (item → ERP ornament → position in Settings › ERP order); unmapped items keep their place after
export function itemsErpOrder(settings) {
  const T = settings?.itemTypes || DEFAULT_SETTINGS.itemTypes; const im = settings?.erpItemMap || DEFAULT_SETTINGS.erpItemMap;
  const ord = (settings?.erpOrder?.length ? settings.erpOrder : DEFAULT_SETTINGS.erpOrder).map(erpKey);
  const rk = (t) => { if (/^mixed$/i.test(t)) return 1e6; const i = ord.indexOf(erpKey(im[t] ?? t)); return i < 0 ? 1e5 : i; };
  return T.map((t, i) => [t, i]).sort((a, b) => rk(a[0]) - rk(b[0]) || a[1] - b[1]).map(([t]) => t);
}
export function erpNameFor(loc, key, settings) {
  const jt = jtOfLine(loc, key); const type = itemOf(key);
  if (jt === 'Platinum') return settings?.erpPlatinum || DEFAULT_SETTINGS.erpPlatinum;
  if (jt === 'Silver') return settings?.erpSilver || DEFAULT_SETTINGS.erpSilver;
  const cm = settings?.erpCatMap || DEFAULT_SETTINGS.erpCatMap; const im = settings?.erpItemMap || DEFAULT_SETTINGS.erpItemMap;
  if (jt === 'Tanih - CVD Jewellery') return settings?.erpTanih || cm['Lab-grown'] || DEFAULT_SETTINGS.erpTanih;
  if (loc.cat && loc.cat !== 'Diamond' && cm[loc.cat] != null && jt === defaultJt(loc)) return cm[loc.cat];   // e.g. Lab-grown → Tanih
  if (jt === 'Diamond Jewellery') return cm.Diamond || 'G-Diamond Jewellery';
  return im[type] ?? type;
}
export function erpCompare(erp, locs, sm, settings, which = 'closing', opening = null, appr = null) {   // v2.56 appr: [{ locId, lines }] stock at Grand on approval (still ours)
  const basis = ['pcs', 'lbl'].includes(erp?.basis) ? erp.basis : settings?.erpBasis || 'pcs';   // v2.38 chosen on upload, else the settings default
  const skipK = new Set((erp?.rows || []).filter((x) => x.skip).map((x) => erpKey(x.name))); let skipApp = 0;
  const rows = new Map(); const get = (name) => { const k = erpKey(name); if (!rows.has(k)) rows.set(k, { name, app: 0, cnt: 0, pcs: null, lbl: null, gr: null, net: null, erp: false }); return rows.get(k); };
  let excluded = 0;
  for (const l of locs || []) {
    const st = which === 'opening' ? (opening?.[l.id] || { lines: {} }) : (sm.exp[l.id] || { lines: {} });
    const c = sm.last[l.id]; const counted = which === 'closing' && c && c.mode !== 'weight';
    const types = new Set([...Object.keys(st.lines || {}), ...(counted ? Object.keys(c.lines || {}) : [])]);
    for (const t of types) {
      const name = erpNameFor(l, t, settings); const n = st.lines?.[t] || 0;
      if (name === '-' || name === '') { excluded += n; continue; }
      if (skipK.has(erpKey(name))) { skipApp += n; continue; }   // v2.38 row not selected for comparison
      const r = get(name); r.app += n; if (counted) r.cnt += +(c.lines?.[t] || 0);
    }
  }
  let apprTot = 0, ptnrTot = 0; const LB = Object.fromEntries((locs || []).map((l) => [l.id, l]));
  for (const a of appr || []) { const l = LB[a.locId] || { id: a.locId, sec: 'tray' }; for (const [t, n] of Object.entries(a.lines || {})) { if (!n) continue; const name = erpNameFor(l, t, settings);
    if (name === '-' || name === '') { excluded += n; continue; } if (skipK.has(erpKey(name))) { skipApp += n; continue; } const r = get(name); r.app += n; if (a.kind === 'partner') { r.ptnr = (r.ptnr || 0) + n; ptnrTot += n; } else { r.appr = (r.appr || 0) + n; apprTot += n; } } }
  const ignored = [], skipped = []; let ignP = 0, ignL = 0;
  for (const x of erp?.rows || []) {
    if (x.skip && (x.pcs != null || x.lbl != null)) { skipped.push(x); ignP += +x.pcs || 0; ignL += +x.lbl || 0; continue; }   // v2.38 not compared this time
    if (erpIgnored(x.name, settings)) { ignored.push(x); ignP += +x.pcs || 0; ignL += +x.lbl || 0; continue; }   // v1.97 disregarded rows
    if (x.pcs == null && x.lbl == null) continue;            // weight-only → boxes
    const r = get(x.name); r.name = x.name; Object.assign(r, { pcs: x.pcs, lbl: x.lbl, gr: x.gr, net: x.net, erp: true });
  }
  const list = [...rows.values()].filter((r) => r.erp || r.app);
  for (const r of list) { const bv = r[basis]; r.basisVal = r.erp ? +(bv || 0) : null; r.diff = r.erp ? r.app - r.basisVal : null; }
  const ord = (settings?.erpOrder?.length ? settings.erpOrder : DEFAULT_SETTINGS.erpOrder).map(erpKey); const ix = (r) => { const i = ord.indexOf(erpKey(r.name)); return i < 0 ? 1e6 : i; };
  list.sort((a, b) => (ix(a) - ix(b)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));   // v1.63 ERP report order (Settings › ERP order)
  const app = list.reduce((a, r) => a + r.app, 0);
  const sumOf = (k) => list.reduce((a, r) => a + (+r[k] || 0), 0);
  const total = { app, pcs: erp?.total?.pcs != null ? erp.total.pcs - ignP : sumOf('pcs'), lbl: erp?.total?.lbl != null ? erp.total.lbl - ignL : sumOf('lbl'), gr: ignored.length || skipped.length ? null : erp?.total?.gr ?? null, net: ignored.length || skipped.length ? null : erp?.total?.net ?? null };
  total.diff = erp ? app - (+total[basis] || 0) : null;
  return { apprTot, ptnrTot, rows: list, total, basis, excluded, ignored, skipped, skipApp, which, entered: !!erp, matched: !!erp && total.diff === 0 };
}

export function istDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// v1.56 counting teams — which locations a team counts
export const teamCovers = (t, l) => { const sc = t?.scope || []; return sc.includes(`a|${l.area || ''}`) || sc.includes(`s|${l.area || ''}|${l.sub || ''}`) || sc.includes(`g|${l.sec}|${l.group || ''}`) || sc.includes(`l|${l.id}`); };
export const teamsForLoc = (st, l) => (st?.teams || []).filter((t) => teamCovers(t, l));
export const teamsOfUser = (st, uid) => (st?.teams || []).filter((t) => (t.members || []).includes(uid));
export const CLAIM_MS = 10 * 60 * 1000;   // a phone's "counting now" claim lasts 10 min unless renewed

// ================= v1.60 counting configuration (Settings → Stock taking → Counting configuration) =================
// Categories = SECTIONS keys: counter (Counters & Shelves), tray (Buffer Trays), box (Boxes).
export const CC_CATS = [['counter', 'Counters & Shelves'], ['tray', 'Buffer Trays'], ['box', 'Boxes']];
export const CC_LABEL = Object.fromEntries(CC_CATS);
const CC_PERIOD = (start, due) => ({ on: true, cats: ['counter', 'tray', 'box'], mode: 'multi', select: 'staff', seq: 'flexible', order: ['counter', 'tray', 'box'], start, due, remind: 30, staff: [] });
export const CC_DEFAULT = {
  cats: { counter: true, tray: true, box: true },                 // global switches — off = left out of future counts (records kept)
  morning: CC_PERIOD('09:30', '11:00'),
  evening: CC_PERIOD('18:30', '20:30'),
  partial: true,      // a session may be submitted before every location is counted (then it stays "partial")
  resume: true,       // an incomplete session can be resumed (off: it is closed as abandoned and a new one starts)
  multiStaff: true,   // other staff can join an active session (each records their own counts)
  auth: false,        // re-enter PIN to submit a session
  recountAdmin: true, // recount of a verified location needs a manager / admin
};
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
// normalise whatever is stored (older apps have no cc) — keeps today's behaviour by default
export function ccOf(st) {
  const c = st?.cc || {}; const cats = { ...CC_DEFAULT.cats, ...(c.cats || {}) };
  const per = (k) => { const d = CC_DEFAULT[k], p = { ...d, ...(c[k] || {}) };
    const keys = CC_CATS.map((x) => x[0]);
    p.cats = (Array.isArray(p.cats) ? p.cats : d.cats).filter((x) => keys.includes(x));
    p.order = [...new Set([...(Array.isArray(p.order) ? p.order : []).filter((x) => keys.includes(x)), ...keys])];
    p.mode = p.mode === 'single' ? 'single' : 'multi'; p.select = p.select === 'admin' ? 'admin' : 'staff'; p.seq = p.seq === 'fixed' ? 'fixed' : 'flexible';
    p.start = HM.test(p.start) ? p.start : d.start; p.due = HM.test(p.due) ? p.due : d.due; p.remind = Math.max(0, Math.min(240, Math.round(+p.remind || 0)));
    p.staff = Array.isArray(p.staff) ? p.staff.map(String).slice(0, 100) : []; p.on = p.on !== false; return p; };
  return { cats, morning: per('morning'), evening: per('evening'), partial: c.partial !== false, resume: c.resume !== false, multiStaff: c.multiStaff !== false, auth: !!c.auth, recountAdmin: c.recountAdmin !== false };
}
// categories a counting period must count today (period on ∩ category on), in the period's order
export const periodCats = (cc, period) => { const p = cc[period]; if (!p || !p.on) return []; return p.order.filter((k) => p.cats.includes(k) && cc.cats[k]); };
export function ccValidate(cc) {
  const errs = [];
  for (const k of ['morning', 'evening']) if (cc[k].on && !periodCats(cc, k).length) errs.push(`${k === 'morning' ? 'Morning' : 'Evening'} count is on but has no enabled stock category`);
  for (const k of ['morning', 'evening']) if (cc[k].on && cc[k].start >= cc[k].due) errs.push(`${k === 'morning' ? 'Morning' : 'Evening'} deadline must be after its start time`);
  return errs;
}

// ---------- v1.64 sound alerts for pending tasks ----------
// Shop-wide settings `sa` (admin). Count times come from the counting configuration (cc); the others have their own time.
export const SA_TASKS = [
  ['mc', 'Morning stock count', 'count', true],          // from cc.morning.start
  ['cm', 'Cash morning count', 'cash', false],
  ['eod', 'End-of-day entries', 'move', false],
  ['ec', 'Evening stock count', 'count', true],          // from cc.evening.start
  ['ce', 'Cash evening closing', 'cash', false],
  ['cd', 'Close the day', 'close', false],
];
export const SA_TONES = { chime: 'Chime', bell: 'Bell', beep: 'Beep', alarm: 'Alarm' };
export const SA_DEFAULT = {
  on: true, tone: 'chime', vol: 80, repeat: 10, urgent: true, vib: true, al: true, lock: true, snooze: true,   // v1.65 lock: only admin can turn alarms / notifications off
  tasks: { mc: { on: true }, cm: { on: true, at: '10:00' }, eod: { on: true, at: '18:00' }, ec: { on: true }, ce: { on: true, at: '20:30' }, cd: { on: true, at: '21:00' } },
};
export function saOf(st) {
  const x = st?.sa || {}; const D = SA_DEFAULT; const hm = (v, d) => (/^\d\d:\d\d$/.test(v || '') ? v : d);
  const tasks = {};
  for (const [k] of SA_TASKS) { const t = x.tasks?.[k] || {}; tasks[k] = { on: t.on ?? D.tasks[k].on }; if (D.tasks[k].at) tasks[k].at = hm(t.at, D.tasks[k].at); }
  return { on: x.on ?? D.on, tone: SA_TONES[x.tone] ? x.tone : D.tone, vol: Math.max(0, Math.min(100, +(x.vol ?? D.vol) || 0)),
    repeat: [0, 5, 10, 15, 30, 60].includes(+x.repeat) ? +x.repeat : D.repeat, urgent: x.urgent ?? D.urgent, vib: x.vib ?? D.vib, al: x.al ?? D.al, lock: x.lock ?? D.lock, snooze: x.snooze ?? D.snooze, tasks };
}

// v2.30 record types a restore may write — one list for the app and the server (the app's own list used to miss bullion, Grand stock and reviews)
export const RESTORABLE = /^(cfg\/(locs|users|settings|parties)|day\/\d{4}-\d{2}-\d{2}|(mv|ct|ss|al)\/\d{4}-\d{2}-\d{2}\/[\w@#.\/-]+|erp\/\d{4}-\d{2}-\d{2}|seen\/[\w-]+|cash\/\d{4}-\d{2}-\d{2}\/[\w-]+|doc\/[\w-]+|sx\/boxes|sx[elid]\/[^\n]+|rv\/\d{4}-\d{2}\/[\w-]+|rps\/\d{4}-\d{2}-\d{2}\/[\w-]+|coin\/(log|set)|cch\/[\w-]+)$/;

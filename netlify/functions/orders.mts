// Yamie Orders & Repairs — Orders section (was Yamie Order Desk V3.1). Served at /api/o/*.
// Staff logins are shared with the Repairs section through netlify/lib/team.mts.
// Yamie Order Desk — shared database for all phones (APK) and computers (web).
// Netlify Blobs store "yamie-order" (strong consistency):
//   orders/<id>            one enquiry / order (photos stored separately as img/<key>)
//   img/<key>              photo bytes
//   seq/<EST|YOR>-<yyyy>/<n>  document numbers, created once (onlyIfNew) so two phones never get the same number
//   chg/<day>/<ts>-<r>     change log used by phones to pull only what changed
//   cfg/users|vendors|settings|roleperms, meta/cfgv, meta/secret, meta/resetAt, lock/<uid>
//
// Every status change is checked here, not only in the app: permission for the step, and the
// business rules (20% verified advance before confirming, QC + final price before ready,
// invoice + payment + handover before closing). Order numbers are issued here, once.
import { getStore } from '@netlify/blobs';
import { NS_PUR, nsLine, nsBill, nsIssue, nsRtgs, nsBullion, nsDelta } from '../lib/newstock.mjs';
import { czRecord, czStone, czCard, czKey, czNum } from '../lib/cz.mjs';
import crypto from 'node:crypto';
import { backupOp } from '../lib/backup.mts';
import { teamStore, backupStore } from '../lib/team.mts';

export const config = { path: '/api/o/*' };

/** Lowest APK that can run the current web page; raise it only when the Android (Kotlin) part changes. */
const APK_MIN = '';   // the Orders & Repairs APK loads the live site, so it never needs a new APK for web changes
const SERVER_VERSION = '3.4';
const PERM_KEYS = ['enquiry', 'estimate', 'approve', 'advance', 'verify', 'discount', 'confirm', 'noadvance', 'vendor', 'production', 'receive', 'qc',
  'finalprice', 'approvefinal', 'ready', 'close', 'cancel', 'rates', 'vendors', 'vendorcontact', 'review', 'viewcost', 'reports', 'delete', 'settings', 'grand', 'grandCreate', 'grandSend', 'grandRecv', 'grandQc', 'grandLabel', 'grandMark', 'grandPack', 'grandDispatch', 'grandAcct', 'grandcfg', 'newStock', 'newStockAll', 'nsAcct', 'nsLabel'];
const DEF_ROLE_PERMS: Record<string, string[]> = {
  manager: PERM_KEYS.filter((k) => k !== 'settings' && !k.startsWith('grand') && k !== 'newStockAll' && k !== 'nsAcct'),
  staff: ['enquiry', 'estimate', 'approve', 'advance', 'confirm', 'production', 'receive', 'finalprice', 'ready', 'close'],
};
const DEF_SETTINGS: any = {
  shop: 'Yamie Fine Jewellery', shopPhone: '+91 87141 22750', gstin: '32AACFY4685K1ZR',
  shopAddr: '63/322Aa Ground Level, Grand Business Center, K K Road, Kadavanthra, Ernakulam, Kerala 682020',
  rates: { k22: 0, k18: 0, k14: 0, k9: 0, pt: 0, ag: 0, at: 0, by: '', src: '', kioskAt: '' },
  kioskAuto: true, kioskUrl: 'https://grandjewellers.com/api/kiosk-rates',
  gst: 3, minAdv: 20, roundTo: 50, finalRoundTo: 100, gems: null, lists: null, mkRules: [], diaRates: null, mkShow: 'type', verifyPay: true, huidRate: 80, shipRates: [{ name: 'Courier (Kerala)', rate: 150 }, { name: 'Courier (rest of India)', rate: 300 }, { name: 'India Post (insured)', rate: 400 }], shopPhone2: '', shopLandline: '', woPhone: '', rem: {}, reviewDesks: [{ name: 'Owner / Admin', users: [] }, { name: 'Design desk', users: [] }], reviewTopics: ['Pricing', 'Making charge', 'Design style', 'Stones', 'Size / weight', 'Other'], mkOnStone: false, leadDays: 20, qcBuffer: 2, weeklyOff: [0], holidays: [],
  specialCust: [], estValid: 7, validCount: 'cal', estExpired: 'block', finalValid: 0, roundMode: 'up', finalRoundMode: 'up', advRound: 1, tol: 2, discLimit: 0, karatRef: { k22: 32.6, k18: 28.4, k14: 24.3, k9: 18.7 },
  approveDays: 2, etdWarnDays: 2, collectDays: 7, autoLock: 20,
  priceCheckUrl: 'https://yamie-price-check.netlify.app', repairUrl: 'https://yamie-repair-desk.netlify.app',
};

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization, x-shop-key', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' };
const J = (data: any, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const err = (msg: string, status = 400, extra: any = {}) => J({ error: msg, ...extra }, status);
const store = () => teamStore('yamie-order');
const rid = () => crypto.randomBytes(5).toString('hex');
const now = () => Date.now();
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
class HttpError extends Error { status: number; extra: any; constructor(m: string, s: number, extra: any = {}) { super(m); this.status = s; this.extra = extra; } }

// ---------- auth (same scheme as Repair Desk) ----------
async function secret(s: any) {
  const env = Netlify.env.get('APP_SECRET');
  if (env) return env;
  let v = await s.get('meta/secret');
  if (!v) { await s.set('meta/secret', crypto.randomBytes(32).toString('hex'), { onlyIfNew: true }); v = await s.get('meta/secret'); }
  return v as string;
}
const hashPin = (pin: string, salt: string) => crypto.pbkdf2Sync(String(pin), salt, 20000, 32, 'sha256').toString('hex');
async function sign(s: any, payload: any) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', await secret(s)).update(body).digest('base64url');
}
async function verify(s: any, tok: string | null) {
  if (!tok) return null;
  const [body, sig] = tok.split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', await secret(s)).update(body).digest('base64url');
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  return p.exp < now() ? null : p;
}

// ---------- config ----------
async function getUsers(s: any): Promise<any[]> {
  let u = await s.get('cfg/users', { type: 'json' });
  if (!u) {
    const salt = rid();
    const pin = Netlify.env.get('ADMIN_PIN') || '1986';
    await s.setJSON('cfg/users', { users: [{ id: 'admin', name: 'Admin', role: 'admin', phone: '', salt, pinHash: hashPin(pin, salt), active: true, mustChange: true, created: now() }] }, { onlyIfNew: true });
    u = await s.get('cfg/users', { type: 'json' });
  }
  return u.users;
}
const pubUser = (u: any) => ({ id: u.id, name: u.name, role: u.role, phone: u.phone || '', active: u.active !== false, mustChange: !!u.mustChange });
async function getSettings(s: any) {
  const st = (await s.get('cfg/settings', { type: 'json' })) || {};
  return { ...DEF_SETTINGS, ...st, rates: { ...DEF_SETTINGS.rates, ...(st.rates || {}) }, karatRef: { ...DEF_SETTINGS.karatRef, ...(st.karatRef || {}) } };
}
async function getCfg(s: any) {
  const [users, vendors, settings, rp, cfgv] = await Promise.all([
    getUsers(s), s.get('cfg/vendors', { type: 'json' }), getSettings(s), s.get('cfg/roleperms', { type: 'json' }), s.get('meta/cfgv'),
  ]);
  return { users: users.map(pubUser), vendors: vendors || [], settings, rolePerms: rp || DEF_ROLE_PERMS, cfgv: cfgv || '0' };
}
const bumpCfg = (s: any) => s.set('meta/cfgv', String(now()) + rid());

// ---------- document numbers ----------
async function nextNo(s: any, p: 'EST' | 'YOR') {
  const yr = new Date(now() + 5.5 * 36e5).getUTCFullYear();   // India year
  const k = `${p}-${yr}`;
  let n = +((await s.get(`seqhint/${k}`)) || 0);
  for (let i = 0; i < 500; i++) {
    n++;
    const r = await s.setJSON(`seq/${k}/${n}`, { at: now() }, { onlyIfNew: true });
    if (r?.modified !== false) { await s.set(`seqhint/${k}`, String(n)); return `${k}-${String(n).padStart(4, '0')}`; }
  }
  throw new HttpError('Could not allocate a document number', 500);
}

// ---------- working days (India time) ----------
function istDate(t: number) { return new Date(t + 5.5 * 36e5).toISOString().slice(0, 10); }
function addWorkDays(fromYmd: string, n: number, st: any) {
  const off: number[] = Array.isArray(st.weeklyOff) ? st.weeklyOff : [0];
  const hol = new Set<string>(Array.isArray(st.holidays) ? st.holidays : []);
  if (off.length >= 7) return fromYmd;
  const d = new Date(fromYmd + 'T00:00:00Z');
  let left = Math.max(0, Math.round(n));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const y = d.toISOString().slice(0, 10);
    if (!off.includes(d.getUTCDay()) && !hol.has(y)) left--;
  }
  return d.toISOString().slice(0, 10);
}

// ---------- gold rates from the Grand Jewellers kiosk ----------
// Same feed the Grand / Yamie Price Check uses (/api/rates there). Fields: r22 r18 r14 r9 platinum silver updated_at.
const KIOSK_MAP: Record<string, string> = { r22: 'k22', r18: 'k18', r14: 'k14', r9: 'k9', platinum: 'pt', silver: 'ag' };
async function readKiosk(url: string) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { headers: { accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) throw new HttpError(`Kiosk answered ${r.status}`, 502);
    const j: any = await r.json();
    const rates: any = {};
    for (const [k, v] of Object.entries(KIOSK_MAP)) { const n = Number(j[k]); if (Number.isFinite(n) && n > 0) rates[v] = n; }
    if (!Object.keys(rates).length) throw new HttpError('The kiosk has no rates right now', 502);
    return { rates, updated: typeof j.updated_at === 'string' ? j.updated_at : '' };
  } catch (e: any) { throw e instanceof HttpError ? e : new HttpError('Kiosk rates are unavailable right now', 502); }
  finally { clearTimeout(t); }
}
/** Apply kiosk rates. Automatic runs skip a day on which someone typed rates by hand. Returns true if rates changed. */
async function applyKiosk(s: any, who: string, auto: boolean) {
  const st = await getSettings(s);
  // Rates typed by hand today are kept, unless the kiosk is updated after them (e.g. a Yamie SOP rate update).
  const manualToday = st.rates.src === 'manual' && istDate(num(st.rates.at)) === istDate(now());
  if (auto) {
    if (!st.kioskAuto) return false;
    const last = +((await s.get('meta/kioskCheck')) || 0);
    if (now() - last < 10 * 60000) return false;
    await s.set('meta/kioskCheck', String(now()));
  }
  const k = await readKiosk(st.kioskUrl || DEF_SETTINGS.kioskUrl);
  if (auto && manualToday && !(Date.parse(k.updated) > num(st.rates.at))) return false;
  const merged = { ...st.rates, ...k.rates };
  const same = ['k22', 'k18', 'k14', 'k9', 'pt', 'ag'].every((x) => num(merged[x]) === num(st.rates[x]));
  if (same && st.rates.src === 'kiosk') { if (!auto) { st.rates.checkedAt = now(); } return false; }
  st.rates = { ...merged, at: now(), by: who, src: 'kiosk', kioskAt: k.updated };
  await s.setJSON('cfg/settings', st);
  await bumpCfg(s);
  return true;
}

// ---------- order rules ----------
// status → status : permission needed. Anything else is an admin override.
const FLOW: Record<string, Record<string, string>> = {
  enquiry: { estimate: 'estimate', hold: 'enquiry', lost: 'enquiry' },
  estimate: { estimate: 'estimate', enquiry: 'enquiry', approved: 'approve', hold: 'enquiry', lost: 'enquiry' },
  approved: { confirmed: 'confirm', enquiry: 'enquiry', hold: 'enquiry', lost: 'enquiry' },
  confirmed: { vendor: 'vendor', hold: 'cancel', lost: 'cancel' },
  vendor: { vendor: 'vendor', production: 'production', hold: 'cancel', lost: 'cancel' },
  production: { received: 'receive', hold: 'cancel', lost: 'cancel' },
  received: { qc_ok: 'qc', qc_fail: 'qc' },
  qc_fail: { rework: 'production' },
  rework: { received: 'receive' },
  qc_ok: { final: 'finalprice' },
  final: { final: 'finalprice', final_ok: 'approvefinal' },
  final_ok: { ready: 'ready', final: 'finalprice' },
  ready: { closed: 'close' },
};
const num = (v: any) => (Number.isFinite(+v) ? +v : 0);
const lastOf = (a: any) => (Array.isArray(a) && a.length ? a[a.length - 1] : null);
const verifiedNet = (o: any, kind?: string) => (o.pays || []).filter((p: any) => p.ok && (!kind || p.kind === kind))
  .reduce((t: number, p: any) => t + (p.kind === 'refund' ? -num(p.amt) : num(p.amt)), 0);
const minAdvance = (est: any, st: any) => { const r = num(st.advRound) || 1; return Math.ceil(Math.ceil(num(est?.total) * num(st.minAdv) / 100) / r) * r; };
/** Last valid date: N calendar or working days from today (0 = today only). */
const validTill = (n: any, st: any) => (st.validCount === 'work' ? addWorkDays(istDate(now()), num(n), st) : istDate(now() + num(n) * 864e5));

/** Special (trusted) customers, kept by admin in Settings — phone digits, Indian numbers as 10 digits. */
const phoneKey = (p: any) => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = d.slice(1); return d; };
const isSpecial = (st: any, phone: any) => { const k = phoneKey(phone); return !!k && (st.specialCust || []).some((c: any) => phoneKey(c.phone) === k); };

/** CZ → diamond conversions on the stones: the server works the figures out again and stamps time and staff when one is new or changed.
 *  A final price keeps the order's estimate next to the actual weight. Orders without conversions are untouched. */
function czStamp(o: any, old: any, me: any) {
  const was = new Map<string, any>();
  for (const it of old?.items || []) for (const s of it.stones || []) if (s?.cz?.id) was.set(s.cz.id, s.cz);
  const now1 = new Map<string, any>(), seen = new Set<string>();
  for (const it of o.items || []) for (const s of it.stones || []) {
    if (!s?.cz) continue;
    if (!['diamond', 'labgrown'].includes(s.type)) { delete s.cz; delete s.act; continue; }
    let r: any;
    try { r = czRecord({ ...s.cz, type: s.type, n: s.pcs, rate: (s.unit || 'ct') === 'ct' ? s.rate : '', grp: s.grp }); } catch (e: any) { throw new HttpError(`${s.grp || 'Converted diamond'}: ${e.message}`, 400); }
    if (!r.id || seen.has(r.id)) r.id = 'cz' + rid();   // a duplicated item gets its own conversion ids
    seen.add(r.id);
    const p = was.get(r.id), same = p && czKey(p) === czKey(r);
    if (s.cz.orig) r.orig = s.cz.orig;
    Object.assign(r, same ? { at: p.at, by: p.by, byId: p.byId } : { at: now(), by: me.name, byId: me.id });
    s.cz = r; now1.set(r.id, r);
  }
  const f = lastOf(o.finals), fo = lastOf(old?.finals);
  if (f && !(fo && fo.v === f.v)) for (const it of f.items || []) for (const s of it.stones || []) {
    if (!s?.cz) continue;
    if (now1.has(s.cz.id)) s.cz = now1.get(s.cz.id);
    if (s.act) { const n = czNum(s.act.ct, 6); if (!(num(n.v) > 0)) throw new HttpError('Actual diamond weight: enter a valid number', 400); s.act = { ct: n.v, at: num(s.act.at) || now(), by: String(s.act.by || me.name).slice(0, 60) }; }
  }
}
const czNoActual = (f: any) => (f?.items || []).some((it: any) => (it.stones || []).some((s: any) => s?.cz && !(num(s.act?.ct) > 0)));

function checkOrder(o: any, old: any, me: any, can: (p: string) => boolean, st: any, notes: string[]) {
  const need = (p: string, what: string) => { if (!can(p)) throw new HttpError(`Your role cannot ${what}`, 403); };
  const from = old?.status || 'new', to = o.status;
  const est = lastOf(o.ests);

  // --- status change permission ---
  if (old && from !== to) {
    let perm = FLOW[from]?.[to];
    if (from === 'hold' && to === old.outcome?.prev) perm = old.ono ? 'cancel' : 'enquiry';
    if (!perm) {
      if (me.role !== 'admin') throw new HttpError(`Cannot move from "${from}" to "${to}"`, 403);
      notes.push(`Admin override: ${from} → ${to}`);
    } else need(perm, `move this order to "${to}"`);
  }

  // --- payments: new ones need "advance"; verifying needs "verify"; edits/removals are admin only ---
  const oldPays = new Map<string, any>((old?.pays || []).map((p: any) => [p.id, p]));
  for (const p of o.pays || []) {
    const was = oldPays.get(p.id);
    if (!was) {
      need('advance', 'record payments');
      if (!(num(p.amt) > 0)) throw new HttpError('Payment amount must be more than zero', 400);
      if (p.ref && (o.pays || []).some((q: any) => q !== p && q.kind === p.kind && q.ref && String(q.ref).toLowerCase() === String(p.ref).toLowerCase())) throw new HttpError(`A payment with reference "${p.ref}" is already recorded`, 400);
      p.by = me.name; p.at = now();
      if (st.verifyPay === false) p.ok = { by: me.name, at: now(), auto: true };
      else if (p.ok) { if (can('verify')) p.ok = { by: me.name, at: now() }; else p.ok = null; }
      continue;
    }
    if (!was.ok && p.ok) { need('verify', 'verify payments'); p.ok = { by: me.name, at: now() }; }
    else if (was.ok && p.ok) p.ok = was.ok;
    const key = (x: any) => JSON.stringify([x.kind, num(x.amt), x.mode || '', x.ref || '', x.by || '', x.at || 0]);
    if (key(was) !== key(p) || (was.ok && !p.ok)) { if (me.role !== 'admin') throw new HttpError('Only an admin can change a recorded payment', 403); notes.push('Admin edited a payment'); }
    oldPays.delete(p.id);
  }
  if (oldPays.size && me.role !== 'admin') throw new HttpError('Only an admin can remove a payment', 403);

  // --- customer OK on the final price: stamped by the server ---
  const lf = lastOf(o.finals), lfOld = lastOf(old?.finals);
  if (lf && lf.cust && !(lfOld && lfOld.v === lf.v && lfOld.cust)) {
    need('finalprice', 'record the customer\'s OK');
    lf.cust = { ev: String(lf.cust.ev || '').slice(0, 300), at: now(), by: me.name };
  }

  // --- restricted vendor cost ---
  if (o.vendor && !can('viewcost')) o.vendor.cost = old?.vendor?.cost ?? null;

  // --- discount approval ---
  if (num(o.disc) !== num(old?.disc) || num(lastOf(o.ests)?.mkSave) !== num(lastOf(old?.ests || [])?.mkSave)) o.discOk = null;
  if (o.discOk && !old?.discOk) { need('discount', 'approve discounts'); o.discOk = { by: me.name, at: now() }; }

  // --- confirm without advance: special customer + staff permission to ask + admin approval ---
  {
    const na = o.noAdv || null, ona = old?.noAdv || null;
    if (JSON.stringify(na) !== JSON.stringify(ona)) {
      if (!na) { if (me.role !== 'admin' && !can('noadvance')) o.noAdv = ona; else notes.push('Request to confirm without advance withdrawn'); }
      else {
        const fresh = !!(na.req && (!ona || !ona.req || ona.req.at !== na.req.at));
        if (fresh) {
          need('noadvance', 'ask to confirm an order without advance');
          if (!isSpecial(st, o.cust?.phone)) throw new HttpError('Only a special customer can be confirmed without advance. An admin marks special customers.', 400);
          na.req = { by: me.name, at: now(), reason: String(na.req.reason || '').slice(0, 300), v: est?.v || 0 }; na.ok = me.role === 'admin' && na.ok ? { at: -1 } : null; na.rej = null;
          notes.push(`Asked to confirm without advance: ${na.req.reason}`);
        } else if (ona) na.req = ona.req;
        if (na.ok && !(ona && ona.ok && ona.ok.at === na.ok.at)) {
          if (me.role !== 'admin') throw new HttpError('Only an admin can approve an order without advance', 403);
          if (!na.req) throw new HttpError('There is no request to approve', 400);
          na.ok = { by: me.name, at: now(), v: est?.v || 0 }; na.rej = null; notes.push('Admin approved confirming without advance');
        } else if (!fresh && !na.ok && ona?.ok && me.role !== 'admin') na.ok = ona.ok;
        if (na.rej && !(ona && ona.rej && ona.rej.at === na.rej.at)) {
          if (me.role !== 'admin') throw new HttpError('Only an admin can reject this request', 403);
          na.rej = { by: me.name, at: now(), why: String(na.rej.why || '').slice(0, 200) }; na.ok = null; notes.push('Admin rejected confirming without advance' + (na.rej.why ? ': ' + na.rej.why : ''));
        }
      }
    }
  }

  // --- validity dates: only an admin (or Settings permission) can extend them ---
  for (const [arr, lbl] of [['ests', 'Estimate'], ['finals', 'Final price']] as const) {
    const a = lastOf((o as any)[arr]), b = lastOf((old as any)?.[arr] || []);
    if (a && b && a.v === b.v && (a.valid || '') !== (b.valid || '')) {
      if (me.role !== 'admin' && !can('settings')) a.valid = b.valid;
      else notes.push(`${lbl} validity ${b.valid || 'none'} → ${a.valid || 'none'} (by ${me.name})`);
    }
  }

  // --- ETD moved: keep the customer promise realistic ---
  if (o.vendor?.etd && old?.vendor?.etd && o.vendor.etd !== old.vendor.etd && o.promise) {
    const needBy = addWorkDays(o.vendor.etd, num(st.qcBuffer), st);
    if (needBy > o.promise) { notes.push(`ETD ${old.vendor.etd} → ${o.vendor.etd}: promised delivery moved ${o.promise} → ${needBy} (by ${me.name}) — update the customer`); o.promise = needBy; }
  }

  // re-entering the same status counts for a new estimate version / final price version / vendor change
  const again = old && from === to && (
    (to === 'estimate' && est?.v !== lastOf(old.ests)?.v) ||
    (to === 'final' && (o.finals || []).length !== (old.finals || []).length) ||
    (to === 'vendor' && JSON.stringify(o.vendor || {}) !== JSON.stringify(old.vendor || {})));
  if (old && from === to && !again) return;   // no status change: nothing more to check

  // --- rules for the status being entered ---
  if (to === 'estimate') {
    if (!(o.items || []).length) throw new HttpError('Add at least one item', 400);
    (o.items || []).forEach((it: any, i: number) => {
      if (!String(it.product || '').trim()) throw new HttpError(`Item ${i + 1}: product is required`, 400);
      if (!(num(it.wt) > 0)) throw new HttpError(`Item ${i + 1}: approximate weight is required`, 400);
    });
    if (!est || !(num(est.total) > 0)) throw new HttpError('Estimate total missing', 400);
    const sub = num(est.sub);
    const dv = num(est.disc) + num(est.mkSave), full = sub + num(est.mkSave);
    if (dv > 0 && !o.discOk && !can('discount') && full > 0 && (dv * 100) / full > num(st.discLimit)) throw new HttpError('This discount needs manager approval', 403);
    est.at = now(); est.by = me.name; est.valid = validTill(st.estValid, st);
  }
  if (to === 'approved') {
    if (!o.approval || o.approval.v !== est?.v || !String(o.approval.ev || '').trim()) throw new HttpError('Record the customer approval for the latest estimate', 400);
    if (est?.valid && istDate(now()) > est.valid) {
      const how = st.estExpired || 'block';
      if (how === 'block' || (how === 'manager' && me.role !== 'admin' && !can('discount'))) throw new HttpError(`Estimate expired on ${est.valid}. ${how === 'manager' ? 'A manager can approve it, or i' : 'I'}ssue it again at today's rates.`, 400);
      notes.push(`Approved after the estimate expired on ${est.valid} (by ${me.name})`);
    }
    o.approval.at = now(); o.approval.by = me.name;
  }
  if (to === 'confirmed') {
    if (!o.approval || o.approval.v !== est?.v) throw new HttpError('Customer approval is missing for the latest estimate', 400);
    const adv = verifiedNet(o, 'advance'), min = minAdvance(est, st);
    const na = o.noAdv, waived = !!(na && na.ok && num(na.ok.v) === num(est?.v) && isSpecial(st, o.cust?.phone));
    if (adv < min && !waived) throw new HttpError(`Verified advance ₹${adv.toLocaleString('en-IN')} is below the minimum ₹${min.toLocaleString('en-IN')} (${st.minAdv}%)${na && na.ok ? '. The admin approval is for an older estimate — ask again.' : ''}`, 400);
    if (adv < min) { o.noAdvUsed = { by: na.ok.by, at: now(), adv }; notes.push(`Confirmed without the minimum advance (special customer, approved by ${na.ok.by})`); }
    if (o.lock === 'full') {
      const need2 = Math.ceil(num(est.metal));
      if (adv < need2) throw new HttpError(`Rate lock needs a verified advance of ₹${need2.toLocaleString('en-IN')} (metal value)`, 400);
    } else o.lock = 'none';
    o.lockRates = est.rates;
    o.confirmedAt = now(); o.confirmedBy = me.name;
    o.promise = addWorkDays(istDate(now()), num(st.leadDays) || 20, st);
  }
  if (to === 'vendor') {
    if (!o.vendor?.name || !o.vendor?.etd) throw new HttpError('Choose the vendor and ETD', 400);
    const needBy = addWorkDays(o.vendor.etd, num(st.qcBuffer), st);
    if (o.promise && needBy > o.promise) { notes.push(`Promised delivery moved ${o.promise} → ${needBy} (ETD ${o.vendor.etd}, approved by ${me.name})`); o.promise = needBy; }
  }
  if (to === 'received') {
    const r = lastOf(o.recv);
    if (!r || (o.items || []).some((it: any) => !(num(r.wts?.[it.id]) > 0))) throw new HttpError('Enter the actual net weight of every item', 400);
    r.at = now(); r.by = me.name;
  }
  if (to === 'qc_ok' || to === 'qc_fail') {
    const q = lastOf(o.qc);
    if (!q) throw new HttpError('QC record missing', 400);
    if (to === 'qc_ok' && (!q.ok || Object.values(q.checks || {}).some((v) => !v) || !Object.keys(q.checks || {}).length)) throw new HttpError('Every QC check must pass before approval', 400);
    if (to === 'qc_fail' && !String(q.note || '').trim()) throw new HttpError('Give the QC rejection reason', 400);
    q.at = now(); q.by = me.name;
  }
  if (to === 'final') {
    const f = lastOf(o.finals);
    if (!f || !(num(f.total) > 0)) throw new HttpError('Final price missing', 400);
    f.at = now(); f.by = me.name; f.ok = null;
  }
  if (to === 'final_ok') {
    const f = lastOf(o.finals);
    if (!f) throw new HttpError('Final price missing', 400);
    if (czNoActual(f)) throw new HttpError('Enter the actual diamond weight in the final price before approving it', 400);
    f.ok = { by: me.name, at: now() };
    f.valid = num(st.finalValid) > 0 ? validTill(st.finalValid, st) : '';
  }
  if (to === 'ready') {
    if (!lastOf(o.qc)?.ok) throw new HttpError('QC approval is required before the order is ready', 400);
    if (!lastOf(o.finals)?.ok) throw new HttpError('Final price is not approved', 400);
    o.readyAt = now();
  }
  if (to === 'closed') {
    const gaps: string[] = [];
    if (!o.inv?.no) gaps.push('ERP invoice not linked');
    const bal = num(o.inv?.amt) - verifiedNet(o);
    if (bal > 1) gaps.push(`balance ₹${Math.round(bal).toLocaleString('en-IN')} not received/verified`);
    if ((o.pays || []).some((p: any) => !p.ok)) gaps.push('unverified payments');
    if (!String(o.handover?.to || '').trim()) gaps.push('handover recipient missing');
    if (gaps.length) {
      const ex = String(o.handover?.exception || '').trim();
      if (!ex || !(me.role === 'admin' || can('cancel'))) throw new HttpError('Cannot close: ' + gaps.join('; '), 400);
      notes.push(`Closed by exception (${me.name}): ${ex} — ${gaps.join('; ')}`);
    }
    o.handover = { ...(o.handover || {}), at: now(), by: me.name };
  }
  if (to === 'hold' || to === 'lost') {
    if (!String(o.outcome?.reason || '').trim()) throw new HttpError('A reason is required', 400);
    o.outcome.prev = from; o.outcome.at = now(); o.outcome.by = me.name;
  }
}

async function allocNumbers(s: any, o: any, old: any) {
  const est = lastOf(o.ests);
  if (o.status === 'estimate' && est && (!old || old.status !== 'estimate' || est.v !== lastOf(old.ests)?.v)) {
    if (!o.estNo) o.estNo = await nextNo(s, 'EST');
    est.no = o.estNo;
  }
  if (o.status === 'confirmed' && !o.ono) o.ono = await nextNo(s, 'YOR');
}

// ---------- orders ----------
async function logChange(s: any, id: string, del = false) {
  const t = now();
  await s.setJSON(`chg/${day(t)}/${String(t).padStart(13, '0')}-${rid()}`, { id, del, t });
}
async function allOrders(s: any) {
  const { blobs } = await s.list({ prefix: 'orders/' });
  const out = await Promise.all(blobs.map((b: any) => s.get(b.key, { type: 'json' })));
  return out.filter(Boolean);
}
async function changesSince(s: any, since: number) {
  const ids = new Map<string, boolean>();
  const from = since - 10000;
  for (let t = Date.parse(day(from)); t <= now(); t += 864e5) {
    const { blobs } = await s.list({ prefix: `chg/${day(t)}/` });
    for (const b of blobs) {
      const ts = +b.key.split('/')[2].split('-')[0];
      if (ts >= from) ids.set(b.key, true);
    }
  }
  const recs = await Promise.all([...ids.keys()].map((k) => s.get(k, { type: 'json' })));
  const touched = [...new Set(recs.filter(Boolean).map((r: any) => r.id))];
  const orders: any[] = []; const deleted: string[] = [];
  await Promise.all(touched.map(async (id) => { const j = await s.get(`orders/${id}`, { type: 'json' }); if (j) orders.push(j); else deleted.push(id); }));
  return { orders, deleted };
}
function cleanOrder(o: any) {
  for (const it of o.items || []) for (const p of it.photos || []) if (typeof p === 'string' && p.startsWith('data:')) throw new HttpError('A photo was not uploaded', 400);
  if (!Array.isArray(o.log)) o.log = [];
  if (o.log.length > 400) o.log = o.log.slice(-400);
  return o;
}
const stripVendorPhones = (cfg: any) => ({ ...cfg, vendors: (cfg.vendors || []).map((v: any) => ({ ...v, phone: '' })) });
const hideCost = (o: any) => (o?.vendor && 'cost' in o.vendor ? { ...o, vendor: { ...o.vendor, cost: null } } : o);

// ---------- link to Yamie Price Check (design numbers & photos) ----------
// Reads the Price Check shared database with its shop key (env PC_SHOP_KEY; site PC_URL).
const PC_FIELDS = ['key', 'barcode', 'label', 'item', 'category', 'carat', 'gw', 'nw', 'sw', 'dw', 'dq', 'sa', 'pname', 'design', 'model', 'size', 'mcol', 'scol', 'stype', 'stoneName', 'supplier', 'location', 'mk', 'mkType', 'huidNo'];
const normK = (v: any) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function pcGet(op: string, extra = '') {
  const key = Netlify.env.get('PC_SHOP_KEY');
  if (!key) throw new HttpError('Link to Price Check is not set up: add PC_SHOP_KEY (the Yamie Price Check shop key) in Netlify', 503);
  const base = (Netlify.env.get('PC_URL') || 'https://yamie-price-check.netlify.app').replace(/\/$/, '');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(`${base}/api/sync?op=${op}${extra}`, { headers: { 'x-shop-key': key }, signal: ctl.signal });
    if (r.status === 401) throw new HttpError('Price Check refused the shop key (check PC_SHOP_KEY)', 502);
    if (!r.ok) throw new HttpError(`Price Check answered ${r.status}`, 502);
    return await r.json();
  } catch (e: any) { throw e instanceof HttpError ? e : new HttpError('Price Check is not reachable right now', 502); }
  finally { clearTimeout(t); }
}
async function pcLoad(s: any) {
  let c: any = await s.get('pc/cache', { type: 'json' });
  if (c && now() - c.chk < 10 * 60000) return c;
  const meta: any = await pcGet('meta');
  const v = { stock: meta.stock || 0, imgs: meta.imgs || 0, pattrs: meta.pattrs || 0, pnames: meta.pnames || 0 };
  c = c || { v: {}, rows: [], idx: {}, n: {}, attrs: {}, names: {} };
  if (c.v.stock !== v.stock || !c.rows.length || c.fv !== 3) {
    c.fv = 3;
    const d: any = await pcGet('stock');
    c.rows = (d.rows || []).map((r: any) => { const o: any = {}; for (const f of PC_FIELDS) if (r[f] != null && r[f] !== '') o[f] = r[f]; return o; });
  }
  if (c.v.imgs !== v.imgs) { const d: any = await pcGet('imgidx'); c.idx = d.idx || {}; c.n = d.n || {}; }
  if (c.v.pattrs !== v.pattrs) { const d: any = await pcGet('pattrs'); c.attrs = d.map || {}; }
  if (c.v.pnames !== v.pnames) { const d: any = await pcGet('pnames'); c.names = d.map || {}; }
  c.v = v; c.chk = now(); c.at = now();
  await s.setJSON('pc/cache', c);
  return c;
}
/** Grand order status from its items and receipts. */
function gStatusOf(o: any) {
  const pend = (o.lines || []).reduce((t: number, l: any) => t + Math.max(0, num(l.qty) - num(l.rq)), 0);
  const bs = (o.batches || []).filter((b: any) => b.stage !== 'failed');
  if (!bs.length) return pend < (o.lines || []).reduce((t: number, l: any) => t + num(l.qty), 0) ? 'partial' : 'sent';
  if (!pend && bs.every((b: any) => b.stage === 'sent')) return 'closed';
  return pend ? 'partial' : 'received';
}
const pcImgCount = (c: any, k: string) => (c.idx && c.idx[k] ? Math.max(1, num(c.n && c.n[k]) || 1) : 0);
async function pcFind(s: any, q: string) {
  const c = await pcLoad(s), nq = normK(q);
  if (nq.length < 2) return { at: c.at, rows: [] };
  const score = (r: any) => {
    const ks = [r.key, r.barcode, r.label, r.design, r.model].map(normK);
    if (ks.includes(nq)) return 3;
    if (ks.some((k) => k.startsWith(nq))) return 2;
    if (ks.some((k) => k.includes(nq))) return 1;
    return 0;
  };
  const hits = c.rows.map((r: any) => [score(r), r]).filter((x: any) => x[0] > 0).sort((a: any, b: any) => b[0] - a[0]).slice(0, 10).map((x: any) => x[1]);
  const rows = hits.map((r: any) => {
    const k = normK(r.key);
    return { ...r, label: r.label || r.barcode || r.key, name: c.names[k] || r.pname || '', attrs: { ...(c.attrs[k] || {}), size: r.size, mc: r.mcol }, imgs: pcImgCount(c, k) };
  });
  await Promise.all(rows.slice(0, 4).filter((r: any) => r.imgs).map(async (r: any) => { try { r.thumb = (await pcGet('img', `&k=${encodeURIComponent(normK(r.key))}&i=1`)).img || ''; } catch (e) { /* no thumb */ } }));
  return { at: c.at, rows };
}
// Browse list of designs in Price Check stock (grouped by design / label), for the design search pop-up.
const pcPur = (c: any) => { const x = String(c || '').toUpperCase(); if (/PT|PLAT|950/.test(x)) return 'pt'; if (/925|SIL/.test(x)) return 'ag'; if (/22|916/.test(x)) return '22k'; if (/18|750/.test(x)) return '18k'; if (/14|585/.test(x)) return '14k'; if (/\b9|375/.test(x)) return '9k'; return ''; };
const pcStone = (r: any) => (num(r.dw) > 0 || /DIA|CVD|LAB/i.test(String(r.stype || '') + ' ' + String(r.stoneName || '')) ? 'diamond' : (num(r.sw) > 0 || r.stype || r.stoneName) ? 'colour' : 'plain');
/** Approximate price today (metal at Order Desk rates + VA % + stone value + 3% GST) — for budget filtering only. */
function pcApprox(r: any, rates: any) {
  const p = pcPur(r.carat), rk = p === 'pt' ? 'pt' : p === 'ag' ? 'ag' : p ? 'k' + p.replace('k', '') : '';
  const rate = num(rates && rates[rk]); if (!rate) return 0;
  const w = num(r.nw) || num(r.gw), metal = w * rate;
  const mk = String(r.mkType || '').toLowerCase().startsWith('pg') ? num(r.mk) * w : metal * num(r.mk) / 100;
  return Math.round((metal + mk + num(r.sa)) * 1.03);
}
const pcTxt = (v: any) => String(v == null ? '' : v).trim();
async function pcList(s: any, q: string, cat: string, off: number, fl: any = {}) {
  const c = await pcLoad(s), nq = normK(q), nc = String(cat || '').toLowerCase();
  const st = await getSettings(s), rates = st.rates || {};
  const groups = new Map<string, any>();
  for (const r of c.rows) {
    const g = normK(r.design || r.label || r.key); if (!g) continue;
    const x = groups.get(g); if (x) { x.n++; continue; }
    groups.set(g, { r, n: 1, price: pcApprox(r, rates) });
  }
  const cats = new Map<string, number>();
  for (const { r } of groups.values()) { const k = String(r.category || r.item || 'Other').trim() || 'Other'; cats.set(k, (cats.get(k) || 0) + 1); }
  const text = (r: any, k: string) => [r.key, r.barcode, r.label, r.design, r.model, r.item, r.category, r.pname, c.names[k]].map((v) => String(v || '')).join(' ').toUpperCase();
  const eq = (a: any, b: any) => pcTxt(a).toLowerCase() === pcTxt(b).toLowerCase();
  const ok1 = (v: any) => v && v !== '0';
  const pass = (g: any, skip = '') => {
    const r = g.r;
    if (nc && String(r.category || r.item || 'Other').trim().toLowerCase() !== nc) return false;
    if (fl.pur && pcPur(r.carat) !== fl.pur) return false;
    const w = num(r.nw) || num(r.gw);
    if (num(fl.wmin) && w < num(fl.wmin)) return false;
    if (num(fl.wmax) && w > num(fl.wmax)) return false;
    if (num(fl.dmin) && num(r.dw) < num(fl.dmin)) return false;
    if (num(fl.dmax) && num(r.dw) > num(fl.dmax)) return false;
    if (num(fl.pmin) && g.price < num(fl.pmin)) return false;
    if (num(fl.pmax) && (!g.price || g.price > num(fl.pmax))) return false;
    if (fl.st && pcStone(r) !== fl.st) return false;
    if (skip !== 'item' && fl.item && !eq(r.item, fl.item)) return false;
    if (skip !== 'mcol' && fl.mcol && !eq(r.mcol, fl.mcol)) return false;
    if (skip !== 'scol' && fl.scol && !eq(r.scol || r.stoneName, fl.scol)) return false;
    if (skip !== 'size' && fl.size && !eq(r.size, fl.size)) return false;
    if (skip !== 'sup' && fl.sup && !eq(r.supplier, fl.sup)) return false;
    if (skip !== 'loc' && fl.loc && !eq(r.location, fl.loc)) return false;
    if (ok1(fl.model) && !pcTxt(r.model)) return false;
    if (ok1(fl.huid) && !pcTxt(r.huidNo)) return false;
    if (ok1(fl.ph) && fl.ph !== 'false' && !pcImgCount(c, normK(r.key))) return false;
    if (!nq) return true;
    const k = normK(r.key), t = text(r, k);
    return String(q).toUpperCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w) || normK(t).includes(normK(w)));
  };
  const all = [...groups.values()];
  const list = all.filter((g) => pass(g));
  // choice lists for the drop-downs, each counted with the other filters applied
  const facet = (key: string, get: (r: any) => any) => {
    const m = new Map<string, number>();
    for (const g of all) { if (!pass(g, key)) continue; const v = pcTxt(get(g.r)); if (v) m.set(v, (m.get(v) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([name, n]) => ({ name, n }));
  };
  const facets = { item: facet('item', (r) => r.item), mcol: facet('mcol', (r) => r.mcol), scol: facet('scol', (r) => r.scol || r.stoneName), size: facet('size', (r) => r.size), sup: facet('sup', (r) => r.supplier), loc: facet('loc', (r) => r.location) };
  const wOf = (x: any) => num(x.r.nw) || num(x.r.gw);
  const byLbl = (a: any, b: any) => String(a.r.design || a.r.label || '').localeCompare(String(b.r.design || b.r.label || ''), 'en', { numeric: true });
  const sorts: any = {
    wlo: (a: any, b: any) => wOf(a) - wOf(b), whi: (a: any, b: any) => wOf(b) - wOf(a),
    plo: (a: any, b: any) => (a.price || 1e12) - (b.price || 1e12), phi: (a: any, b: any) => b.price - a.price,
    dhi: (a: any, b: any) => num(b.r.dw) - num(a.r.dw), stock: (a: any, b: any) => b.n - a.n || byLbl(a, b), label: byLbl,
  };
  list.sort(sorts[fl.sort] || ((a: any, b: any) => (pcImgCount(c, normK(b.r.key)) ? 1 : 0) - (pcImgCount(c, normK(a.r.key)) ? 1 : 0) || byLbl(a, b)));
  const total = list.length;
  const rows = list.slice(off, off + 30).map(({ r, n, price }: any) => {
    const k = normK(r.key);
    const o: any = { ...r, k, label: r.design || r.label || r.barcode || r.key, name: c.names[k] || r.pname || '', attrs: { ...(c.attrs[k] || {}), size: r.size, mc: r.mcol }, imgs: pcImgCount(c, k), stock: n, price };
    delete o.mk; delete o.mkType; delete o.sa;
    return o;
  });
  return { at: c.at, total, off, rows, cats: [...cats.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })), facets };
}
async function pcPhotos(s: any, q: string) {
  const c = await pcLoad(s), nq = normK(q);
  const row = c.rows.find((r: any) => [r.key, r.barcode, r.label, r.design].map(normK).includes(nq));
  const k = row ? normK(row.key) : nq;
  const done: any = await s.get(`pc/imgmap/${k}`, { type: 'json' });
  const count = pcImgCount(c, k);
  if (done && done.keys && done.keys.length >= count && done.v === c.v.imgs) return { keys: done.keys };
  const keys: string[] = [];
  for (let i = 1; i <= Math.min(6, count); i++) {
    const d: any = await pcGet('img', `&k=${encodeURIComponent(k)}&i=${i}`);
    const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(d.img || '');
    if (!m) continue;
    const id = crypto.randomUUID();
    await s.set(`img/${id}`, Buffer.from(m[2], 'base64'), { metadata: { type: m[1], from: 'pricecheck:' + k, at: now() } });
    keys.push(id);
  }
  await s.setJSON(`pc/imgmap/${k}`, { keys, v: c.v.imgs });
  return { keys };
}

// Build an enquiry from Price Check stock labels (or typed details) sent by the Price Check app.
const PC_CODE_CAT: any = { FRG: 'Ring', RNG: 'Ring', BRS: 'Ring', JWL: 'Ring', STD: 'Earrings', NSP: 'Nose pin', PND: 'Pendant', LKT: 'Pendant', CHN: 'Chain', NLC: 'Necklace', NCL: 'Necklace', BGL: 'Bangle', BRC: 'Bracelet', BCL: 'Bracelet', RST: 'Set', DSS: 'Set', TLY: 'Mangalsutra', MMP: 'Ring', DIA: 'Ring' };
const OD_CATS = ['Ring', 'Earrings', 'Nose pin', 'Pendant', 'Chain', 'Necklace', 'Bangle', 'Bracelet', 'Mangalsutra', 'Set', 'Anklet'];
function pcCat(r: any) {
  const t = `${r.category || ''} ${r.item || ''} ${r.pname || ''}`.toLowerCase();
  const hit = OD_CATS.find((c) => t.includes(c.toLowerCase().replace(/s$/, '')) || (c === 'Earrings' && /stud|earring|jhumk|hoop/.test(t)) || (c === 'Nose pin' && /nose/.test(t)));
  if (hit) return hit;
  const code = String(r.barcode || r.label || r.key || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  return PC_CODE_CAT[code] || 'Other';
}
const clip = (v: any, n: number) => String(v == null ? '' : v).trim().slice(0, n);
async function pcOrder(s: any, b: any) {
  const by = clip(b.by, 60) || 'Price Check';
  const cust = { name: clip(b.cust?.name, 80), phone: clip(b.cust?.phone, 20), src: 'Price Check', notes: clip(b.note, 500) };
  if (!cust.name) throw new HttpError('Customer name is needed', 400);
  const list = (Array.isArray(b.items) ? b.items : []).slice(0, 10);
  if (!list.length) throw new HttpError('No items sent', 400);
  let c: any = null; try { c = await pcLoad(s); } catch (e) { /* use what was sent */ }
  const items: any[] = [];
  for (const x of list) {
    const nk = normK(x.key || x.label);
    const r = (c && c.rows.find((y: any) => normK(y.key) === nk || normK(y.barcode) === nk || normK(y.label) === nk)) || {};
    const k = normK(r.key || nk), at = (c && c.attrs[k]) || {};
    const hasRow = !!r.key, custom = x.design ? x.design === 'custom' : !!b.custom;
    const xcat = OD_CATS.includes(x.cat) ? x.cat : '';
    const it: any = { id: rid().slice(0, 10), cat: hasRow ? pcCat({ ...x, ...r }) : xcat || pcCat(x), product: clip((c && c.names[k]) || r.pname || x.name || r.item || x.item || '', 80), qty: Math.max(1, Math.round(num(x.qty) || 1)),
      design: custom ? 'custom' : 'ours', designNo: clip(r.design || r.label || x.label || r.barcode || r.key, 40), model: clip(r.model || x.modelRef || x.model, 120), details: clip(at.jt || x.details || '', 300), custom: clip(x.custom || (custom ? b.note : ''), 500),
      purity: (['22k', '18k', '14k', '9k', 'pt', 'ag'].includes(x.purity) ? x.purity : '') || pcPur(r.carat || x.carat) || '18k', colour: ['Yellow', 'Rose', 'White', 'Two-tone'].includes(x.colour) ? x.colour : 'Yellow', wt: num(r.nw || x.nw || x.wt) || '', gwt: num(r.gw || x.gw) || '', size: clip(x.size || r.size || at.size, 20), dims: '', spec: {}, stones: [],
      mkMode: 'pct', mk: 14, mkPg: 0, other: 0, vendor: '', prodNotes: '', photos: [], refs: [], rev: 1, pcKey: hasRow ? k : '', pcPrice: num(x.price) || 0 };
    // reference images the customer sent (data URLs from Price Check, already shrunk there)
    for (const d of (Array.isArray(x.refs) ? x.refs : []).slice(0, 4)) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(d || ''));
      if (!m || m[2].length > 2_800_000) continue;
      const id = crypto.randomUUID();
      await s.set(`img/${id}`, Buffer.from(m[2], 'base64'), { metadata: { type: m[1], from: 'pricecheck-ref', at: now() } });
      it.refs.push('img:' + id);
    }
    if (!it.product) it.product = it.cat;
    // CZ → diamond conversions made in Price Check: worked out again here, stamped with the Price Check user
    const czs = (Array.isArray(x.cz) ? x.cz : []).slice(0, 12);
    for (const c of czs) {
      let st1: any;
      try { st1 = czStone({ ...c, id: 'cz' + rid() }, { type: 'synthetic', unit: 'g', wtg: c.unit === 'ct' ? '' : c.wt, ct: c.unit === 'ct' ? c.wt : '', pcs: c.n, rate: '', charge: '', shape: 'Round' }); } catch (e: any) { throw new HttpError('CZ conversion: ' + e.message, 400); }
      Object.assign(st1.cz, { at: now(), by, byId: clip(b.byId, 40), from: 'pricecheck' }); it.stones.push(st1);
    }
    if (num(r.dw) && !czs.length) it.stones.push({ type: 'diamond', shape: 'Round', size: '', ct: r.dw, pcs: r.dq || 1, quality: '', colour: '', unit: 'ct', rate: '', charge: num(r.sa) || '' });
    const mc = String(r.mcol || at.mc || '').toLowerCase(); if (/rose|pink/.test(mc)) it.colour = 'Rose'; else if (/white/.test(mc)) it.colour = 'White'; else if (/two|dual/.test(mc)) it.colour = 'Two-tone';
    if (c && hasRow) { try { it.photos = (await pcPhotos(s, k)).keys.slice(0, 4).map((id: string) => 'img:' + id); } catch (e) { /* no photos */ } }
    items.push(it);
  }
  const o: any = cleanOrder({ cust, items, disc: 0, owner: by, reviews: [] });
  o.id = 'Q' + now().toString(36).toUpperCase() + rid().slice(0, 3).toUpperCase();
  o.status = 'enquiry'; o.createdAt = now(); o.createdBy = by + ' (Price Check)';
  o.pays = []; o.ests = []; o.rev = 1; o.updatedAt = now(); o.updatedBy = by;
  o.fromPc = { by, at: now(), seen: false };
  if (b.help) {
    const st = await getSettings(s), dk = (st.reviewDesks || []).find((d: any) => /design/i.test(d.name)) || (st.reviewDesks || [])[0] || { name: 'Design desk' };
    o.reviews = [{ id: rid().slice(0, 10), desk: dk.name, topics: ['Design style'], item: null, note: clip(b.helpNote || b.note || 'Please help with the design', 500), by, at: now(), ans: null }];
  }
  o.log = [{ t: now(), by, a: 'Sent from Price Check', d: `${items.length} item(s)${b.custom ? ' · customise' : ''}${cust.notes ? ' · ' + cust.notes : ''}` }];
  await s.setJSON(`orders/${o.id}`, o, { onlyIfNew: true });
  await s.setJSON(`pcidx/${o.id}`, { at: now(), by });
  await logChange(s, o.id);
  return o;
}
const ST_LABEL: any = { enquiry: 'Enquiry', estimate: 'Estimate sent', approved: 'Approved · advance due', confirmed: 'Order confirmed', vendor: 'With vendor', production: 'In production', received: 'Received · QC', qc_fail: 'QC rejected', rework: 'Rework', qc_ok: 'QC passed', final: 'Final price', final_ok: 'Final price approved', ready: 'Ready for pickup', closed: 'Delivered', hold: 'On hold', lost: 'Cancelled' };
/** Orders that came from Price Check, newest first, for the Orders section in Price Check. */
async function pcOrders(s: any, by: string) {
  const { blobs } = await s.list({ prefix: 'pcidx/' });
  const ids = blobs.map((b: any) => b.key.slice(6)).sort().reverse().slice(0, 150);
  const out: any[] = [];
  await Promise.all(ids.map(async (id: string) => {
    const o: any = await s.get(`orders/${id}`, { type: 'json' }); if (!o) return;
    if (by && o.fromPc?.by !== by) return;
    const est = lastOf(o.ests), fin = lastOf(o.finals), rv = (o.reviews || []);
    out.push({ id: o.id, ref: o.ono || est?.no || 'Draft', status: o.status, label: ST_LABEL[o.status] || o.status, cust: o.cust?.name || '', phone: o.cust?.phone || '',
      items: (o.items || []).map((it: any) => ({ product: it.product, design: it.design, designNo: it.designNo, model: it.model, purity: it.purity, wt: it.wt })),
      total: fin ? fin.total : est ? est.total : 0, totalKind: fin ? 'final' : est ? 'estimate' : '', promise: o.promise || '', at: o.fromPc?.at || o.createdAt, by: o.fromPc?.by || '', updatedAt: o.updatedAt,
      help: rv.filter((r: any) => !r.ans).length, answer: (rv.filter((r: any) => r.ans).pop() || {}).ans?.note || '' });
  }));
  return out.sort((a, b) => b.at - a.at);
}

// ---------- handler ----------
// ---------- New stock accounts: one ledger per party (brand + name) ----------
const nsKey = (brand: string, name: string) => (brand === 'grand' ? 'g-' : 'y-') + String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
async function nsRebal(s: any, k: string) {
  const led = ((await s.get(`np/led/${k}`, { type: 'json' })) as any[]) || [], parties = ((await s.get('np/parties', { type: 'json' })) as any[]) || [], p = parties.find((x: any) => x.k === k);
  if (p) { p.bal = Math.round(led.reduce((a: number, e: any) => a + nsDelta(e), 0) * 1000) / 1000; p.n = led.length; p.last = led.length ? led[led.length - 1].date : ''; await s.setJSON('np/parties', parties); }
}
async function nsLedPut(s: any, brand: string, name: string, kind: string, e: any) {
  const k = nsKey(brand, name), parties = ((await s.get('np/parties', { type: 'json' })) as any[]) || [];
  if (!parties.some((x: any) => x.k === k)) { parties.push({ k, brand, name, kind, calc: kind === 'smith' ? 91.8 : 0, bal: 0, n: 0 }); await s.setJSON('np/parties', parties); }
  if (e) { const led = ((await s.get(`np/led/${k}`, { type: 'json' })) as any[]) || []; const next = [...led.filter((x: any) => x.id !== e.id), e].sort((a: any, b: any) => a.date.localeCompare(b.date) || a.at - b.at); await s.setJSON(`np/led/${k}`, next); }
  await nsRebal(s, k);
}
async function nsLedDrop(s: any, k: string, id: string) {
  const led = ((await s.get(`np/led/${k}`, { type: 'json' })) as any[]) || [];
  if (led.some((x: any) => x.id === id)) { await s.setJSON(`np/led/${k}`, led.filter((x: any) => x.id !== id)); await nsRebal(s, k); }
}

export default async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const s = store();
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/o\/?/, '').replace(/\/$/, '');
  const method = req.method;
  let body: any = {};
  if (method === 'POST') body = await req.json().catch(() => ({}));

  try {
    if (path === 'ping') return J({ ok: true, now: now(), ver: SERVER_VERSION, apkMin: APK_MIN });
    if (path === 'login-list') {
      const users = await getUsers(s);
      const st = await getSettings(s);
      const setup = users.length === 1 && users[0].id === 'admin' && users[0].mustChange;
      return J({ users: users.filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, role: u.role })), shop: st.shop, setup });
    }
    if (path === 'login' && method === 'POST') {
      const users = await getUsers(s);
      // sign-in page: "User ID or Mobile" = staff name (any case) or their phone number; the PIN pad sends userId
      const d10 = (p: any) => String(p || '').replace(/\D/g, '').slice(-10);
      const who = String(body.who || '').trim().toLowerCase();
      const u = users.find((x) => x.active !== false && (body.userId ? x.id === body.userId : who && (x.name.trim().toLowerCase() === who || x.id.toLowerCase() === who || (d10(who).length === 10 && d10(x.phone) === d10(who)))));
      if (!u) return err(body.who ? 'No staff login with that name or mobile' : 'Unknown user', 401);
      const lk: any = (await s.get(`lock/${u.id}`, { type: 'json' })) || { n: 0, until: 0 };
      if (lk.until > now()) return err(`Too many wrong PINs. Try again in ${Math.ceil((lk.until - now()) / 60000)} min.`, 429);
      if (hashPin(body.pin, u.salt) !== u.pinHash) {
        lk.n++; if (lk.n >= 5) { lk.until = now() + 5 * 60000; lk.n = 0; }
        await s.setJSON(`lock/${u.id}`, lk);
        return err('Wrong PIN', 401);
      }
      await s.delete(`lock/${u.id}`);
      return J({ token: await sign(s, { uid: u.id, exp: now() + 30 * 864e5 }), user: pubUser(u) });
    }

    // ----- orders sent from the Price Check app (authorised by the Price Check shop key) -----
    if (path === 'pc-order' && method === 'POST') {
      const key = Netlify.env.get('PC_SHOP_KEY') || '';
      const got = req.headers.get('x-shop-key') || '';
      if (!key || got.length !== key.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key))) return err('Shop key not accepted by Order Desk', 401);
      const o = await pcOrder(s, body);
      return J({ ok: true, id: o.id, items: o.items.length });
    }
    if (path === 'pc-orders' && method === 'GET') {
      const key = Netlify.env.get('PC_SHOP_KEY') || '';
      const got = req.headers.get('x-shop-key') || '';
      if (!key || got.length !== key.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key))) return err('Shop key not accepted by Order Desk', 401);
      return J({ orders: await pcOrders(s, url.searchParams.get('by') || '') });
    }

    // ----- logged in -----
    const tok = (req.headers.get('authorization') || '').replace(/^Bearer /, '') || url.searchParams.get('t');
    const p = await verify(s, tok);
    if (!p) return err('Please log in again', 401);
    const users = await getUsers(s);
    const me = users.find((u) => u.id === p.uid && u.active !== false);
    if (!me) return err('Your login was disabled', 401);
    const rolePerms = (await s.get('cfg/roleperms', { type: 'json' })) || DEF_ROLE_PERMS;
    const can = (perm: string) => me.role === 'admin' || (rolePerms[me.role] || []).includes(perm);
    const need = (perm: string) => { if (!can(perm)) throw new HttpError('Your role does not have permission for this', 403); };
    const admin = () => { if (me.role !== 'admin') throw new HttpError('Admin only', 403); };
    const out = (o: any) => (can('viewcost') ? o : hideCost(o));
    const cfgOut = async () => { const c = await getCfg(s); return can('vendorcontact') ? c : stripVendorPhones(c); };

    if (path.startsWith('img/') && method === 'GET') {
      const key = path.slice(4).replace(/[^a-z0-9-]/gi, '');
      const e = await s.getWithMetadata(`img/${key}`, { type: 'arrayBuffer' });
      if (e === null) return new Response('Not found', { status: 404, headers: CORS });
      return new Response(e.data as ArrayBuffer, { headers: { 'content-type': (e.metadata as any)?.type || 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', ...CORS } });
    }
    if (path === 'img' && method === 'POST') {
      const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(body.data || '');
      if (!m) return err('Not an image');
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 3 * 1024 * 1024) return err('Photo too large');
      const key = crypto.randomUUID();
      await s.set(`img/${key}`, buf, { metadata: { type: m[1], by: me.id, at: now() } });
      return J({ key });
    }

    if (path === 'state' || path === 'changes') { try { await applyKiosk(s, 'Kiosk (auto)', true); } catch (e) { /* keep last rates */ } }
    if (path === 'state') {
      const [orders, cfg, resetAt] = await Promise.all([allOrders(s), cfgOut(), s.get('meta/resetAt')]);
      return J({ now: now(), orders: orders.map(out), ...cfg, resetAt: resetAt || '', me: pubUser(me), ver: SERVER_VERSION });
    }
    if (path === 'changes') {
      const since = +(url.searchParams.get('since') || 0);
      // a phone that has not synced for 45+ days (or never): a different resetAt makes it load everything with state
      if (since < now() - 45 * 864e5) return J({ now: now(), orders: [], jobs: [], deleted: [], cfgv: '', resetAt: 'full-' + now(), me: pubUser(me) });
      const t = now();
      const ch = await changesSince(s, since);
      const cfgv = (await s.get('meta/cfgv')) || '0';
      const res: any = { now: t, orders: ch.orders.map(out), deleted: ch.deleted, cfgv, resetAt: (await s.get('meta/resetAt')) || '', me: pubUser(me) };
      if (cfgv !== url.searchParams.get('cfgv')) Object.assign(res, await cfgOut());
      return J(res);
    }

    if (path === 'order' && method === 'POST') {
      const o = cleanOrder({ ...(body.order || {}) });
      const st = await getSettings(s);
      const notes: string[] = [];
      if (body.create) {
        need('enquiry');
        o.id = 'Q' + now().toString(36).toUpperCase() + rid().slice(0, 3).toUpperCase();
        o.status = 'enquiry'; o.createdAt = now(); o.createdBy = me.name;
        delete o.ono; delete o.estNo; o.pays = []; o.ests = [];
        czStamp(o, null, me);
        o.rev = 1; o.updatedAt = now(); o.updatedBy = me.name;
        await s.setJSON(`orders/${o.id}`, o, { onlyIfNew: true });
        await logChange(s, o.id);
        return J({ order: out(o) });
      }
      if (!o.id) return err('Missing order id');
      const cur = await s.getWithMetadata(`orders/${o.id}`, { type: 'json' });
      if (cur === null) return err('This order was deleted on another device', 404, { deleted: true });
      const old: any = cur.data;
      if ((old.rev || 0) !== (body.baseRev || 0)) return err('This order was changed on another device', 409, { order: out(old) });
      // fields only the server sets
      for (const k of ['ono', 'estNo', 'createdAt', 'createdBy', 'confirmedAt', 'confirmedBy', 'lockRates', 'promise', 'readyAt']) o[k] = old[k];
      if (old.ono) o.lock = old.lock;   // the rate policy is fixed at confirmation
      czStamp(o, old, me);
      checkOrder(o, old, me, can, st, notes);
      await allocNumbers(s, o, old);
      notes.forEach((n) => o.log.push({ t: now(), by: 'Server', a: n }));
      o.rev = (old.rev || 0) + 1; o.updatedAt = now(); o.updatedBy = me.name;
      const r = await s.setJSON(`orders/${o.id}`, o, { onlyIfMatch: cur.etag });
      if (r?.modified === false) return err('This order was changed on another device', 409, { order: out(await s.get(`orders/${o.id}`, { type: 'json' })) });
      await logChange(s, o.id);
      return J({ order: out(o) });
    }
    if (path === 'order-delete' && method === 'POST') {
      const cur = await s.get(`orders/${body.id}`, { type: 'json' });
      if (cur?.ono) admin(); else need('delete');
      await s.delete(`orders/${body.id}`); await s.delete(`pcidx/${body.id}`);
      await logChange(s, body.id, true);
      return J({ ok: true });
    }

    // ----- Grand module: vendor orders for Grand Jewellers -----
    // ----- New stock: purchase bills for Yamie & Grand (supplier touch % or handmade smith) -----
    if (path === 'np' && method === 'GET') {
      if (!can('newStock') && !can('newStockAll')) need('newStock');
      const mon = /^\d{4}-\d{2}$/.test(String(url.searchParams.get('m') || '')) ? String(url.searchParams.get('m')) : istDate(now()).slice(0, 7);
      let list = ((await s.get(`np/${mon}`, { type: 'json' })) as any[]) || [];
      if (!can('newStockAll') && me.role !== 'admin') list = list.filter((b: any) => b.byId === me.id);
      const sup = ((await s.get('np/suppliers', { type: 'json' })) as any[]) || [];
      return J({ m: mon, bills: list, suppliers: sup, shopItems: ((await s.get('np/shopitems', { type: 'json' })) as any[]) || [] });
    }
    if (path === 'np/save' && method === 'POST') {
      if (!can('newStock') && !can('newStockAll')) need('newStock');
      const B = body.bill || {}, txt = (v: any, n: number) => String(v == null ? '' : v).trim().slice(0, n), nm = (v: any, lo: number, hi: number) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : 0; };
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(B.date)) ? String(B.date) : istDate(now());
      const lines = (Array.isArray(B.lines) ? B.lines : []).slice(0, 200).map((l: any) => ({ item: txt(l.item, 60), purity: NS_PUR[l.purity as keyof typeof NS_PUR] ? l.purity : '22K', pcs: Math.round(nm(l.pcs, 0, 1e5)), gross: nm(l.gross, 0, 1e6), tagPc: nm(l.tagPc, 0, 100), stoneWt: nm(l.stoneWt, 0, 1e6), mk: nm(l.mk, 0, 200), stoneChg: nm(l.stoneChg, 0, 1e8), hm: l.hm === '' || l.hm == null ? '' : nm(l.hm, 0, 1e7), note: txt(l.note, 120) })).filter((l: any) => l.item && l.gross > 0);
      if (!lines.length) return err('Add at least one item with its gross weight');
      const bill: any = { date, brand: B.brand === 'grand' ? 'grand' : 'yamie', kind: B.kind === 'smith' ? 'smith' : 'supplier', supplier: txt(B.supplier, 80), billNo: txt(B.billNo, 40), rate: nm(B.rate, 0, 1e6), hmRate: nm(B.hmRate, 0, 1e4), polish: nm(B.polish, 0, 1e7), delivery: nm(B.delivery, 0, 1e7), note: txt(B.note, 300), lines };
      if (!bill.supplier) return err(bill.kind === 'smith' ? 'Enter the smith name' : 'Enter the supplier');
      if (bill.kind === 'smith' && lines.some((l: any) => l.mk > 0) && !bill.rate) return err('Enter the gold rate for the smith making charge');
      for (const l of lines) { const x = nsLine(l, bill); if (x.net <= 0) return err(`${l.item}: tag and stone weight are more than the gross weight`); }
      bill.tot = nsBill(bill).t;
      const id = String(B.id || ''), oldMon = /^\d{4}-\d{2}$/.test(String(B.m || '')) ? String(B.m) : '';
      let prev: any = null;
      if (id && oldMon) { const ol = ((await s.get(`np/${oldMon}`, { type: 'json' })) as any[]) || []; prev = ol.find((b: any) => b.id === id);
        if (!prev) return err('Bill not found', 404);
        if (prev.byId !== me.id && !can('newStockAll') && me.role !== 'admin') return err('You can only edit your own bills', 403);
        await s.setJSON(`np/${oldMon}`, ol.filter((b: any) => b.id !== id)); }
      if (prev?.lbl) (bill as any).lbl = prev.lbl;   // label info set by the owner survives an edit
      const rec = { ...bill, id: id || 'np' + now().toString(36) + rid().slice(0, 4), at: prev ? prev.at : now(), by: prev ? prev.by : me.name, byId: prev ? prev.byId : me.id, ...(prev ? { edAt: now(), edBy: me.name } : {}) };
      const mon = date.slice(0, 7), list = ((await s.get(`np/${mon}`, { type: 'json' })) as any[]) || [];
      const next = [rec, ...list.filter((b: any) => b.id !== rec.id)].sort((a: any, b: any) => b.date.localeCompare(a.date) || b.at - a.at); await s.setJSON(`np/${mon}`, next);
      // the bill goes into the party's account (supplier: fine payable; smith: received weight at their calculation point)
      if (prev) await nsLedDrop(s, nsKey(prev.brand, prev.supplier), rec.id);
      await nsLedPut(s, rec.brand, rec.supplier, rec.kind, { id: rec.id, type: 'bill', date: rec.date, wt: rec.tot.fine, billNo: rec.billNo, m: mon, cash: rec.tot.cash, pcs: rec.tot.pcs, net: rec.tot.net, at: now(), by: me.name });
      const sup = ((await s.get('np/suppliers', { type: 'json' })) as any[]) || [];
      const key = bill.supplier.toLowerCase(); await s.setJSON('np/suppliers', [{ name: bill.supplier, kind: bill.kind }, ...sup.filter((x: any) => x.name.toLowerCase() !== key)].slice(0, 300));
      return J({ ok: true, bill: rec, m: mon });
    }
    // label info for a received bill (Grand): rows of touch / item / weight range / NLC / wastage / FVA / stone / party; tick = labelled
    if (path === 'np/lbl' && method === 'POST') {
      if (!can('newStock') && !can('newStockAll')) need('newStock');
      const mon = String(body.m || ''), id = String(body.id || ''); if (!/^\d{4}-\d{2}$/.test(mon)) return err('Bad month');
      const list = ((await s.get(`np/${mon}`, { type: 'json' })) as any[]) || [], b = list.find((x: any) => x.id === id); if (!b) return err('Bill not found', 404);
      const txt = (v: any, n: number) => String(v == null ? '' : v).trim().slice(0, n), wt = (v: any) => (v === '' || v == null || !Number.isFinite(Number(v)) ? '' : Math.max(0, Math.min(1e5, Number(v))));
      if (body.tick) {
        const r = (b.lbl || []).find((x: any) => x.id === body.tick.rid); if (!r) return err('Row not found', 404);
        r.done = body.tick.done ? { by: me.name, at: now() } : null;
      } else {
        need('nsLabel');
        const old = new Map((b.lbl || []).map((x: any) => [x.id, x])), n = b.lines.length;
        b.lbl = (Array.isArray(body.rows) ? body.rows : []).slice(0, 200).map((r: any) => ({ id: txt(r.id, 24) || 'l' + rid().slice(0, 6), lines: [...new Set((Array.isArray(r.lines) ? r.lines : []).map(Number).filter((i: number) => Number.isInteger(i) && i >= 0 && i < n))],
          touch: txt(r.touch, 30), item: txt(r.item, 80), shop: txt(r.shop, 60), wmin: wt(r.wmin), wmax: wt(r.wmax), nlc: txt(r.nlc, 20), wast: txt(r.wast, 20), fva: txt(r.fva, 20), stone: txt(r.stone, 20), party: txt(r.party, 80), pcs: Math.max(0, Math.round(Number(r.pcs) || 0)),
          done: (old.get(txt(r.id, 24)) as any)?.done || null })).filter((r: any) => r.lines.length);
        b.lblAt = now(); b.lblBy = me.name;
        const known = ((await s.get('np/shopitems', { type: 'json' })) as any[]) || [], add = b.lbl.map((r: any) => r.shop).filter((x: string) => x && !known.some((k: string) => k.toLowerCase() === x.toLowerCase()));
        if (add.length) await s.setJSON('np/shopitems', [...new Set([...known, ...add])].sort((a: string, c: string) => a.localeCompare(c)).slice(0, 500));
      }
      await s.setJSON(`np/${mon}`, list);
      return J({ ok: true, bill: b, shopItems: ((await s.get('np/shopitems', { type: 'json' })) as any[]) || [] });
    }
    if (path === 'np/del' && method === 'POST') {
      if (me.role !== 'admin' && !can('newStockAll')) return err('Only an admin can delete a bill', 403);
      const mon = String(body.m || ''), id = String(body.id || ''); if (!/^\d{4}-\d{2}$/.test(mon)) return err('Bad month');
      const list = ((await s.get(`np/${mon}`, { type: 'json' })) as any[]) || [], b = list.find((x: any) => x.id === id); if (!b) return err('Not found', 404);
      await s.setJSON(`np/${mon}`, list.filter((x: any) => x.id !== id));
      await nsLedDrop(s, nsKey(b.brand, b.supplier), id);
      return J({ ok: true });
    }
    // ----- smith & supplier accounts: gold issued, settlements (RTGS / bullion), running balance -----
    if (path === 'np/acct' && method === 'GET') {
      if (!can('nsAcct')) need('nsAcct');
      const parties = ((await s.get('np/parties', { type: 'json' })) as any[]) || [], k = String(url.searchParams.get('k') || '');
      if (!k) return J({ parties });
      const p = parties.find((x: any) => x.k === k); if (!p) return err('Account not found', 404);
      return J({ party: p, led: ((await s.get(`np/led/${k}`, { type: 'json' })) as any[]) || [] });
    }
    if (path === 'np/acct' && method === 'POST') {
      need('nsAcct');
      const E = body.entry || {}, txt = (v: any, n: number) => String(v == null ? '' : v).trim().slice(0, n), nm = (v: any, lo: number, hi: number) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : 0; };
      const parties = ((await s.get('np/parties', { type: 'json' })) as any[]) || [];
      let p = parties.find((x: any) => x.k === String(body.k || ''));
      if (body.party) {   // new account or settings (calculation point, opening)
        const P = body.party, name = txt(P.name, 80); if (!p && !name) return err('Enter the name');
        if (!p) { await nsLedPut(s, P.brand === 'grand' ? 'grand' : 'yamie', name, P.kind === 'smith' ? 'smith' : 'supplier', null); p = (((await s.get('np/parties', { type: 'json' })) as any[]) || []).find((x: any) => x.k === nsKey(P.brand === 'grand' ? 'grand' : 'yamie', name)); }
        if (P.calc != null) { const all = ((await s.get('np/parties', { type: 'json' })) as any[]) || []; const q = all.find((x: any) => x.k === p.k); q.calc = nm(P.calc, 50, 100) || 91.8; await s.setJSON('np/parties', all); p = q; }
        if (!body.entry) return J({ party: p, led: ((await s.get(`np/led/${p.k}`, { type: 'json' })) as any[]) || [] });
      }
      if (!p) return err('Account not found', 404);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(E.date)) ? String(E.date) : istDate(now()), base = { id: 'le' + now().toString(36) + rid().slice(0, 4), date, doc: txt(E.doc, 40), note: txt(E.note, 200), at: now(), by: me.name };
      let e: any;
      if (E.type === 'issue') { if (p.kind !== 'smith') return err('Gold issue is for a smith account'); const x = nsIssue({ bullion: nm(E.bullion, 0, 1e6), purity: nm(E.purity, 50, 100) || 99.9, calc: nm(E.calc, 50, 100) || p.calc || 91.8 }); if (!x.bullion) return err('Enter the bullion weight'); e = { ...base, type: 'issue', ...x, issuedBy: txt(E.issuedBy, 60) }; }
      else if (E.type === 'rtgs') { const x = nsRtgs({ fine: nm(E.fine, 0, 1e6), purity: nm(E.purity, 50, 100) || 99.5, rate: nm(E.rate, 0, 1e7), other: nm(E.other, 0, 1e8), gst: E.gst === '' ? 3 : nm(E.gst, 0, 28) }); if (!x.fine || !x.rate) return err('Enter the weight and the rate'); e = { ...base, type: 'rtgs', ...x, utr: txt(E.utr, 40) }; delete e.convX; }
      else if (E.type === 'bullion') { const x = nsBullion({ fine: nm(E.fine, 0, 1e6), purity: nm(E.purity, 50, 100) || 99.9 }); if (!x.fine) return err('Enter the weight'); e = { ...base, type: 'bullion', ...x }; delete e.wtX; }
      else if (E.type === 'opening' || E.type === 'adj') { const w = Number(E.wt); if (!Number.isFinite(w) || !w && E.type === 'adj') return err('Enter the weight (+ payable to them, − they owe us)'); if (E.type === 'adj' && !base.note) return err('Give the reason'); e = { ...base, type: E.type, wt: Math.round(w * 1000) / 1000 }; }
      else return err('Unknown entry');
      await nsLedPut(s, p.brand, p.name, p.kind, e);
      return J({ ok: true, party: (((await s.get('np/parties', { type: 'json' })) as any[]) || []).find((x: any) => x.k === p.k), led: ((await s.get(`np/led/${p.k}`, { type: 'json' })) as any[]) || [] });
    }
    if (path === 'np/acct/del' && method === 'POST') {
      if (me.role !== 'admin') return err('Only an admin can delete an account entry', 403);
      const k = String(body.k || ''), led = ((await s.get(`np/led/${k}`, { type: 'json' })) as any[]) || [], e = led.find((x: any) => x.id === String(body.id || ''));
      if (!e) return err('Not found', 404); if (e.type === 'bill') return err('Delete the bill itself on the Bills tab');
      await nsLedDrop(s, k, e.id);
      return J({ ok: true, led: ((await s.get(`np/led/${k}`, { type: 'json' })) as any[]) || [] });
    }
    if (path === 'grand/list') {
      need('grand');
      const { blobs } = await s.list({ prefix: 'grand/o/' });
      const list = (await Promise.all(blobs.map((b: any) => s.get(b.key, { type: 'json' })))).filter(Boolean);
      list.sort((a: any, b: any) => b.at - a.at);
      return J({ orders: list.slice(0, 1000) });
    }
    if (path === 'grand/save' && method === 'POST') {
      need('grand');
      const g = body.o || {}, old: any = g.id ? await s.get('grand/o/' + String(g.id).replace(/[^A-Z0-9]/gi, ''), { type: 'json' }) : null;
      const lines = (Array.isArray(g.lines) ? g.lines : []).slice(0, 60).map((l: any) => ({
        item: clip(l.item, 60), model: clip(l.model, 80), img: clip(l.img, 200), more: (Array.isArray(l.more) ? l.more : []).slice(0, 5).map((u: any) => clip(u, 200)).filter(Boolean), purity: clip(l.purity, 30), wt: Math.max(0, num(l.wt)), size: clip(l.size, 60),
        qty: Math.max(1, Math.min(9999, Math.round(num(l.qty) || 1))), urgent: !!l.urgent, due: clip(l.due, 10), note: clip(l.note, 200), sub: !!l.sub,
      })).filter((l: any) => l.item);
      // photo show/hide on the card: creator or sender; anything else (new, edit, cancel, re-open): order creation
      const isCancel = old && ((g.status === 'cancelled') !== (old.status === 'cancelled'));
      if (old && /^Photos (shown|hidden) on card$/.test(String(body.log || ''))) { if (!can('grandCreate') && !can('grandSend')) need('grandCreate'); }
      else if (old && !isCancel) { if (me.role !== 'admin') throw new HttpError('Only an admin can edit a Grand order', 403); }
      else need('grandCreate');
      if (!lines.length) return err('Add at least one item');
      if (!clip(g.vendor, 80)) return err('Select the vendor');
      if (!clip(g.by, 60)) return err('Select who is sending the order');
      if (lines.some((l: any) => l.urgent && !l.due)) return err('Give the delivery date for each emergency item');
      const o: any = {
        type: g.type === 'custom' ? 'custom' : 'stock', vendor: clip(g.vendor, 80), vphone: clip(g.vphone, 20), by: clip(g.by, 60), purity: clip(g.purity, 30), lockPur: g.lockPur !== false,
        due: clip(g.due, 10), note: clip(g.note, 500), photos: g.photos !== false, refs: (Array.isArray(g.refs) ? g.refs : []).slice(0, 6).map((r: any) => clip(r, 200)), lines,
        status: g.status === 'cancelled' ? 'cancelled' : 'sent',
      };
      o.qty = lines.reduce((t: number, l: any) => t + l.qty, 0); o.wt = Math.round(lines.reduce((t: number, l: any) => t + l.wt * l.qty, 0) * 1000) / 1000;
      if (old) {
        if (old.rev !== g.rev) return err('Someone else changed this order. Reload and try again.', 409);
        const editing = me.role === 'admin' && !isCancel && !/^Photos /.test(String(body.log || ''));
        if (editing && ((old.batches || []).length || (old.lines || []).some((l: any) => num(l.rq) || l.nr))) {
          // admin edit after goods came: keep what was received on each existing line
          for (const [i, ol] of (old.lines || []).entries()) {
            if (!num(ol.rq) && !ol.nr) continue;
            const nl = o.lines[i]; if (!nl || nl.item !== ol.item) return err(`Item ${i + 1} (${ol.item}) has goods received — it cannot be removed or changed to another item`, 400);
            Object.assign(nl, { rq: ol.rq, rw: ol.rw, nr: ol.nr, nrNote: ol.nrNote });
          }
          const keep = { id: old.id, no: old.no, at: old.at, user: old.user, batches: old.batches, issues: old.issues, acct: old.acct, closedShort: old.closedShort, log: old.log, rev: old.rev };
          const was = old.status; Object.assign(old, o, keep); old.status = was === 'cancelled' ? 'cancelled' : old.closedShort ? 'closed' : gStatusOf(old);
        } else if ((old.batches || []).length || ['closed'].includes(old.status)) {
          // goods already received: only photos / note / cancel-reopen
          old.photos = o.photos; old.note = o.note;
          if (g.status === 'cancelled' && old.status !== 'closed') old.status = 'cancelled';
          else if (old.status === 'cancelled' && g.status !== 'cancelled') old.status = gStatusOf(old);
        } else {
          for (const l of o.lines) { l.rq = 0; l.rw = 0; l.nr = false; }
          Object.assign(old, o);
        }
        old.log = (old.log || []).concat({ at: now(), by: me.name, t: clip(body.log || 'Edited', 200) }).slice(-80); old.rev = (old.rev || 0) + 1; old.upd = now();
        await s.setJSON('grand/o/' + old.id, old); return J({ o: old });
      }
      const seq = num(await s.get('grand/seq')) + 1; await s.set('grand/seq', String(seq));
      const n: any = { ...o, id: crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase(), no: 'GJO-' + String(seq).padStart(4, '0'), at: now(), upd: now(), user: me.name, rev: 1, log: [{ at: now(), by: me.name, t: 'Created' }] };
      await s.setJSON('grand/o/' + n.id, n); return J({ o: n });
    }
    if (path === 'special' && method === 'POST') {
      // mark / unmark a special (trusted) customer — admin only
      if (me.role !== 'admin') return err('Only an admin can mark special customers', 403);
      const st = await getSettings(s), k = phoneKey(body.phone); if (k.length < 10) return err('Enter the customer phone number', 400);
      const list = (st.specialCust || []).filter((c: any) => phoneKey(c.phone) !== k);
      if (body.on !== false) list.unshift({ phone: String(body.phone).slice(0, 20), name: String(body.name || '').slice(0, 60), note: String(body.note || '').slice(0, 120), by: me.name, at: now() });
      st.specialCust = list.slice(0, 500); await s.setJSON('cfg/settings', st);
      return J({ settings: st });
    }
    if (path === 'grand/step' && method === 'POST') {
      need('grand');
      const k = 'grand/o/' + String(body.id || '').replace(/[^A-Z0-9]/gi, ''), o: any = await s.get(k, { type: 'json' });
      if (!o) return err('Order not found', 404);
      if (num(body.rev) !== num(o.rev)) return err('Someone else changed this order. Reload and try again.', 409);
      if (['cancelled', 'closed'].includes(o.status) && !['reopen', 'stepDate'].includes(body.act)) return err('This order is ' + o.status, 400);
      const stepPerm: any = { receive: 'grandRecv', closeShort: 'grandRecv', qc: 'grandQc', mark: 'grandMark', label: 'grandLabel', pack: 'grandPack', dispatch: 'grandDispatch', reopen: 'grandcfg', stepDate: 'grandcfg' };
      if (stepPerm[body.act]) need(stepPerm[body.act]);
      const d = body.data || {}, who = clip(d.by, 60) || me.name, t = now();
      o.batches = o.batches || [];
      const log = (x: string) => { o.log = (o.log || []).concat({ at: t, by: me.name, t: clip(x, 300) }).slice(-120); };
      const bt = () => { const b = o.batches.find((x: any) => x.n === num(d.b)); if (!b) throw new HttpError('Receipt not found', 404); return b; };
      if (body.act === 'receive') {
        const items: any[] = [];
        for (const r of Array.isArray(d.lines) ? d.lines : []) {
          const l = o.lines[num(r.i)]; if (!l) continue;
          if (r.nr) { l.nr = true; l.nrNote = clip(r.note, 200); continue; }
          const q = Math.max(0, Math.round(num(r.qty))), w = Math.max(0, Math.round(num(r.wt) * 1000) / 1000);
          if (!q) continue;
          l.rq = num(l.rq) + q; l.rw = Math.round((num(l.rw) + w) * 1000) / 1000; l.nr = false;
          items.push({ i: num(r.i), qty: q, wt: w, exp: Math.round(num(l.wt) * q * 1000) / 1000, note: clip(r.note, 200) });
        }
        if (!items.length && !(d.lines || []).some((r: any) => r.nr)) return err('Enter the quantity received for at least one item', 400);
        if (items.length) { const n = o.batches.length + 1; o.batches.push({ n, at: t, recv: { by: who, at: t, user: me.name }, items, stage: 'qc', note: clip(d.note, 300), doc: clip(d.doc, 40) });
          log(`Receipt ${n} by ${who}: ${items.reduce((a, x) => a + x.qty, 0)} pc, ${Math.round(items.reduce((a, x) => a + x.wt, 0) * 1000) / 1000} g`); }
        const nr = (d.lines || []).filter((r: any) => r.nr).length; if (nr) log(`${nr} item(s) marked not received by ${who}`);
      } else if (body.act === 'qc') {
        const b = bt(); if (b.stage !== 'qc') return err('Not waiting for QC', 400);
        let fail = 0;
        for (const it of b.items) {
          const r = (d.items || []).find((x: any) => num(x.i) === it.i) || {};
          it.qc = r.ok === false ? 'fail' : 'pass'; it.qcNote = clip(r.note, 200);
          if (it.qc === 'fail') { fail++; const l = o.lines[it.i]; l.rq = Math.max(0, num(l.rq) - it.qty); l.rw = Math.max(0, Math.round((num(l.rw) - it.wt) * 1000) / 1000); }
        }
        b.qc = { by: who, at: t, user: me.name }; b.stage = b.items.some((x: any) => x.qc === 'pass') ? 'mark' : 'failed';
        log(`Receipt ${b.n} QC by ${who}: ${b.items.length - fail} passed${fail ? `, ${fail} failed (back to vendor, still pending)` : ''}`);
      } else if (['mark', 'label', 'pack', 'dispatch'].includes(body.act)) {
        const b = bt(), flow: any = { mark: ['mark', 'label', 'Laser marking'], label: ['label', 'ready', 'Labelling'], pack: ['ready', 'packed', 'Packed with printed packing list'], dispatch: ['packed', 'sent', 'Sent to Grand'] }, [from, to, lbl] = flow[body.act];
        if (b.stage !== from && !(body.act === 'dispatch' && b.stage === 'ready')) return err('Wrong step for this receipt', 400);
        b[body.act] = { by: who, at: t, user: me.name };
        if (body.act === 'dispatch') {
          const carrier = clip(d.carrier, 80), sign = String(d.sign || '');
          if (!carrier) return err('Enter the carrier name', 400);
          if (!/^data:image\/(png|jpeg);base64,/.test(sign) || sign.length > 120000) return err('Take the receiver signature', 400);
          Object.assign(b.dispatch, { carrier, recvBy: clip(d.recvBy, 80), recvPhone: clip(d.recvPhone, 20), sign });
        }
        b.stage = to; log(`Receipt ${b.n}: ${lbl} done by ${who}${body.act === 'dispatch' ? ` · carrier ${clip(d.carrier, 80)}${d.recvBy ? ' (' + clip(d.recvBy, 80) + ')' : ''} · signed` : ''}`);
      } else if (body.act === 'stepDate') {
        const b = bt(), k = String(d.step || ''), names: any = { recv: 'Received', qc: 'QC', mark: 'Laser marking', label: 'Labelling', pack: 'Packed', dispatch: 'Sent to Grand' };
        if (!names[k] || !b[k]) return err('That step is not done yet', 400);
        const at = Math.round(num(d.at)), why = clip(d.why, 200);
        if (!at || at > t + 5 * 60000 || at < t - 400 * 864e5) return err('Pick a valid date (not in the future)', 400);
        if (!why) return err('Enter the reason', 400);
        const old = b[k].at; b[k].at = at; b[k].edited = { by: me.name, at: t, from: old, why }; if (k === 'recv') b.at = at;
        log(`Receipt ${b.n}: ${names[k]} date changed ${new Date(old + 19800000).toISOString().slice(0, 10)} → ${new Date(at + 19800000).toISOString().slice(0, 10)} by ${me.name} (${why})`);
      } else if (body.act === 'closeShort') {
        o.status = 'closed'; o.closedShort = { by: who, at: t, note: clip(d.note, 300) }; log(`Closed with items short by ${who}${d.note ? ': ' + clip(d.note, 200) : ''}`);
      } else if (body.act === 'reopen') {
        o.closedShort = null; o.status = 'sent'; log('Re-opened');
      } else return err('Unknown step', 400);
      if ((!['closed', 'cancelled'].includes(o.status) || body.act === 'reopen') && body.act !== 'stepDate') o.status = gStatusOf(o);
      o.rev = num(o.rev) + 1; o.upd = t;
      await s.setJSON(k, o); return J({ o });
    }
    if (path === 'grand/acct' && method === 'POST') {
      // bullion issue, receipt document numbers, balance & mode of payment
      need('grandAcct');
      const k = 'grand/o/' + String(body.id || '').replace(/[^A-Z0-9]/gi, ''), o: any = await s.get(k, { type: 'json' });
      if (!o) return err('Order not found', 404);
      if (num(body.rev) !== num(o.rev)) return err('Someone else changed this order. Reload and try again.', 409);
      const d = body.data || {}, t = now(), w3 = (v: any) => Math.round(Math.max(0, num(v)) * 1000) / 1000;
      const log = (x: string) => { o.log = (o.log || []).concat({ at: t, by: me.name, t: clip(x, 300) }).slice(-120); };
      o.issues = o.issues || [];
      if (body.act === 'issue') {
        const bw = w3(d.bullion), aw = w3(d.alloy); if (!bw) return err('Enter the bullion weight issued', 400);
        const tot = w3(d.total) || w3(bw + aw);
        const it = { n: (o.issues.reduce((m: number, x: any) => Math.max(m, x.n), 0)) + 1, date: clip(d.date, 10) || istDate(t), bullion: bw, purity: clip(d.purity, 20), alloy: aw, total: tot, doc: clip(d.doc, 40), by: clip(d.by, 60) || me.name, note: clip(d.note, 200), at: t, user: me.name };
        o.issues.push(it); log(`Bullion issued: ${bw} g + alloy ${aw} g = ${tot} g${it.doc ? ' · doc ' + it.doc : ''}`);
      } else if (body.act === 'issueDel') {
        if (me.role !== 'admin') throw new HttpError('Only an admin can remove an issue', 403);
        const x = o.issues.find((i: any) => i.n === num(d.n)); if (!x) return err('Not found', 404);
        o.issues = o.issues.filter((i: any) => i !== x); log(`Bullion issue removed: ${x.total} g${x.doc ? ' · doc ' + x.doc : ''}`);
      } else if (body.act === 'recvDoc') {
        const b = (o.batches || []).find((x: any) => x.n === num(d.b)); if (!b) return err('Receipt not found', 404);
        b.doc = clip(d.doc, 40); log(`Receipt ${b.n} document no. ${b.doc || 'cleared'}`);
      } else if (body.act === 'settle') {
        const modes = ['RTGS', 'Bullion invoice', 'Balance pending'];
        o.acct = { recvWt: d.recvWt === '' || d.recvWt == null ? null : w3(d.recvWt), balWt: d.balWt === '' || d.balWt == null ? null : Math.round(num(d.balWt) * 1000) / 1000,
          balAmt: d.balAmt === '' || d.balAmt == null ? null : Math.round(num(d.balAmt)), mode: modes.includes(d.mode) ? d.mode : '', ref: clip(d.ref, 60), note: clip(d.note, 300), by: me.name, at: t };
        log(`Account: ${o.acct.recvWt != null ? 'received ' + o.acct.recvWt + ' g · ' : ''}${o.acct.balWt != null ? 'balance ' + o.acct.balWt + ' g · ' : ''}${o.acct.balAmt != null ? 'balance ₹' + o.acct.balAmt + ' · ' : ''}${o.acct.mode || 'no mode'}${o.acct.ref ? ' · ' + o.acct.ref : ''}`);
      } else return err('Unknown', 400);
      o.rev = num(o.rev) + 1; o.upd = t; await s.setJSON(k, o); return J({ o });
    }
    if (path === 'grand/log' && method === 'POST') {
      need('grandSend');
      const k = 'grand/o/' + String(body.id || '').replace(/[^A-Z0-9]/gi, ''), o: any = await s.get(k, { type: 'json' });
      if (!o) return err('Order not found', 404);
      o.log = (o.log || []).concat({ at: now(), by: me.name, t: clip(body.t, 200) }).slice(-80); o.upd = now(); await s.setJSON(k, o); return J({ o });
    }
    if (path === 'grand/delete' && method === 'POST') {
      if (me.role !== 'admin') throw new HttpError('Only an admin can delete a Grand order', 403);
      await s.delete('grand/o/' + String(body.id || '').replace(/[^A-Z0-9]/gi, '')); return J({ ok: true });
    }
    if (path === 'grand/cfg' && method === 'POST') {
      if (!can('grandcfg') && !can('settings')) throw new HttpError('Your role cannot change the Grand lists', 403);
      const st = await getSettings(s); st.grand = body.grand && typeof body.grand === 'object' ? body.grand : {};
      if (JSON.stringify(st.grand).length > 400000) return err('Too much data');
      await s.setJSON('cfg/settings', st); await bumpCfg(s); return J({ ok: true });
    }

    if (path === 'vendors' && method === 'POST') {
      need('vendors');
      const oldV: any[] = (await s.get('cfg/vendors', { type: 'json' })) || [];
      if (!can('vendorcontact')) for (const x of body.vendors || []) x.phone = (oldV.find((v) => v.name === x.name) || {}).phone || '';
      await s.setJSON('cfg/vendors', (body.vendors || []).slice(0, 200).map((x: any) => ({
        name: String(x.name || '').trim().slice(0, 80), phone: String(x.phone || '').trim().slice(0, 20), spec: String(x.spec || '').trim().slice(0, 80),
        lead: Math.max(1, Math.min(120, Math.round(num(x.lead) || 15))), active: x.active !== false,
      })).filter((x: any) => x.name));
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'rates' && method === 'POST') {
      need('rates');
      const st = await getSettings(s);
      const r: any = {};
      for (const k of ['k22', 'k18', 'k14', 'k9', 'pt', 'ag']) r[k] = Math.max(0, num(body.rates?.[k]));
      st.rates = { ...r, at: now(), by: me.name, src: 'manual', kioskAt: '' };
      await s.setJSON('cfg/settings', st);
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'rates-kiosk' && method === 'POST') {
      need('rates');
      const changed = await applyKiosk(s, me.name + ' (kiosk)', false);
      return J({ ...(await cfgOut()), changed });
    }
    if (path === 'mkrules' && method === 'POST') {
      if (!can('rates') && !can('settings')) return err('Not allowed', 403);
      const st = await getSettings(s);
      const MODES = ['pct', 'pg', 'combo', 'flat'];
      st.mkRules = (Array.isArray(body.rules) ? body.rules : []).slice(0, 200).map((r: any) => ({
        vendor: String(r.vendor || '').slice(0, 80), cat: String(r.cat || '').slice(0, 60), purity: String(r.purity || '').slice(0, 10),
        min: num(r.min) > 0 ? num(r.min) : '', max: num(r.max) > 0 ? num(r.max) : '', mode: MODES.includes(r.mode) ? r.mode : 'pct',
        mk: Math.max(0, num(r.mk)), mkPg: Math.max(0, num(r.mkPg)), note: String(r.note || '').slice(0, 120),
      }));
      await s.setJSON('cfg/settings', st);
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'diarates' && method === 'POST') {   // diamond ₹ per carat by stone size, natural and lab-grown (CZ converter)
      if (!can('rates') && !can('settings')) return err('Not allowed', 403);
      const st = await getSettings(s);
      st.diaRates = { ...czCard(body.card), at: now(), by: me.name };
      await s.setJSON('cfg/settings', st);
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'diarates-pc') {
      if (!can('rates') && !can('settings')) return err('Not allowed', 403);
      const d: any = await pcGet('settings'), c = czCard(d.settings?.diaCard);
      return J({ card: c.natural.length + c.lab.length ? c : null });
    }
    if (path === 'pc/find') { need('enquiry'); return J(await pcFind(s, url.searchParams.get('q') || '')); }
    if (path === 'pc/list') { need('enquiry'); const g = (k: string) => url.searchParams.get(k) || ''; return J(await pcList(s, g('q'), g('cat'), Math.max(0, Math.round(num(g('off')))), Object.fromEntries(['pur', 'st', 'wmin', 'wmax', 'ph', 'sort', 'dmin', 'dmax', 'pmin', 'pmax', 'item', 'mcol', 'scol', 'size', 'sup', 'loc', 'model', 'huid'].map((k) => [k, g(k)])))); }
    if (path === 'pc/thumb') {
      need('enquiry');
      const k = normK(url.searchParams.get('k') || '');
      const hit: any = await s.get(`pc/thumb/${k}`, { type: 'json' });
      if (hit) return J(hit);
      const d: any = await pcGet('img', `&k=${encodeURIComponent(k)}&i=1`);
      const out = { img: d.img || '' };
      if (out.img && out.img.length < 400000) await s.setJSON(`pc/thumb/${k}`, out);
      return J(out);
    }
    if (path === 'pc/photos' && method === 'POST') { need('enquiry'); return J(await pcPhotos(s, String(body.k || ''))); }
    if (path === 'settings' && method === 'POST') {
      need('settings');
      const cur = await getSettings(s);
      const st = { ...DEF_SETTINGS, ...(body.settings || {}), rates: cur.rates };
      if (st.lists && typeof st.lists === 'object') {
        const L: any = {};
        for (const [k, v] of Object.entries(st.lists).slice(0, 60)) if (Array.isArray(v)) L[String(k).slice(0, 60)] = (v as any[]).slice(0, 120).map((e: any) => {
          const o: any = { name: String(e.name || '').trim().slice(0, 60) };
          if (e.img) o.img = String(e.img).slice(0, 200); if (e.color) o.color = String(e.color).slice(0, 9); return o;
        }).filter((e: any) => e.name);
        st.lists = L;
      } else st.lists = cur.lists || null;
      if (!Array.isArray(st.mkRules)) st.mkRules = cur.mkRules || [];
      st.diaRates = cur.diaRates || null;   // saved only through diarates
      // special customers: admin only
      if (me.role !== 'admin' || !Array.isArray(st.specialCust)) st.specialCust = cur.specialCust || [];
      st.specialCust = (st.specialCust || []).slice(0, 500).map((c: any) => ({ phone: String(c.phone || '').slice(0, 20), name: String(c.name || '').slice(0, 60), note: String(c.note || '').slice(0, 120), by: String(c.by || '').slice(0, 40), at: num(c.at) })).filter((c: any) => phoneKey(c.phone).length >= 10);
      for (const k of ['estValid', 'finalValid']) st[k] = Math.min(365, Math.max(0, Math.round(num(st[k]))));
      for (const k of ['roundTo', 'finalRoundTo', 'advRound']) st[k] = [1, 10, 50, 100, 500, 1000].includes(num(st[k])) ? num(st[k]) : (DEF_SETTINGS as any)[k];
      for (const k of ['roundMode', 'finalRoundMode']) if (!['up', 'nearest', 'down'].includes(st[k])) st[k] = 'up';
      if (!['cal', 'work'].includes(st.validCount)) st.validCount = 'cal';
      if (!['block', 'manager', 'allow'].includes(st.estExpired)) st.estExpired = 'block';
      st.weeklyOff = (Array.isArray(st.weeklyOff) ? st.weeklyOff : [0]).map((x: any) => Math.round(num(x))).filter((x: number) => x >= 0 && x <= 6).slice(0, 6);
      st.holidays = (Array.isArray(st.holidays) ? st.holidays : []).filter((x: any) => /^\d{4}-\d\d-\d\d$/.test(x)).slice(0, 200);
      await s.setJSON('cfg/settings', st);
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'roleperms' && method === 'POST') {
      admin();
      const rp: any = {};
      for (const r of ['manager', 'staff']) rp[r] = (body.rolePerms?.[r] || []).filter((x: string) => PERM_KEYS.includes(x));
      await s.setJSON('cfg/roleperms', rp);
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'user' && method === 'POST') {
      admin();
      const data = await s.get('cfg/users', { type: 'json' });
      const list: any[] = data.users;
      const b = body.user || {};
      if (b.pin != null && b.pin !== '' && !/^\d{4}$/.test(String(b.pin))) return err('PIN must be 4 digits');
      let u = list.find((x) => x.id === b.id);
      if (!u) {
        if (!b.name || !/^\d{4}$/.test(String(b.pin || ''))) return err('Name and 4-digit PIN needed');
        if (list.some((x) => x.name.toLowerCase() === String(b.name).trim().toLowerCase())) return err('Name already exists');
        u = { id: 'u' + now().toString(36) + rid().slice(0, 3), created: now() };
        list.push(u);
      }
      if (b.name) u.name = String(b.name).trim();
      if (b.phone != null) u.phone = String(b.phone).trim();
      if (b.role && ['admin', 'manager', 'staff'].includes(b.role) && u.id !== me.id) u.role = b.role;
      if (!u.role) u.role = 'staff';
      if (b.active != null && u.id !== me.id) u.active = !!b.active;
      if (b.pin) { u.salt = rid(); u.pinHash = hashPin(b.pin, u.salt); u.mustChange = false; }
      if (!list.some((x) => x.role === 'admin' && x.active !== false)) return err('Keep at least one active admin');
      await s.setJSON('cfg/users', { users: list });
      await bumpCfg(s);
      return J(await cfgOut());
    }
    if (path === 'mypin' && method === 'POST') {
      if (!/^\d{4}$/.test(String(body.pin || ''))) return err('PIN must be 4 digits');
      const data = await s.get('cfg/users', { type: 'json' });
      const u = data.users.find((x: any) => x.id === me.id);
      u.salt = rid(); u.pinHash = hashPin(body.pin, u.salt); u.mustChange = false;
      if (body.name) u.name = String(body.name).trim() || u.name;
      await s.setJSON('cfg/users', data);
      await bumpCfg(s);
      return J({ user: pubUser(u) });
    }
    if (path.startsWith('bk/') && method === 'POST') {
      admin();
      return J(await backupOp(backupStore(s), path.slice(3), body, {
        skip: (k) => k.startsWith('chg/') || k.startsWith('lock/') || k === 'meta/secret' || k === 'pc/cache' || k.startsWith('pc/thumb/'),
        done: async () => { await s.set('meta/resetAt', String(now())); await bumpCfg(s); },
      }));
    }
    return err('Not found', 404);
  } catch (e: any) {
    return err(e.message || 'Server error', e.status || 500, e.extra || {});
  }
};

import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { buildSeed } from '../lib/seed.mjs';
import { runDocReminders } from '../lib/reminders.mjs';
import { runAutoBackup, listSnaps, validSnap, restoreMissingPhotos } from '../lib/autobackup.mjs';
import {
  DEFAULT_SETTINGS, erpIgnored, ROLE_PERMS, PERMS, SECTIONS, TXN_TYPES, REF_RULES, refNorm, refKey, refCheck, movedToday, hmOf, hm12, PARTY_OF, PARTY_NEED, deriveLocMeta, JTYPES, normJts, applyJewelleryTypes, mainLocsOf, placeLoc29, defaultPlace, keyText, lineKey, itemOf, jtOfLine, purOfLine, defaultPur, summarize, closingVerified, computeExpected, locHistoryDay, RESTORABLE, erpCompare,
  latestCounts, locStatus, sumLines, istDate, r3, CASH_DENOMS, cashCalc, cashBS, isMorning,
  teamsForLoc, CLAIM_MS, saOf, ccOf, periodCats, ccValidate, CC_LABEL,
} from '../../web/core.mjs';

export const config = { path: '/api/*' };

const store = () => getStore({ name: 'yamie-stock', consistency: 'strong' });
const bstore = () => getStore({ name: 'yamie-stock-backup', consistency: 'strong' });   // v2.30 automatic backups, apart from the live data
const J = (data: any, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const err = (msg: string, status = 400) => J({ error: msg }, status);
const istDay = (ms: number) => new Date((+ms || 0) + 5.5 * 3600e3).toISOString().slice(0, 10);   // v2.58
// v2.52 smith / supplier on an entry: { id, name } from cfg/parties; required for smith issues / receipts once the list has a smith
async function partyFor(s: any, txn: string, id: any) {
  const kind = (PARTY_OF as any)[txn]; if (!kind) return { party: null };
  const list: any[] = (((await s.get('cfg/parties', { type: 'json' })) as any)?.list || []).filter((p: any) => p.active !== false && (p.kind === kind || (p.kind === 'both' && kind !== 'partner')));
  const p = list.find((x: any) => x.id === id); if (p) return { party: { id: p.id, name: p.name } };
  if ((PARTY_NEED as any)[txn] && (list.length || kind === 'partner')) return { error: kind === 'partner' && !list.length ? 'Add the partner first (Smiths, suppliers & partners)' : `Choose the ${kind}` };
  return { party: null };
}
// v2.45 invoice numbers: index rx/<KEY> → [{ date, id }] so a number entered before (any day) is found
async function refFind(s: any, keys: string[], today: string) {
  const out: any = {}; if (!keys.length) return out;
  const seen = new Set(); const hits: any[] = [];
  for (const k of keys) { const ix: any = (await s.get(`rx/${k}`, { type: 'json' })) || []; for (const e of ix) { const id = `${e.date}/${e.id}`; if (seen.has(id)) continue; seen.add(id); const m: any = await s.get(`mv/${e.date}/${e.id}`, { type: 'json' }); if (m) hits.push(m); } }
  const yd = new Date(new Date(today + 'T00:00:00Z').getTime() - 864e5).toISOString().slice(0, 10);   // entries saved before the index existed
  for (const d of [today, yd]) { const { blobs } = await s.list({ prefix: `mv/${d}/` }); for (const b of blobs) { if (seen.has(b.key.slice(3))) continue; const m: any = await s.get(b.key, { type: 'json' }); if (m?.ref && keys.includes(refKey(m.ref))) { seen.add(b.key.slice(3)); hits.push(m); } } }
  for (const m of hits) { if (m.void || !m.ref) continue; const k = refKey(m.ref); if (keys.includes(k)) (out[k] ||= []).push(m); }
  return out;
}
function refDupInfo(m: any, byId: any, users: any[]) {
  const g = (m.legs || [])[0] || {}; const l = byId[g.locId];
  return { ref: m.ref, date: m.date, at: m.at, no: m.no || '', reason: m.reason || m.kind, loc: l ? l.name : g.locId, locId: g.locId, lines: g.lines || {}, wt: g.wt || 0, by: users.find((u: any) => u.id === m.by)?.name || m.by };
}
// v2.47 same location, item, pieces and weight as an earlier entry with the same invoice number
function sameLeg(d: any, dir: number, item: string, qty: number, wt: number) {
  const L = Object.entries(d.lines || {}).filter(([, n]) => n); const q = Math.abs(+qty || 0);
  const linesOk = q ? (L.length === 1 && Math.abs(L[0][1] as number) === q && (!item || L[0][0] === item)) : !L.length;
  return linesOk && (!+d.wt || Math.abs(Math.abs(+d.wt || 0) - Math.abs(+wt || 0)) < 0.0005);   // weight only counts when it was recorded (boxes)
}
// v2.56 Grand approval sales: each approval gets a doc no (GA-0001…); the pieces stay in our stock "at Grand Jewellers" until returned (to a location) or sold (invoice no.)
// v2.57 partner drawings work the same way, kept under the partner's name: doc no PD-0001…
const APK: any = { grandApproval: 'grand', partnerDrawing: 'partner' };
async function apprNo(s: any, kind = 'grand') { const key = kind === 'partner' ? 'meta/pdSeq' : 'meta/apprSeq'; const m: any = (await s.get(key, { type: 'json' })) || { n: 0 }; m.n++; await s.setJSON(key, m); return `${kind === 'partner' ? 'PD' : 'GA'}-${String(m.n).padStart(4, '0')}`; }
function apprBal(a: any, before?: string) {   // balance now, or at the start of day `before`
  const L: any = {}; let wt = 0; if (!a || a.void) return { lines: L, wt: 0 };
  if (!before || a.date < before) { for (const [k, n] of Object.entries(a.lines || {})) L[k] = (L[k] || 0) + (n as number); wt = +a.wt || 0; }
  for (const e of a.events || []) { if (e.void || (before && e.date >= before)) continue; for (const [k, n] of Object.entries(e.lines || {})) L[k] = (L[k] || 0) - (n as number); wt -= +e.wt || 0; }
  for (const k of Object.keys(L)) if (!L[k]) delete L[k]; return { lines: L, wt: r3(Math.max(0, wt)) };
}
async function apprOpen(s: any, day?: string) {   // open approvals with balances (now and at the start of `day`)
  const all: any[] = await listJSON(s, 'appr/');
  return all.filter((a) => !a.void).map((a) => ({ no: a.no, kind: a.kind || 'grand', party: a.party || null, date: a.date, locId: a.locId, bal: apprBal(a), open0: day ? apprBal(a, day) : null })).filter((x) => Object.keys(x.bal.lines).length || x.bal.wt || (x.open0 && (Object.keys(x.open0.lines).length || x.open0.wt)));
}
async function refIndex(s: any, mv: any) { if (!mv.ref) return; const k = refKey(mv.ref); if (!k) return; const ix: any = (await s.get(`rx/${k}`, { type: 'json' })) || []; if (!ix.some((e: any) => e.id === mv.id)) { ix.push({ date: mv.date, id: mv.id }); await s.setJSON(`rx/${k}`, ix.slice(-200)); } }
const rid = () => crypto.randomBytes(5).toString('hex');
const now = () => Date.now();
// v1.68 combined Yamie Core app: sign-in comes from Yamie SOP; Core tells SOP when cash or counts are done.
const LINK = () => process.env.LINK_SECRET || '';
const SOP_URL = () => (process.env.SOP_URL || 'https://yamiesop.netlify.app').replace(/\/$/, '');
// v1.95 file types allowed on business documents
const DOC_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword', 'application/rtf', 'application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint', 'application/vnd.oasis.opendocument.presentation',
  'text/plain', 'application/zip', 'model/gltf-binary', 'model/gltf+json', 'model/stl', 'model/obj'];
async function tellSop(ev: any) {
  if (!LINK()) return;
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 4000);
    await fetch(SOP_URL() + '/api/link-event', { method: 'POST', headers: { 'content-type': 'application/json', 'x-link-secret': LINK() }, body: JSON.stringify(ev), signal: c.signal }).finally(() => clearTimeout(t));
  } catch {}
}
// Catch up: today's cash counts and finished stock counts SOP may have missed (sent again at most every 5 minutes; SOP ignores repeats).
let sopSyncAt = 0;
async function syncSopToday(s: any, today: string) {
  if (!LINK() || Date.now() - sopSyncAt < 5 * 60e3) return; sopSyncAt = Date.now();
  try {
    for (const b of (await s.list({ prefix: `cash/${today}/` })).blobs) {
      const r: any = await s.get(b.key, { type: 'json' }); if (!r || !(r.gt > 0)) continue;
      await tellSop({ type: r.shift === 'Morning' ? 'cash-morning' : 'cash-evening', stage: r.state === 'closed' ? 'verified' : 'counted', date: today, by: r.state === 'closed' ? r.verifiedByName : r.countedByName, note: `${r.counter}: ₹${(r.gt || 0).toLocaleString('en-IN')} counted by ${r.countedByName}${r.state === 'closed' ? '' : ' (not verified yet)'}` });
    }
    for (const b of (await s.list({ prefix: `ss/${today}/` })).blobs) {
      const x: any = await s.get(b.key, { type: 'json' }); if (!x || x.status !== 'done') continue;
      await tellSop({ type: x.round === 'evening' ? 'count-evening' : 'count-morning', date: today, by: x.finishedByName || 'Yamie Core', note: `${x.summary?.done ?? ''}/${x.summary?.locs ?? ''} verified, ${x.summary?.pending ?? 0} pending discrepancies` });
    }
  } catch {}
}

// ---------- auth ----------
async function secret(s: any) {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  let v = await s.get('meta/secret');
  if (!v) { v = crypto.randomBytes(32).toString('hex'); await s.set('meta/secret', v, { onlyIfNew: true }); v = await s.get('meta/secret'); }
  return v;
}
const hashPin = (pin: string, salt: string) => crypto.pbkdf2Sync(String(pin), salt, 20000, 32, 'sha256').toString('hex');
async function sign(s: any, payload: any) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', await secret(s)).update(body).digest('base64url');
  return body + '.' + sig;
}
async function verify(s: any, tok: string | null) {
  if (!tok) return null;
  const [body, sig] = tok.split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', await secret(s)).update(body).digest('base64url');
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (p.exp < now()) return null;
  return p;
}

// ---------- data ----------
// v1.18 cash: the opening for a morning count = the latest Evening chit (v1.89: closed, else draft) of that counter before the date (carried forward)
async function cashOpening(s: any, date: string, counter: string) {
  const slug = counter.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const { blobs } = await s.list({ prefix: 'cash/' });
  const all = blobs.map((b: any) => b.key).filter((k: string) => { const [, d, rest] = k.split('/'); return d < date && !rest.endsWith('_morning'); }).sort().reverse();
  // v1.89 the latest evening count counts as the opening even if it was only saved as a draft (flagged); v2.55 an empty ₹0 draft is skipped
  const pick = async (keys: string[]) => { for (const k of keys.slice(0, 20)) { const r = await s.get(k, { type: 'json' }); if (r?.state === 'closed' || (r && Number.isFinite(+r.gt) && +r.gt > 0)) return { id: r.id, date: r.date, gt: r.gt, denoms: r.denoms, coins: r.coins || 0, closedBy: r.verifiedByName, countedBy: r.countedByName, draft: r.state !== 'closed', counter: r.counter }; } return null; };
  const mine = await pick(all.filter((k: string) => k.split('/')[2].startsWith(slug + '_')));
  const any = await pick(all);
  // v1.91 if this counter's last evening is older than another counter's (the cash was counted under a different counter name), use the newest one and say which counter it came from
  if (any && (!mine || mine.date < any.date)) return { ...any, other: true };
  return mine;
}
async function getUsers(s: any) {
  let u = await s.get('cfg/users', { type: 'json' });
  if (!u) {
    const salt = rid();
    u = { users: [{ id: 'admin', name: 'Admin', role: 'admin', perms: ROLE_PERMS.admin, salt, pinHash: hashPin(process.env.ADMIN_PIN || '1986', salt), active: true }] };
    await s.setJSON('cfg/users', u, { onlyIfNew: true });
    u = await s.get('cfg/users', { type: 'json' });
  }
  if (!u.grand37) {   // v1.37 admin keeps everything; Grand staff permission is given per user
    u.grand37 = true; await s.setJSON('cfg/users', u);
  }
  if (!u.special36) {   // v1.36 bullion / Grand-Yamie boxes: admin + managers
    for (const x of u.users) if (x.role === 'manager' || x.role === 'admin') x.perms = [...new Set([...(x.perms || []), 'special'])];
    u.special36 = true; await s.setJSON('cfg/users', u);
  }
  if (!u.docsShare35) {   // v1.35: sharing documents is its own permission — everyone who could see documents keeps sharing
    for (const x of u.users) if ((x.perms || []).includes('docs') || x.role === 'admin') x.perms = [...new Set([...(x.perms || []), 'docsShare'])];
    u.docsShare35 = true; await s.setJSON('cfg/users', u);
  }
  if (!u.share30) {   // v1.31: sharing / downloading reports is a permission — admin and managers keep it
    for (const x of u.users) if (x.role === 'manager' || x.role === 'admin') x.perms = [...new Set([...(x.perms || []), 'share'])];
    u.share30 = true; await s.setJSON('cfg/users', u);
  }
  if (!u.docs19) {   // v1.19: managers can view business documents
    for (const x of u.users) if (x.role === 'manager' || x.role === 'admin') x.perms = [...new Set([...(x.perms || []), 'docs'])];
    u.docs19 = true; await s.setJSON('cfg/users', u);
  }
  if (!u.cash17) {   // v1.17: cash closing permissions for existing users
    for (const x of u.users) { const add = x.role === 'manager' ? ['cash', 'cashVerify'] : x.role === 'staff' ? ['cash'] : x.role === 'admin' ? ['cash', 'cashVerify'] : []; x.perms = [...new Set([...(x.perms || []), ...add])]; }
    u.cash17 = true; await s.setJSON('cfg/users', u);
  }
  return u.users as any[];
}
// v1.74 security helpers
const TRIVIAL = (pin: string) => /^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin) || pin === '1986';   // all-same digit, sequences, the factory admin PIN
const TOKEN_MS = 7 * 864e5;
const issue = async (s: any, u: any, mc = false) => sign(s, { uid: u.id, exp: now() + TOKEN_MS, v: u.tv || 0, ...(mc ? { mc: 1 } : {}) });
const clientIp = (req: Request) => (req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || 'unknown').trim();
const sha = (x: string) => crypto.createHash('sha256').update(x).digest('hex').slice(0, 24);
/** append-only audit trail: who did what, when (never stores PINs or secrets) */
async function audit(s: any, who: any, act: string, detail: any = {}) {
  try { const at = now(); await s.setJSON(`aud/${istDate()}/${at}-${rid().slice(0, 5)}`, { at, by: who?.id || 'system', byName: who?.name || 'system', act, ...detail }); } catch {}
}
const pubUser = (u: any) => ({ id: u.id, name: u.name, role: u.role, perms: u.perms, active: u.active !== false, phone: u.phone || '', settingsOff: Array.isArray(u.settingsOff) ? u.settingsOff : [] });
async function getSettings(s: any) {
  const raw: any = (await s.get('cfg/settings', { type: 'json' })) || {};
  if (!raw.erpPc254) {   // v2.54 one-time: ERP matching switches to Pc (admin can still choose Lbl in Settings); today's upload follows
    raw.erpBasis = 'pcs'; raw.erpPc254 = true; await s.setJSON('cfg/settings', raw);
    const d = istDate(); const e: any = await s.get(`erp/${d}`, { type: 'json' }); if (e && e.basis !== 'pcs') { e.basis = 'pcs'; await s.setJSON(`erp/${d}`, e); }
  }
  const st: any = { ...DEFAULT_SETTINGS, ...raw };
  applyJewelleryTypes(st); st.jtypes = [...JTYPES];   // v1.28 admin-managed jewellery types
  st.mainLocs = mainLocsOf(st); st.areas = st.mainLocs.map((m: any) => m.name);   // v1.29 main → sub locations
  st.subDisplays = [...new Set(st.mainLocs.flatMap((m: any) => (m.subs || []).map((x: any) => x.name)))];
  if (Array.isArray(st.purities) && !st.purities.includes('925')) st.purities = [...st.purities.filter((p: string) => !['Silver', 'Mixed'].includes(p)), '925', ...st.purities.filter((p: string) => ['Silver', 'Mixed'].includes(p))];   // v1.13 silver
  return st;
}
async function getLocs(s: any) {
  let l = await s.get('cfg/locs', { type: 'json' });
  if (!l) {
    const seed = buildSeed();
    const today = istDate();
    await s.setJSON(`day/${today}`, { date: today, opening: seed.opening, status: 'open', createdAt: now(), seeded: true }, { onlyIfNew: true });
    await s.setJSON('cfg/locs', { locs: seed.locs }, { onlyIfNew: true });
    l = await s.get('cfg/locs', { type: 'json' });
  }
  // v1.13: lab-grown (CVD) trays become the new jewellery type Tanih - CVD Jewellery — once
  if (!l.mig13) {
    for (const x of l.locs) if (x.cat === 'Lab-grown' && (x.jtype === 'Diamond Jewellery' || x.jtype === undefined)) x.jtype = 'Tanih - CVD Jewellery';
    l.mig13 = true; await s.setJSON('cfg/locs', l);
  }
  // v1.29: main locations Counter Display / Buffer Tray / Buffer Boxes / Grand Jewellers with sub locations — move older locations once
  if (!l.mig29) {
    const st = await getSettings(s);
    for (const x of l.locs) { const p = placeLoc29(x, st); if (p) { x.area = p.area; x.sub = p.sub; if (p.spot) x.spot = p.spot; } }
    l.mig29 = true; await s.setJSON('cfg/locs', l);
  }
  // v1.42: mixed boxes get their own sub location "Buffer Boxes › Mixed" so the item-count table shows them as a column
  if (!l.mig42) {
    const raw = (await s.get('cfg/settings', { type: 'json' })) || {}; const st = await getSettings(s); const ml = JSON.parse(JSON.stringify(st.mainLocs));
    const bb = ml.find((m: any) => m.name === 'Buffer Boxes'); let n = 0;
    if (bb) { bb.subs ||= []; if (!bb.subs.some((x: any) => x.name === 'Mixed')) { const gi = bb.subs.findIndex((x: any) => x.name === 'Gold boxes'); bb.subs.splice(gi + 1, 0, { name: 'Mixed' }); await s.setJSON('cfg/settings', { ...raw, mainLocs: ml }); }
      for (const x of l.locs) if (x.sec === 'box' && x.area === 'Buffer Boxes' && (String(x.boxNo || '').toUpperCase() === 'MIX' || /\bmix(ed)?\b/i.test(x.name || ''))) { x.sub = 'Mixed'; n++; } }
    l.mig42 = true; await s.setJSON('cfg/locs', l);
  }
  // v1.54: six main locations — Counter Display · Shelf Display · Floating Counters · Buffer Trays · Buffer Boxes · Grand Location;
  // classifications in the order Gold · Diamond Studded · Lab-grown Diamond · Platinum · Silver with their full names — once
  if (!l.mig54) {
    const raw: any = (await s.get('cfg/settings', { type: 'json' })) || {}; const st = await getSettings(s); const ml: any[] = JSON.parse(JSON.stringify(st.mainLocs));
    const at = (n: string) => ml.findIndex((m: any) => m.name === n);
    const mv = (fa: string, fs: string | null, ta: string, ts = '') => { for (const x of l.locs) if (x.area === fa && (fs === null || (x.sub || '') === fs)) { x.area = ta; x.sub = ts; } };
    const renKeep = (from: string, to: string) => { const i = at(from); if (i >= 0 && at(to) < 0) { ml[i].name = to; for (const x of l.locs) if (x.area === from) x.area = to; } };
    const cd = ml[at('Counter Display')];
    if (cd) {
      const sh = (cd.subs || []).find((x: any) => /^shel/i.test(x.name));
      if (at('Shelf Display') < 0) ml.splice(at('Counter Display') + 1, 0, { name: 'Shelf Display', kind: 'counter', subs: [] });
      if (sh) { mv('Counter Display', sh.name, 'Shelf Display'); cd.subs = cd.subs.filter((x: any) => x !== sh); }
      if (at('Floating Counters') < 0) ml.splice(at('Shelf Display') + 1, 0, { name: 'Floating Counters', kind: 'counter', subs: [] });
      for (const x of l.locs) if (x.sec === 'counter' && x.area === 'Counter Display' && /free.?standing|floating/i.test(`${x.spot || ''} ${x.group || ''} ${x.name || ''}`)) { x.area = 'Floating Counters'; x.sub = ''; }
      if ((cd.subs || []).length === 1 && /^counters?$/i.test(cd.subs[0].name)) { mv('Counter Display', cd.subs[0].name, 'Counter Display'); cd.subs = []; }
    }
    renKeep('Buffer Tray', 'Buffer Trays'); renKeep('Grand Jewellers', 'Grand Location');
    const ORDER = ['Counter Display', 'Shelf Display', 'Floating Counters', 'Buffer Trays', 'Buffer Boxes', 'Grand Location'];
    ml.sort((a: any, b: any) => { const ia = ORDER.indexOf(a.name), ib = ORDER.indexOf(b.name); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    const B = ['Plain Gold Jewellery', 'Diamond Jewellery', 'Tanih - CVD Jewellery', 'Platinum', 'Silver'];
    const jl = { ...(raw.jtLabels || {}) }, js = { ...(raw.jtShort || {}) }; for (const k of B) { delete jl[k]; delete js[k]; }
    const jo = [...B, ...((raw.jtOrder || []).filter((j: string) => !B.includes(j)))];
    await s.setJSON('cfg/settings', { ...raw, mainLocs: ml, jtLabels: jl, jtShort: js, jtOrder: jo });
    l.mig54 = true; await s.setJSON('cfg/locs', l);
  }
  // v1.8: Main location / Sub display / Jewellery type — fill in once for older locations
  if (l.locs.some((x: any) => x.jtype === undefined)) {
    for (const x of l.locs) if (x.jtype === undefined) Object.assign(x, deriveLocMeta(x));
    await s.setJSON('cfg/locs', l);
  }
  return l.locs as any[];
}
async function listJSON(s: any, prefix: string) {
  const { blobs } = await s.list({ prefix });
  const out = await Promise.all(blobs.map((b: any) => s.get(b.key, { type: 'json' })));
  return out.filter(Boolean);
}
// v2.33 shop-location documents rarely change: keep the small list for a minute per running instance (cleared whenever a document is saved or deleted)
let docsMemo: { at: number; v: any[] } | null = null;
async function shopLocsCached(s: any) {
  if (docsMemo && Date.now() - docsMemo.at < 60e3) return docsMemo.v;
  const v = (await listJSON(s, 'doc/')).filter((x: any) => x.type === 'Shop Location' && x.place).map((x: any) => ({ id: x.id, title: x.title, type: x.type, place: x.place }));
  docsMemo = { at: Date.now(), v }; return v;
}
// v2.35 every stock transaction gets its own number (T + date + running no. of the day, e.g. T261222-0007). The number is claimed with a write-if-new marker, so two phones saving at the same moment can never get the same one.
async function txnNo(s: any, date: string, id: string) {
  const ymd = date.slice(2).replace(/-/g, ''); let n = (await s.list({ prefix: `seq/${date}/` })).blobs.length + 1;
  for (let i = 0; i < 50; i++, n++) { const r: any = await s.setJSON(`seq/${date}/${String(n).padStart(4, '0')}`, { id, at: now() }, { onlyIfNew: true }); if (!r || r.modified !== false) return `T${ymd}-${String(n).padStart(4, '0')}`; }
  return `T${ymd}-${id.slice(-6)}`;
}
async function dayKeys(s: any) {
  const { blobs } = await s.list({ prefix: 'day/' });
  return blobs.map((b: any) => b.key.slice(4)).sort();
}
async function loadDay(s: any, date: string, round?: string) {
  const [day, mvs, counts] = await Promise.all([
    s.get(`day/${date}`, { type: 'json' }), listJSON(s, `mv/${date}/`), listJSON(s, `ct/${date}/`),
  ]);
  mvs.sort((a: any, b: any) => a.at - b.at);
  // Two compulsory counts a day: 'morning' then 'evening'. Checks always use the current round.
  const r = round || day?.round || 'morning';
  return { day, mvs, counts: counts.filter((c: any) => (c.round || 'morning') === r), allCounts: counts, round: r };
}
// v2.33 count save: only the counts of this one location are read (not every count of the day)
async function loadDayLoc(s: any, date: string, locId: string) {
  const [day, mvs, cts] = await Promise.all([s.get(`day/${date}`, { type: 'json' }), listJSON(s, `mv/${date}/`), listJSON(s, `ct/${date}/${locId}/`)]);
  mvs.sort((a: any, b: any) => a.at - b.at);
  const r = day?.round || 'morning';
  return { day, mvs, counts: cts.filter((c: any) => (c.round || 'morning') === r) };
}
function roundsDone(locs: any[], day: any, mvs: any[], morning: any[], evening: any[], settings: any) {
  // v1.60 only the categories each period has to count (counting configuration); a period that is off is not required
  const cc = ccOf(settings);
  const one = (cs: any[], period: string, staleOk: boolean) => {
    const req = periodCats(cc, period); if (!req.length) return { off: true, done: 0, locs: 0, var: 0, cats: {} };
    const sm = summarize(locs, day.opening, mvs, cs, settings); const cats: any = {}; let done = 0, n = 0, v = 0;
    for (const k of req) { const X = sm.sec[k] || { locs: 0, pending: 0, stale: 0, var: 0 }; const d = X.locs - X.pending - (staleOk ? 0 : X.stale); cats[k] = { done: d, locs: X.locs, var: X.var + (staleOk ? X.stale : 0) }; done += d; n += X.locs; v += cats[k].var; }
    if (period === 'evening') for (const l of locs) { if (l.active === false || req.includes(l.sec) || !movedToday(mvs, l.id)) continue; const st = sm.status[l.id]?.state; n++; if (st && st !== 'pending' && st !== 'stale') done++; if (st === 'var') v++; }   // v2.48 moved today → must be counted
    return { done, locs: n, var: v, cats };
  };
  // morning: stale is fine (stock moved later in the day) — it was counted
  return { morning: one(morning, 'morning', true), evening: one(evening, 'evening', false) };
}
function daySummaryLine(locs: any[], day: any, mvs: any[], counts: any[], settings: any) {
  const sm = summarize(locs, day.opening, mvs, counts, settings);
  return { opening: sm.total.opening, closing: sm.total.expected, in: sm.total.in, out: sm.total.out, checked: sm.total.locs - sm.total.pending, locs: sm.total.locs, variances: sm.total.var + sm.total.stale, sec: Object.fromEntries(Object.entries(sm.sec).map(([k, v]: any) => [k, { opening: v.opening, closing: v.expected, var: v.var + v.stale, checked: v.locs - v.pending, locs: v.locs, wt: v.wtExpected }])) };
}
// v1.74 server-side day-closure readiness: everything that must be true before the business day can be locked
const WAIVE_KEYS = ['morning', 'cashm', 'movements', 'evening', 'cash', 'erpphoto', 'erp', 'diffs', 'transfers', 'sessions', 'ck:morning', 'ck:evening', 'close'];
async function dayReadiness(s: any, date: string) {
  const locs = await getLocs(s); const settings = await getSettings(s); const d = await loadDay(s, date, 'evening'); const cc = ccOf(settings);
  const items: any[] = []; const add = (key: string, label: string, ok: boolean, detail: string, extra: any = {}) => items.push({ key, label, ok, detail, ...extra });
  const rd = roundsDone(locs, d.day, d.mvs, d.allCounts.filter((c: any) => (c.round || 'morning') === 'morning'), d.allCounts.filter((c: any) => c.round === 'evening'), settings);
  if (!rd.morning.off) add('morning', 'Morning stock count', rd.morning.done >= rd.morning.locs, `${rd.morning.done}/${rd.morning.locs} verified`);
  add('movements', 'Stock movements confirmed', !!d.day.mvConfirm || (d.day.round || 'morning') === 'evening', d.day.mvConfirm ? (d.day.mvConfirm.none ? 'none today' : `${d.day.mvConfirm.count} confirmed`) : 'not confirmed');
  if (!rd.evening.off) add('evening', 'Evening stock count', (d.day.round || 'morning') === 'evening' && rd.evening.done >= rd.evening.locs, (d.day.round || 'morning') === 'evening' ? `${rd.evening.done}/${rd.evening.locs} verified` : 'not started');
  // unresolved stock differences (a mismatch waits for a manager to approve or recount)
  const per = !rd.evening.off ? 'evening' : 'morning'; const cats = periodCats(cc, per);
  const sm = summarize(locs, d.day.opening, d.mvs, per === 'evening' ? d.counts : d.allCounts.filter((c: any) => (c.round || 'morning') === 'morning'), settings);
  const open = locs.filter((l: any) => cats.includes(l.sec) && ['var', 'stale'].includes(sm.status[l.id]?.state) && l.active !== false).map((l: any) => ({ id: l.id, name: l.name, state: sm.status[l.id].state }));
  add('diffs', 'Stock differences resolved', open.length === 0, open.length ? `${open.length} waiting for approval / recount` : 'none', { list: open.slice(0, 40) });
  { const tr = d.mvs.filter((m: any) => m.kind === 'move' && !m.void && m.recv && m.recv.state === 'pending'); const dp = d.mvs.filter((m: any) => m.recv && m.recv.state === 'disputed' && !m.recv.settled);
    add('transfers', 'Transfers received', tr.length === 0, tr.length ? `${tr.length} waiting for the receiving side` : dp.length ? `none waiting (${dp.length} reported as different)` : 'none waiting'); }
  const ses = (await listJSON(s, `ss/${date}/`)).filter((x: any) => x.status === 'active');
  add('sessions', 'No count session left open', ses.length === 0, ses.length ? `${ses.length} open (${ses.map((x: any) => x.no).join(', ')})` : 'none', { list: ses.map((x: any) => ({ id: x.id, no: x.no, by: x.by, at: x.at })) });
  // cash: every chit of the day closed (independently verified); evening closing present with the ERP photo
  const chits = await listJSON(s, `cash/${date}/`); const ev = chits.filter((c: any) => c.shift === 'Evening'); const unclosed = chits.filter((c: any) => c.state !== 'closed');
  const photoReq = settings.cashPhotoReq !== false; const noPhoto = ev.filter((c: any) => c.state === 'closed' && photoReq && !c.erpPhoto);
  add('cash', 'Cash closed and verified', ev.some((c: any) => c.state === 'closed') && !unclosed.length, !chits.length ? 'no cash count today' : unclosed.length ? `${unclosed.length} chit${unclosed.length > 1 ? 's' : ''} not verified` : `${ev.filter((c: any) => c.state === 'closed').length} evening closing verified`, { list: unclosed.map((c: any) => ({ id: c.id, name: `${c.counter} · ${c.shift}`, state: c.state })) });
  add('erpphoto', 'ERP report photo uploaded', !photoReq || (ev.some((c: any) => c.state === 'closed') && !noPhoto.length), noPhoto.length ? `${noPhoto.length} closing without photo` : !photoReq ? 'not required' : ev.some((c: any) => c.state === 'closed') ? 'attached' : 'after the cash closing');
  const erp = await s.get(`erp/${date}`, { type: 'json' }); const ec = await erpCmp(s, erp, locs, d.day, d.mvs, d.counts, settings);
  add('erp', 'ERP stock total matches', !ec.entered || ec.matched, !ec.entered ? 'not entered' : ec.matched ? 'matched' : `difference ${ec.total.diff > 0 ? '+' : ''}${ec.total.diff}`);
  for (const i of items) { const w = d.day?.waived?.[i.key] || (i.key === 'erpphoto' && d.day?.waived?.cash); if (!i.ok && w) { i.ok = true; i.waived = w; i.detail = `closed by admin (${w.byName}) — ${w.reason}`; } }   // v2.03 admin override
  const blocking = items.filter((i) => !i.ok);
  return { date, ready: blocking.length === 0, items, blocking: blocking.map((i) => i.key) };
}
async function closeDay(s: any, date: string, by: string, auto = false) {
  const locs = await getLocs(s); const settings = await getSettings(s);
  const { day, mvs, counts, allCounts } = await loadDay(s, date, 'evening');
  if (!day || day.status === 'closed') return day;
  const mc = allCounts.filter((c: any) => (c.round || 'morning') === 'morning');
  day.closing = closingVerified(locs, day.opening, mvs, counts, settings);
  day.summary = daySummaryLine(locs, day, mvs, counts, settings);
  day.summary.rounds = roundsDone(locs, day, mvs, mc, counts, settings);
  const erp = await s.get(`erp/${date}`, { type: 'json' });
  const ec = await erpCmp(s, erp, locs, day, mvs, counts, settings);
  day.summary.erp = { entered: ec.entered, matched: ec.matched, app: ec.total.app, pcs: ec.total.pcs, lbl: ec.total.lbl, diff: ec.total.diff };
  day.status = 'closed'; day.closedAt = now(); day.closedBy = by; day.autoClosed = auto;
  if (auto) { try { const rp = await dayReadiness(s, date); day.autoCloseNote = rp.items.filter((i: any) => !i.ok).map((i: any) => `${i.label}: ${i.detail}`); } catch {} }   // v1.74 a day closed by the system at midnight keeps a record of what was still open
  await s.setJSON(`day/${date}`, day);
  return day;
}
async function ensureToday(s: any) {
  await getLocs(s);
  const today = istDate();
  const cur = await s.get(`day/${today}`, { type: 'json' });
  if (cur) return cur;
  const keys = (await dayKeys(s)).filter((k: string) => k < today);
  let opening = {};
  if (keys.length) {
    const prevDate = keys[keys.length - 1];
    let prev = await s.get(`day/${prevDate}`, { type: 'json' });
    if (prev.status !== 'closed') prev = await closeDay(s, prevDate, 'system', true);
    opening = prev.closing || {};
  }
  await s.setJSON(`day/${today}`, { date: today, opening, status: 'open', createdAt: now(), cc: ccOf(await getSettings(s)) }, { onlyIfNew: true });   // v1.60 the day's counting configuration snapshot
  return s.get(`day/${today}`, { type: 'json' });
}
const erpWhich = (erp: any, date: string) => (erp?.reportDate && erp.reportDate < date ? 'opening' : 'closing');
async function erpCmp(s: any, erp: any, locs: any[], day: any, mvs: any[], counts: any[], settings: any) {   // v2.56 approvals at Grand count as our stock
  const ap = await apprOpen(s, day.date); const w = erpWhich(erp, day.date);
  return erpCompare(erp, locs, summarize(locs, day.opening, mvs, counts, settings), settings, w, day.opening, ap.map((x) => ({ kind: x.kind, locId: x.locId, lines: (w === 'opening' ? x.open0 : x.bal)?.lines || {} })));
}
async function addAlert(s: any, a: any) {
  const date = istDate(); const at = now();
  const rec = { id: `${at}-${rid()}`, date, at, ...a };
  await s.setJSON(`al/${date}/${rec.id}`, rec);
  return rec;
}

// ---------- handler ----------
// v1.74 a double tap or a retried request with identical content within a few seconds returns the first result instead of saving twice
const DEDUPE = new Set(['move', 'txns', 'count', 'cash/save', 'session/start', 'moves/confirm', 'cash/recount', 'move/void', 'move/receive', 'count/reset', 'loc/merge']);
export default async (req: Request) => {
  if (req.method === 'POST') {
    const path = new URL(req.url).pathname.replace(/^\/api\//, '');
    if (DEDUPE.has(path)) {
      const raw = await req.text(); const s = store();
      // v1.74 phase 6: a phone that lost the connection re-sends the same client id (x-cid) — it is applied once, whenever it arrives
      const cid = (req.headers.get('x-cid') || '').replace(/[^\w-]/g, '').slice(0, 64);
      const key = cid ? `idem/c-${sha(cid)}` : `idem/${sha((req.headers.get('authorization') || '') + '|' + path + '|' + raw)}`;
      const hit: any = await s.get(key, { type: 'json' }).catch(() => null);
      if (hit && (cid || now() - hit.at < 6000)) return new Response(hit.text, { status: hit.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-duplicate': '1' } });
      const res = await handle(new Request(req.url, { method: 'POST', headers: req.headers, body: raw }));
      if (res.status === 200) { const text = await res.clone().text(); await s.setJSON(key, { at: now(), status: 200, text }).catch(() => {}); }
      return res;
    }
  }
  return handle(req);
};
const handle = async (req: Request) => {
  const s = store();
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const method = req.method;
  const body: any = method === 'POST' ? await req.json().catch(() => ({})) : {};

  try {
    // ----- public -----
    if (path === 'login-list') {
      const users = await getUsers(s);
      return J({ users: users.filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, role: u.role })), settings: { shopName: (await getSettings(s)).shopName } });
    }
    // v1.69 move to the merged Yamie Core (one database): the new site pulls every key, page by page (LINK_SECRET).
    if (path === 'link-export' && method === 'GET') {
      const sec = LINK(), got = req.headers.get('x-link-secret') || '';
      if (!sec || got.length !== sec.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(sec))) return err('Not allowed', 403);
      const keys = (await s.list()).blobs.map((b: any) => b.key).sort();
      let i = Math.max(0, +(url.searchParams.get('from') || 0)), size = 0; const items: any[] = [];
      while (i < keys.length && size < 3_000_000 && items.length < 400) {
        const e = await s.getWithMetadata(keys[i], { type: 'arrayBuffer' });
        if (e) { const b64 = Buffer.from(e.data as ArrayBuffer).toString('base64'); size += b64.length; items.push({ k: keys[i], b: b64, m: e.metadata || {} }); }
        i++;
      }
      return J({ total: keys.length, next: i < keys.length ? i : null, items });
    }
    if (path === 'sso' && method === 'POST') {
      // A pass signed by Yamie SOP (LINK_SECRET). Matched to a Core user by link, else by name; the owner signs in as admin.
      const sec = LINK(); if (!sec) return err('Sign-in from Yamie SOP is not set up (LINK_SECRET)', 503);
      const [b64, sig] = String(body.ticket || '').split('.');
      const good = b64 && sig ? crypto.createHmac('sha256', sec).update(b64).digest('base64url') : '';
      if (!good || good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return err('Sign-in pass not valid', 403);
      const t = JSON.parse(Buffer.from(b64, 'base64url').toString());
      if (!t.exp || t.exp < now()) return err('Sign-in pass expired. Open it again.', 403);
      const all = await getUsers(s); const act = all.filter((u) => u.active !== false);
      const norm = (x: string) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
      let u = act.find((x) => x.sopId === t.sid) || (t.role === 'owner' || t.role === 'partner' ? act.find((x) => x.role === 'admin' && norm(x.name) === norm(t.name)) || act.find((x) => x.role === 'admin') : null) || act.find((x) => norm(x.name) === norm(t.name));
      if (!u) return err(`${t.name} has no Yamie Core user yet. An admin adds one in Settings › Users with the same name.`, 403);
      if (u.sopId !== t.sid) { const doc = await s.get('cfg/users', { type: 'json' }); const x = doc.users.find((y: any) => y.id === u.id); if (x) { x.sopId = t.sid; await s.setJSON('cfg/users', doc); } }
      const token = await issue(s, u);
      return J({ token, user: pubUser(u) });
    }
    if (path === 'login' && method === 'POST') {
      const users = await getUsers(s);
      const ipKey = `lock/ip-${sha(clientIp(req))}`; const ipl: any = (await s.get(ipKey, { type: 'json' })) || { n: 0, since: now() };
      if (now() - ipl.since > 10 * 60000) { ipl.n = 0; ipl.since = now(); }
      if (ipl.n >= 30) return err('Too many attempts from this device. Wait a few minutes.', 429);
      const u = users.find((x) => x.id === body.userId && x.active !== false);
      if (!u) { ipl.n++; await s.setJSON(ipKey, ipl); return err('Unknown user', 401); }
      const lk: any = (await s.get(`lock/${u.id}`, { type: 'json' })) || { n: 0, until: 0, lvl: 0 };
      if (lk.until > now()) return err(`Too many wrong PINs. Try again in ${Math.ceil((lk.until - now()) / 60000)} min.`, 429);
      if (hashPin(body.pin, u.salt) !== u.pinHash) {
        ipl.n++; await s.setJSON(ipKey, ipl);
        lk.n++;
        if (lk.n >= 5) { lk.lvl = (lk.lvl || 0) + 1; const mins = [5, 15, 60, 240][Math.min(lk.lvl - 1, 3)]; lk.until = now() + mins * 60000; lk.n = 0; await audit(s, u, 'login-locked', { minutes: mins }); }   // lock time grows with repeated lockouts
        await s.setJSON(`lock/${u.id}`, lk);
        return err('Wrong PIN', 401);
      }
      await s.delete(`lock/${u.id}`);
      const mc = u.id === 'admin' && String(body.pin) === '1986';   // v1.74 the factory admin PIN must be changed before anything else
      if (mc) await audit(s, u, 'login-default-pin', {});
      const token = await issue(s, u, mc);
      return J({ token, user: pubUser(u), mustChangePin: mc });
    }

    // ----- authenticated -----
    const tok = (req.headers.get('authorization') || '').replace(/^Bearer /, '') || (path.startsWith('img/') ? url.searchParams.get('t') : null);   // v1.74 a token in the URL only for photo links
    const p = await verify(s, tok);
    if (!p) return err('Please log in again', 401);
    const users = await getUsers(s);
    const me = users.find((u) => u.id === p.uid && u.active !== false);
    if (!me) return err('User disabled', 401);
    if ((p.v || 0) !== (me.tv || 0)) return err('Please log in again', 401);   // v1.74 PIN changed / reset → old sessions end
    if (p.mc && path !== 'me/pin') return err('Change the default PIN first', 403);
    const can = (perm: string) => me.role === 'admin' || (me.perms || []).includes(perm);
    const need = (perm: string) => { if (!can(perm)) throw Object.assign(new Error(`No permission: ${PERMS[perm as keyof typeof PERMS] || perm}`), { status: 403 }); };
    const today = istDate();

    // v2.25 (18-Dec-2026) gold rates moved here from Yamie SOP. SOP still does the announcement (phones, voice),
    // the kiosk + Shopify publish and its checklist ticks; Core sends the rates there with the link secret.
    if (path === 'rates' || path === 'rates/publish') {
      if (!LINK()) return err('Gold rates need the link to Yamie SOP (LINK_SECRET)', 503);
      const call = async (m: string, b?: any) => {
        const c = new AbortController(); const t = setTimeout(() => c.abort(), 25000);
        try {
          const r = await fetch(SOP_URL() + '/api/link-rate', { method: m, headers: { 'content-type': 'application/json', 'x-link-secret': LINK() }, body: b ? JSON.stringify(b) : undefined, signal: c.signal });
          const j: any = await r.json().catch(() => ({}));
          if (!r.ok) throw Object.assign(new Error(j.error || `Yamie SOP answered ${r.status}`), { status: r.status === 403 ? 502 : r.status });
          return j;
        } catch (e: any) { if (e?.name === 'AbortError') throw Object.assign(new Error('Yamie SOP did not answer — try again'), { status: 504 }); throw e; }
        finally { clearTimeout(t); }
      };
      if (method === 'GET') return J(await call('GET'));
      need('rates');
      if (path === 'rates/publish') return J(await call('POST', { publish: String(body.id || '').slice(0, 40), by: me.name, uid: me.id }));
      const rates: Record<string, number> = {};
      for (const k of ['k22', 'k18', 'k14', 'k9', 'pt', 'ag']) { const v = body.rates?.[k]; if (v === '' || v == null) continue; const n = Math.round(Number(v) * 100) / 100; if (!(n > 0 && n < 1e6)) return err('Enter rates in rupees per gram'); rates[k] = n; }
      if (!rates.k22 && !rates.k18) return err('Enter at least the 22K or 18K rate');
      const j = await call('POST', { rates, note: String(body.note || '').trim().slice(0, 120), by: me.name, uid: me.id });
      await audit(s, me, 'rates-announced', { rates, id: j.id });
      return J(j);
    }

    if (path.startsWith('img/') && method === 'GET') {
      const key = path.slice(4).replace(/[^a-z0-9-]/gi, '');
      const e = await s.getWithMetadata(`img/${key}`, { type: 'arrayBuffer' });
      if (e === null) return new Response('Not found', { status: 404 });
      if ((e.metadata as any)?.doc && !can('docs') && !can('docsEdit')) return new Response('No permission', { status: 403 });
      if ((e.metadata as any)?.cash && !can('cash') && !can('cashVerify') && !can('reports')) return new Response('No permission', { status: 403 });
      const nm = (e.metadata as any)?.name ? encodeURIComponent((e.metadata as any).name) : '';   // v1.95 file name for downloads (?dl=1)
      return new Response(e.data as ArrayBuffer, { headers: { 'content-type': (e.metadata as any)?.type || 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', ...(nm ? { 'content-disposition': `${url.searchParams.get('dl') ? 'attachment' : 'inline'}; filename*=UTF-8''${nm}` } : {}) } });
    }

    if (path === 'state') {
      // v2.33 speed: the once-a-day jobs and every independent read now run side by side instead of one after another
      const bg = Promise.all([runDocReminders(s).catch(() => {}), syncSopToday(s, today)]);
      const date = url.searchParams.get('date') || today;
      if (date > today) return err('That date has not started yet');
      if (date === today) await ensureToday(s);
      const isMgrS = me.role === 'admin' || can('accept');
      const [locs, settings, d, days, alerts, rpSent, grandDE, shopLocs, claims, prevDay, sessErp] = await Promise.all([
        getLocs(s), getSettings(s), loadDay(s, date), dayKeys(s),
        (async () => { let a = { unread: 0 }; if (can('alerts')) { const [seen, list] = await Promise.all([s.get(`seen/${me.id}`), listJSON(s, `al/${today}/`)]); a.unread = list.filter((x: any) => x.at > +(seen || 0) && x.by !== me.id).length; } return a; })(),
        can('share') ? listJSON(s, `rps/${today}/`) : Promise.resolve([]),
        can('special') || can('grandBul') ? s.get(`sxd/gbul/${today}`, { type: 'json' }).then((x: any) => x || false) : Promise.resolve(null),   // v1.37 Grand bullion day-end received?
        shopLocsCached(s),   // v1.33 everyone can share the shop location
        date === today ? listJSON(s, `cl/${today}/`).then((l: any[]) => l.filter((c: any) => now() - c.at < CLAIM_MS)) : Promise.resolve([]),   // v1.56 who is counting what right now
        (async () => {   // v1.94 the previous day: evening count / evening cash left unfinished → admin / manager can reopen it for late completion
          if (!(date === today && isMgrS)) return null;
          const pk = (await dayKeys(s)).filter((k: string) => k < today).slice(-1)[0]; if (!pk) return null;
          const [pd, cr]: any[] = await Promise.all([s.get(`day/${pk}`, { type: 'json' }), listJSON(s, `cash/${pk}/`)]);
          const ev = pd?.summary?.rounds?.evening || null; const eveCash = cr.filter((r: any) => r.shift !== 'Morning');
          return { date: pk, status: pd?.status, autoClosed: !!pd?.autoClosed, ev: ev ? { done: ev.done, locs: ev.locs, off: !!ev.off } : null, late: pd?.late || null, dismissed: pd?.lateDismissed || null,
            cashEve: { n: eveCash.length, closed: eveCash.filter((r: any) => r.state === 'closed').length } };
        })(),
        Promise.all([listJSON(s, `ss/${date}/`), s.get(`erp/${date}`, { type: 'json' })]),
      ]);
      if (!d.day) return err(`No stock record for ${date}`, 404);
      const [sessions, erp] = sessErp;
      await bg;
      if (date === today && d.day.status !== 'closed') { try {   // v1.60 reminders before the deadline and overdue alerts for counting periods that are on
        const cc = ccOf(settings); const hm = new Date(now() + 5.5 * 3600e3).toISOString().slice(11, 16); const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
        const rd = roundsDone(locs, d.day, d.mvs, d.allCounts.filter((c: any) => (c.round || 'morning') === 'morning'), d.allCounts.filter((c: any) => c.round === 'evening'), settings);
        const flags = { ...(d.day.ccAlerts || {}) }; let ch = false;
        for (const k of ['morning', 'evening']) { const P = cc[k]; const R = (rd as any)[k]; if (!P.on || R.off || R.done >= R.locs) continue;
          const nm = k === 'morning' ? 'Morning count' : 'Evening count'; const left = mins(P.due) - mins(hm);
          if (P.remind && left <= P.remind && left > 0 && !flags[k + 'R']) { flags[k + 'R'] = 1; ch = true; await addAlert(s, { type: 'info', title: `⏰ ${nm} due at ${P.due}`, body: `${R.done}/${R.locs} verified — ${left} min left.`, by: 'system' }); }
          if (left <= 0 && !flags[k + 'O']) { flags[k + 'O'] = 1; ch = true; await addAlert(s, { type: 'variance', title: `${nm} overdue`, body: `Deadline ${P.due} passed — ${R.done}/${R.locs} verified.`, by: 'system' }); }
        }
        if (ch) { d.day.ccAlerts = flags; await s.setJSON(`day/${today}`, d.day); }
      } catch {} }
      const parties = ((await s.get('cfg/parties', { type: 'json' })) as any)?.list || [];   // v2.52
      const appr = await apprOpen(s, date);   // v2.56 stock at Grand Jewellers on approval
      return J({ appr, parties, prevDay, today, date, day: d.day, mvs: d.mvs, counts: d.allCounts, sessions, erp, claims, locs, settings, me: pubUser(me), alerts, days, rpSent, shopLocs, grandDE, userNames: Object.fromEntries(users.map((u) => [u.id, u.name])) });
    }

    // helpers needing an open day
    // v1.94 a past day reopened by an admin / manager for a late evening count and / or evening cash (store rush, early closure, power failure…)
    const lateDay = async (date: string, kind = 'stock') => {
      const d: any = /^\d{4}-\d{2}-\d{2}$/.test(date) ? await s.get(`day/${date}`, { type: 'json' }) : null;
      if (!d || !d.late?.open || !d.late[kind]) throw Object.assign(new Error(`${date} is not open for a late ${kind === 'cash' ? 'evening cash closing' : 'evening count'} — ask the admin or a manager to reopen it.`), { status: 409 });
      return d;
    };
    const isMgr = () => me.role === 'admin' || can('accept');
    const openDay = async (date: string) => {
      if (date !== today) throw Object.assign(new Error('Only today can be changed'), { status: 400 });
      const day = await ensureToday(s);
      if (day.status === 'closed') throw Object.assign(new Error('Today is closed. Ask admin to reopen.'), { status: 400 });
      return day;
    };

    // v1.56 "counting now" claim from a phone — renew every minute while the count screen is open; release on close
    if (path === 'claim' && method === 'POST') {
      const LD = body.date && body.date < today ? await lateDay(body.date) : null; const wd = LD ? body.date : today;   // v1.94 late evening count on a reopened past day
      need('count'); if (!LD) await openDay(body.date || wd);
      const locId = String(body.locId || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40); if (!locId) return err('Unknown location');
      const key = `cl/${wd}/${locId}`; const cur: any = await s.get(key, { type: 'json' });
      if (body.release) { if (cur && cur.by === me.id) await s.delete(key); return J({ ok: true }); }
      if (cur && cur.by !== me.id && now() - cur.at < CLAIM_MS && !body.force) return J({ ok: false, by: cur.by, name: users.find((u) => u.id === cur.by)?.name || cur.by, at: cur.at });
      if (cur && cur.by !== me.id && body.force && !can('accept')) return err('Only a manager can take over a count', 403);
      if (cur && cur.by !== me.id && body.force) await audit(s, me, 'count-takeover', { locId, from: cur.by });
      await s.setJSON(key, { locId, by: me.id, at: now() });
      return J({ ok: true });
    }

    if (path === 'count' && method === 'POST') {
      const LD = body.date && body.date < today ? await lateDay(body.date) : null; const wd = LD ? body.date : today;   // v1.94 late evening count on a reopened past day
      need('count');
      const [locs, settings, openD] = await Promise.all([getLocs(s), getSettings(s), LD ? Promise.resolve(LD) : openDay(body.date)]);   // v2.33 side by side
      const loc = locs.find((l) => l.id === body.locId); if (!loc) return err('Unknown location');
      // v1.56 teams: when "only the assigned team" is on, other staff can't count a team's locations (managers can)
      const tf = teamsForLoc(settings, loc);
      if (settings.teamStrict && tf.length && !can('accept') && !tf.some((t: any) => (t.members || []).includes(me.id))) return err(`${loc.name} is assigned to ${tf.map((t: any) => t.name).join(' / ')}. Ask a manager.`, 403);
      const TEST = !!body.test; if (TEST && !can('testCount')) return err('You do not have permission to use test counts', 403);   // v1.77 test count: computed, never saved
      if (!TEST) { // v1.60 counting configuration: period on, category part of this period, staff assigned to it
        const cday = LD || openD; const period = LD ? 'evening' : cday.round || 'morning'; const cc = ccOf(settings); const P = cc[period]; const pn = period === 'morning' ? 'Morning' : 'Evening';
        if (!P.on) return err(`${pn} count is turned off in the counting configuration.`, 409);
        if (!periodCats(cc, period).includes(loc.sec) && !(period === 'evening' && movedToday(await listJSON(s, `mv/${wd}/`), loc.id))) return err(`${CC_LABEL[loc.sec]} are not part of the ${pn.toLowerCase()} count.`, 409);
        if (P.staff.length && !P.staff.includes(me.id) && !can('accept')) return err(`You are not assigned to the ${pn.toLowerCase()} count.`, 403);
      }
      const [clm, DYL]: any[] = await Promise.all([s.get(`cl/${wd}/${loc.id}`, { type: 'json' }), loadDayLoc(s, wd, loc.id)]);
      if (!TEST && clm && clm.by !== me.id && now() - clm.at < CLAIM_MS && !can('accept')) return err(`${users.find((u) => u.id === clm.by)?.name || 'Someone'} is counting ${loc.name} on another phone.`, 409);
      const { day, mvs, counts } = DYL;
      const exp = computeExpected(day.opening, mvs)[loc.id] || { lines: {}, wt: 0 };
      const prev = latestCounts(counts)[loc.id];
      if (!TEST && prev && prev.recountAllowed?.spot && prev.by === me.id) return err('A random check needs a different person to recount this — ask a colleague.', 409);
      if (!TEST && prev && !can('accept') && ccOf(settings).recountAdmin) {
        const pst = locStatus(exp, prev, mvs, loc.id, settings);
        if (pst.state !== 'stale' && !prev.recountAllowed) return err(`Already verified by ${users.find((u) => u.id === prev.by)?.name || prev.by}. Changes need a manager correction.`, 409);
      }
      if (LD) { const t = await loadDay(s, today); if ((t.mvs || []).some((m: any) => !m.void && (m.legs || []).some((g: any) => g.locId === loc.id))) return err(`${loc.name} already has stock entries today — count it in today's count instead.`, 409); }
      const mode = loc.sec === 'box' ? (body.mode || 'both') : 'count';
      if (!TEST && mode === 'weight' && movedToday(DYL.mvs, loc.id)) return err(`${loc.name} had a stock entry today — count the pieces as well as the weight.`, 409);   // v2.48
      const lines: any = {}; for (const [t, n] of Object.entries(body.lines || {})) if (+(n as any) > 0) lines[t] = Math.round(+(n as any));
      // v2.29 every expected item must be answered: counted, given a reason, or explicitly entered as 0 — never taken as 0 because it is missing
      if (mode !== 'weight') { const zero = new Set((Array.isArray(body.zero) ? body.zero : []).map(String)); const miss = Object.entries(exp.lines).filter(([k, n]: any) => n > 0 && !(k in lines) && !zero.has(k) && !(body.reasons || {})[k]).map(([k]) => keyText(loc, k));
        if (miss.length) return err(`${loc.name}: not counted — ${miss.join(', ')}. Open it again and count these items.`, 409); }
      const rec: any = { id: `${now()}-${rid()}`, date: wd, locId: loc.id, sec: loc.sec, mode, lines: mode === 'weight' ? null : lines, wt: mode === 'count' ? null : r3(body.wt), note: String(body.note || '').slice(0, 300), by: me.id, at: now(), round: LD ? 'evening' : day.round || 'morning', expected: exp, sessionId: String(body.sessionId || '').slice(0, 40), reasons: {} as any };
      if (Array.isArray(body.slots)) rec.slots = body.slots.slice(0, 20).map((x: any) => ({ f: Math.max(0, Math.round(+x.f || 0)), n: Math.max(0, Math.round(+x.n || 0)), per: Math.max(0, Math.round(+x.per || 0)) }));
      for (const [t, r] of Object.entries(body.reasons || {})) rec.reasons[String(t).slice(0, 30)] = String(r).slice(0, 80);
      if (body.verifyAll && !can('verifyAll')) return err('No permission to use Verify all', 403);
      rec.verifyAll = !!body.verifyAll;
      if (body.session || body.sessionId) rec.session = String(body.session || body.sessionId).replace(/[^a-z0-9-]/gi, '').slice(0, 40);   // v1.60 which counting session
      rec.itemNotes = {}; rec.photos = {};
      for (const [k, n] of Object.entries(body.itemNotes || {})) { const v = String(n || '').trim().slice(0, 200); if (v) rec.itemNotes[String(k).slice(0, 30)] = v; }
      let nPh = 0;
      for (const [k, arr] of Object.entries(body.photos || {})) { const ks = (Array.isArray(arr) ? arr : []).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300 - nPh); nPh += ks.length; if (ks.length) rec.photos[String(k).slice(0, 30)] = ks; }
      rec.locPhotos = (Array.isArray(body.locPhotos) ? body.locPhotos : []).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 6);   // v1.96 counter photo
      // standing item notes on the location (shown at the next count)
      if (!TEST && body.itemNotes && typeof body.itemNotes === 'object') {
        const data = await s.get('cfg/locs', { type: 'json' }); const L = data.locs.find((x: any) => x.id === loc.id);
        const before = JSON.stringify(L.itemNotes || {}); L.itemNotes = { ...(L.itemNotes || {}) };
        for (const k of Object.keys(body.itemNotes)) { const v = rec.itemNotes[String(k).slice(0, 30)]; if (v) L.itemNotes[String(k).slice(0, 30)] = v; else delete L.itemNotes[String(k).slice(0, 30)]; }
        if (JSON.stringify(L.itemNotes) !== before) await s.setJSON('cfg/locs', data);
      }
      const st = locStatus(exp, rec, [], loc.id, settings);
      rec.result = st.state; rec.diff = st.diff; rec.wtDiff = st.wtDiff; if (LD) rec.late = { at: now(), reason: LD.late?.reason || '' };
      if (TEST) return J({ ok: true, test: true, count: { ...rec, test: true }, expected: exp });   // v1.77 nothing saved, no alerts, no audit noise
      // v1.74 phase 7 — random recount checks: a verified count may be picked for an independent blind recount by a different person
      const wasSpot = !!(prev && prev.recountAllowed && prev.recountAllowed.spot);
      if (wasSpot) {
        rec.spotOf = prev.id; rec.spotBy = prev.by;
        const sameLines = JSON.stringify(Object.entries(prev.lines || {}).sort()) === JSON.stringify(Object.entries(rec.lines || {}).sort());
        const sameWt = prev.wt == null || rec.wt == null || Math.abs((+prev.wt) - (+rec.wt)) <= (+settings.wtTol || 0);
        rec.spotMatch = (prev.lines == null || rec.lines == null || sameLines) && sameWt;
        await addAlert(s, rec.spotMatch ? { type: 'info', title: `Random check passed · ${loc.name}`, body: `${me.name}'s blind recount matches ${users.find((u) => u.id === prev.by)?.name || 'the first count'}.`, locId: loc.id, sec: loc.sec, by: me.id }
          : { type: 'variance', title: `Random check MISMATCH · ${loc.name}`, body: `Two people counted ${loc.name} differently (first: ${users.find((u) => u.id === prev.by)?.name || prev.by}, recount: ${me.name}). Manager to review.`, locId: loc.id, sec: loc.sec, by: me.id });
        await audit(s, me, 'spot-check', { locId: loc.id, match: rec.spotMatch });
      } else if (rec.result === 'ok' && +settings.spotPct > 0 && !can('accept') && Math.random() * 100 < +settings.spotPct) {
        rec.recountAllowed = { by: 'spot', at: now(), spot: true };
      }
      await s.setJSON(`ct/${wd}/${loc.id}/${rec.id}`, rec);
      try { await s.delete(`cl/${wd}/${loc.id}`); } catch {}
      if (st.state === 'var') {
        const parts = Object.entries(st.diff).map(([t, d]: any) => `${keyText(loc, t)} ${d > 0 ? '+' : ''}${d}${rec.reasons[t] ? ` (${rec.reasons[t]})` : ''}`);
        if (mode !== 'count' && Math.abs(st.wtDiff) > settings.wtTol) parts.push(`weight ${st.wtDiff > 0 ? '+' : ''}${st.wtDiff.toFixed(3)} g`);
        await addAlert(s, { type: 'variance', title: `Variance · ${loc.name}`, body: `${SECTIONS.find((x) => x.key === loc.sec)?.label} · ${loc.group}: ${parts.join(', ')}`, locId: loc.id, sec: loc.sec, by: me.id });
      }
      return J({ ok: true, count: rec });
    }

    if (path === 'count/recount' && method === 'POST') {
      need('accept'); await openDay(body.date);
      const { counts } = await loadDay(s, today);
      const c: any = latestCounts(counts)[body.locId]; if (!c) return err('No count yet');
      c.recountAllowed = { by: me.id, at: now() };
      await s.setJSON(`ct/${today}/${c.locId}/${c.id}`, c);
      const loc = (await getLocs(s)).find((l) => l.id === c.locId);
      await addAlert(s, { type: 'info', title: `Recount requested · ${loc?.name}`, body: `${me.name} asked for ${loc?.name} to be counted again.`, locId: c.locId, by: me.id });
      return J({ ok: true });
    }


    // v1.77 admin: reset count — the counts for one location (or the whole current round) are voided so they can be counted again.
    // Nothing is deleted: voided counts stay in the day's history and the audit log.
    if (path === 'count/reset' && method === 'POST') {
      if (me.role !== 'admin') return err('Only the admin can reset a count', 403);
      if (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN' : 'Enter your PIN to reset a count', 403);
      const why = String(body.reason || '').trim().slice(0, 160); if (why.length < 3) return err('Give a reason to reset the count', 400);
      await openDay(body.date);
      const dayRec: any = await ensureToday(s); if (dayRec.status === 'closed') return err('The day is closed — reopen it before resetting a count', 409);
      const { counts, round } = await loadDay(s, today);
      const locs = await getLocs(s); let scope = counts.filter((c: any) => !c.void);
      let label = 'all locations';
      if (body.locId) { const L = locs.find((l: any) => l.id === body.locId); if (!L) return err('Unknown location'); scope = scope.filter((c: any) => c.locId === L.id); label = L.name; }
      else if (body.sec) { scope = scope.filter((c: any) => c.sec === body.sec); label = String(body.sec); }
      else if (body.all !== true) return err('Choose a location or the whole round', 400);
      for (const c of scope) { c.void = { by: me.id, byName: me.name, at: now(), reason: why }; await s.setJSON(`ct/${today}/${c.locId}/${c.id}`, c); }
      for (const l of new Set(scope.map((c: any) => c.locId))) { try { await s.delete(`cl/${today}/${l}`); } catch {} }
      await audit(s, me, 'count-reset', { scope: label, round, n: scope.length, reason: why, ...(body.locId ? { locId: body.locId } : {}), ...(body.sec && !body.locId ? { sec: body.sec } : {}) });
      await addAlert(s, { type: 'info', title: `Count reset · ${label}`, body: `${me.name} reset ${scope.length} count${scope.length === 1 ? '' : 's'} (${round}) — ${why}`, by: me.id });
      return J({ ok: true, reset: scope.length });
    }

    // v1.60 counting sessions follow the counting configuration: period on/off, categories, single / multiple, admin / staff choice,
    // fixed order, assigned staff, duplicate prevention, joining (multiple staff), resume, partial submission, PIN on submit
    if (path === 'session/start' && method === 'POST') {
      const LD = body.date && body.date < today ? await lateDay(body.date) : null; const wd = LD ? body.date : today;   // v1.94 late evening count on a reopened past day
      need('count'); if (!LD) await openDay(body.date);
      const settings = await getSettings(s); const cc = ccOf(settings);
      const curDay = LD || await ensureToday(s); const round = LD ? 'evening' : curDay.round || 'morning'; const P = cc[round]; const pn = round === 'morning' ? 'Morning' : 'Evening';
      if (!P.on) return err(`${pn} count is turned off in the counting configuration.`, 409);
      if (P.staff.length && !P.staff.includes(me.id) && !can('accept')) return err(`You are not assigned to the ${pn.toLowerCase()} count.`, 403);
      const allowed = periodCats(cc, round);
      const ids = Array.isArray(body.ids) ? body.ids.slice(0, 400).map((x: any) => String(x).slice(0, 40)) : null;
      const label = String(body.label || '').slice(0, 120);
      let cats: string[] = Array.isArray(body.cats) ? body.cats.filter((x: any) => allowed.includes(x)) : body.scope && body.scope !== 'all' ? [body.scope].filter((x) => allowed.includes(x)) : allowed.slice();
      const bad = (Array.isArray(body.cats) ? body.cats : []).filter((x: any) => !allowed.includes(x));
      if (!ids && bad.length) return err(`${bad.map((k: any) => CC_LABEL[k] || k).join(', ')} ${bad.length > 1 ? 'are' : 'is'} not part of the ${pn.toLowerCase()} count.`);
      if (!ids) {
        if (P.mode === 'multi' && P.select === 'admin') cats = allowed.slice();                       // admin predefined: the whole set
        if (P.mode === 'single' && cats.length !== 1) return err('Single-category mode — pick one category to count.');
        if (!cats.length) return err(`Nothing to count — ${pn.toLowerCase()} count has no enabled category.`);
        if (P.seq === 'fixed') cats = P.order.filter((k) => cats.includes(k));
      }
      const all = await listJSON(s, `ss/${wd}/`); const act = all.filter((x: any) => x.status === 'active' && (x.round || 'morning') === round);
      if (ids) {   // team / custom subset: same as before
        const ex = act.find((x: any) => x.by === me.id && (x.label || '') === label && x.ids);
        if (ex) return J({ session: ex, resumed: true });
      } else {
        const same = act.find((x: any) => !x.ids && JSON.stringify(x.cats || [x.scope]) === JSON.stringify(cats));
        if (same) {
          const mine = same.by === me.id || (same.staff || []).includes(me.id);
          if (mine && !cc.resume) { same.status = 'abandoned'; same.endedAt = now(); await s.setJSON(`ss/${wd}/${same.id}`, same); }
          else if (mine || cc.multiStaff) { if (!mine) { same.staff = [...new Set([...(same.staff || [same.by]), me.id])]; await s.setJSON(`ss/${wd}/${same.id}`, same); } return J({ session: same, resumed: true, joined: !mine }); }
          else return err(`${users.find((u) => u.id === same.by)?.name || 'Someone'} already has this ${pn.toLowerCase()} count open — joining is turned off.`, 409);
        }
        const clash = act.find((x: any) => !x.ids && (x.cats || [x.scope === 'all' ? null : x.scope].filter(Boolean)).some((k: string) => cats.includes(k)) && !(x.by === me.id && !cc.resume));
        if (clash) {   // v1.70 an open session that overlaps (e.g. started as Counters+Trays+Boxes, now asked for Boxes only) is resumed / joined instead of blocking
          const mine2 = clash.by === me.id || (clash.staff || []).includes(me.id);
          if (mine2 || cc.multiStaff) { if (!mine2) { clash.staff = [...new Set([...(clash.staff || [clash.by]), me.id])]; await s.setJSON(`ss/${wd}/${clash.id}`, clash); } return J({ session: clash, resumed: true, joined: !mine2 }); }
        }
        if (clash) return err(`${CC_LABEL[(clash.cats || []).find((k: string) => cats.includes(k))] || 'This stock'} already has an active ${pn.toLowerCase()} session (${users.find((u) => u.id === clash.by)?.name || clash.by}). Resume or join that one.`, 409);
        for (const x of act.filter((x: any) => !x.ids && x.by === me.id && !cc.resume)) { x.status = 'abandoned'; x.endedAt = now(); await s.setJSON(`ss/${wd}/${x.id}`, x); }
      }
      const n = all.filter((x: any) => (x.round || 'morning') === round).length + 1;
      const rec: any = { id: `${now()}-${rid()}`, no: `${wd.replace(/-/g, '')}-${round === 'morning' ? 'M' : 'E'}${String(n).padStart(2, '0')}`, date: wd, round, by: me.id, staff: [me.id], at: now(), status: 'active',
        cats: ids ? [] : cats, scope: ids ? 'all' : cats.length === 1 ? cats[0] : 'all', mode: P.mode, cfg: { ...P, partial: cc.partial, resume: cc.resume, multiStaff: cc.multiStaff, auth: cc.auth } };
      if (ids) { rec.ids = ids; rec.label = label; }
      await s.setJSON(`ss/${wd}/${rec.id}`, rec);
      return J({ session: rec });
    }
    // v1.69 admin / manager unlock: close an active count session someone else left open and/or free phone claims, so counting can continue
    if (path === 'session/unlock' && method === 'POST') {
      need('accept');
      const all = await listJSON(s, `ss/${today}/`); let n = 0; const who = new Set<string>();
      for (const x of all.filter((x: any) => x.status === 'active' && (!body.id || x.id === String(body.id)))) { x.status = 'abandoned'; x.endedAt = now(); x.unlockedBy = me.id; (x.staff || [x.by]).forEach((u: string) => who.add(u)); await s.setJSON(`ss/${today}/${x.id}`, x); n++; }
      let c = 0;
      for (const cl of await listJSON(s, `cl/${today}/`)) { if (body.id && !who.has(cl.by)) continue; try { await s.delete(`cl/${today}/${cl.locId}`); c++; } catch {} }
      await audit(s, me, 'session-unlock', { sessions: n, claims: c, sessionId: body.id || 'all' });
      return J({ ok: true, sessions: n, claims: c });
    }
    if (path === 'session/finish' && method === 'POST') {
      const LD = body.date && body.date < today ? await lateDay(body.date) : null; const wd = LD ? body.date : today;   // v1.94 late evening count on a reopened past day
      need('count');
      const key = `ss/${wd}/${String(body.id).replace(/[^a-z0-9-]/gi, '')}`;
      const ses: any = await s.get(key, { type: 'json' }); if (!ses) return err('Session not found');
      const locs = await getLocs(s); const settings = await getSettings(s); const cfg = ses.cfg || { ...ccOf(settings)[ses.round || 'morning'], ...ccOf(settings) };   // config snapshot from when the session started
      if (cfg.auth) { if (!body.pin || hashPin(body.pin, me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN — count not submitted' : 'Enter your PIN to submit this count', 403); }
      const { day, mvs, counts } = await loadDay(s, wd, ses.round || 'morning');
      const sm = summarize(locs, day.opening, mvs, counts, settings);
      const cats = ses.cats?.length ? ses.cats : ses.scope === 'all' ? ['counter', 'tray', 'box'] : [ses.scope];
      const inScope = ses.ids ? locs.filter((l) => ses.ids.includes(l.id)) : locs.filter((l) => l.active !== false && cats.includes(l.sec));
      let exp = 0, act = 0, short = 0, excess = 0, pend = 0, done = 0, wtVar = 0;
      const lines: string[] = []; const per: any = {};
      const latest = latestCounts(counts);
      for (const l of inScope) {
        const P = (per[l.sec] ||= { locs: 0, done: 0, var: 0, short: 0, excess: 0, staff: [], mism: [] }); P.locs++;
        const st = sm.status[l.id]; const c = sm.last[l.id];
        if (st.state === 'pending') continue; done++; P.done++;
        if (latest[l.id]?.by && !P.staff.includes(latest[l.id].by)) P.staff.push(latest[l.id].by);
        if (c.mode !== 'weight') { exp += Object.values(sm.exp[l.id]?.lines || {}).reduce((a: number, b: any) => a + b, 0); act += Object.values(c.lines || {}).reduce((a: number, b: any) => a + b, 0); }
        for (const d of Object.values(st.diff) as number[]) { if (d < 0) { short -= d; P.short -= d; } else { excess += d; P.excess += d; } }
        if (st.state === 'var' || st.state === 'stale') { pend++; P.var++; if (Math.abs(st.wtDiff) > settings.wtTol) wtVar++;
          const t = `${l.name}: ${Object.entries(st.diff).map(([t, d]: any) => `${keyText(l, t)} ${d > 0 ? '+' : ''}${d}${c.reasons?.[t] ? ` (${c.reasons[t]})` : ''}`).join(', ') || `weight ${st.wtDiff > 0 ? '+' : ''}${(+st.wtDiff || 0).toFixed(3)} g`}`; lines.push(t); P.mism.push(t); }
      }
      const complete = done >= inScope.length;
      if (!complete && cfg.partial === false) return err(`Partial submission is turned off — ${inScope.length - done} location(s) still to count.`, 409);
      for (const k of Object.keys(per)) per[k].status = per[k].done >= per[k].locs ? (per[k].var ? 'mismatch' : 'done') : per[k].done ? 'partial' : 'not started';
      ses.summary = { locs: inScope.length, done, expected: exp, actual: act, short, excess, pending: pend, wtVar };
      ses.per = per; ses.status = complete ? 'done' : 'partial'; ses.finishedAt = now(); ses.finishedBy = me.id; ses.finishedByName = me.name;
      ses.staff = [...new Set([...(ses.staff || [ses.by]), ...Object.values(per).flatMap((x: any) => x.staff)])];
      await s.setJSON(key, ses);
      const label = (ses.round === 'evening' ? 'Evening · ' : 'Morning · ') + (ses.label || (cats.length === 3 ? 'Full stock count' : cats.map((k: string) => CC_LABEL[k]).join(' + ')));
      const text = `${label} (${ses.no || ses.id}) by ${me.name}: ${done}/${inScope.length} verified. Expected ${exp}, actual ${act}, short ${short}, excess ${excess}. Pending discrepancies ${pend}.` + (lines.length ? ' ' + lines.join('; ') : '');
      await addAlert(s, { type: 'report', title: `${label} ${complete ? 'completed' : 'submitted (partial)'}`, body: text, by: me.id, ok: !pend && complete });
      if (complete) await tellSop({ type: ses.round === 'evening' ? 'count-evening' : 'count-morning', date: wd, by: me.name, note: `${done}/${inScope.length} verified, ${pend} pending discrepancies` });
      return J({ ok: true, session: ses, text });
    }
    // v1.60 counting reports: sessions over a date range, day-wise period / category results, configuration change history
    if (path === 'counting' && method === 'GET') {
      need('reports');
      const from = url.searchParams.get('from') || today, to = url.searchParams.get('to') || today;
      const keys = (await dayKeys(s)).filter((k: string) => k >= from && k <= to).slice(-62);
      const locs = await getLocs(s); const settings = await getSettings(s);
      const days = await Promise.all(keys.map(async (k: string) => {
        const [sess, d] = await Promise.all([listJSON(s, `ss/${k}/`), loadDay(s, k)]);
        let rounds = d.day?.summary?.rounds;
        if (!rounds && d.day) rounds = roundsDone(locs, d.day, d.mvs, d.allCounts.filter((c: any) => (c.round || 'morning') === 'morning'), d.allCounts.filter((c: any) => c.round === 'evening'), settings);
        return { date: k, status: d.day?.status, round: d.day?.round || 'morning', rounds, sessions: sess, cfg: d.day?.cc || null };
      }));
      const hist = (await listJSON(s, 'cch/')).filter((x: any) => { const dt = new Date(x.at + 5.5 * 3600e3).toISOString().slice(0, 10); return dt >= from && dt <= to; }).sort((a: any, b: any) => b.at - a.at);
      return J({ days, hist, names: Object.fromEntries(users.map((u) => [u.id, u.name])) });
    }

    // v2.28 date-wise history of every location: opening → in / out / corrections → closing, with who changed it (read only, from the saved day records)
    if (path === 'loc/history' && method === 'GET') {
      need('reports');
      const okD = (x: string | null) => (/^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x! : today);
      const from = okD(url.searchParams.get('from')), to = okD(url.searchParams.get('to')), only = url.searchParams.get('loc') || '';
      const inRange = (await dayKeys(s)).filter((k: string) => k >= from && k <= to); const keys = inRange.slice(-92);
      const locs = await getLocs(s);
      const days = await Promise.all(keys.map(async (k: string) => {
        const [day, mvs]: any[] = await Promise.all([s.get(`day/${k}`, { type: 'json' }), listJSON(s, `mv/${k}/`)]); if (!day) return null;
        mvs.sort((a: any, b: any) => a.at - b.at);
        return { date: k, status: day.status, locs: locHistoryDay(day, mvs, only) };
      }));
      return J({ days: days.filter(Boolean), cut: inRange.length > keys.length ? keys[0] : null, names: Object.fromEntries(users.map((u) => [u.id, u.name])),
        locs: locs.map((l: any) => ({ id: l.id, sec: l.sec, name: l.name, boxNo: l.boxNo || '', group: l.group || '', area: l.area || '', sub: l.sub || '', jtype: l.jtype, jtypes: l.jtypes, purity: l.purity, cat: l.cat, itemType: l.itemType, active: l.active !== false })) });
    }

    // v2.56 Grand approval register
    if (path === 'appr' && method === 'GET') {
      if (!can('move') && !can('reports')) return err('Not allowed', 403);
      const all: any[] = (await listJSON(s, 'appr/')).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 400);
      return J({ list: all.map((a) => ({ ...a, bal: apprBal(a) })) });
    }
    if ((path === 'appr/return' || path === 'appr/sold') && method === 'POST') {
      need('move'); await openDay(body.date);
      const no = String(body.no || '').toUpperCase(); const a: any = await s.get(`appr/${no}`, { type: 'json' }); if (!a || a.void) return err('Approval not found', 404);
      const bal = apprBal(a); const lines: any = {};
      for (const [k, n] of Object.entries(body.lines || {})) { const v = Math.round(+(n as any) || 0); if (v < 0) return err('Quantities must be positive'); if (!v) continue; if (v > (bal.lines[k] || 0)) return err(`Only ${bal.lines[k] || 0} of ${k.split('|')[0]} left on ${no}`, 409); lines[k] = v; }
      const wt = Math.max(0, r3(body.wt)); if (wt > bal.wt + 0.0005) return err(`Only ${bal.wt} g left on ${no}`, 409);
      if (!Object.keys(lines).length && !wt) return err('Enter the pieces' + (bal.wt ? ' or weight' : ''));
      const locs = await getLocs(s); const src = locs.find((l: any) => l.id === a.locId);
      if (path === 'appr/return') {
        const to = locs.find((l: any) => l.id === body.toLocId && l.active !== false); if (!to) return err('Choose the location it goes to');
        const mv: any = { id: `${now()}-${rid()}`, date: today, kind: 'in', txn: a.kind === 'partner' ? 'partnerReturn' : 'grandApprovalReturn', reason: a.kind === 'partner' ? `Partner drawing return${a.party?.name ? ' · ' + a.party.name : ''}` : 'Grand approval return', ref: no, ...(a.party ? { party: a.party } : {}), appr: no, note: String(body.note || '').slice(0, 200), legs: [{ locId: to.id, lines, wt: to.sec === 'box' ? wt : 0 }], by: me.id, at: now() };
        mv.no = await txnNo(s, today, mv.id); await s.setJSON(`mv/${today}/${mv.id}`, mv);
        (a.events ||= []).push({ type: 'return', date: today, at: mv.at, by: me.id, byName: me.name, lines, wt, toLocId: to.id, mvId: mv.id, note: mv.note });
        await s.setJSON(`appr/${no}`, a); await audit(s, me, 'approval-returned', { no, to: to.id });
        { const dd: any = await ensureToday(s); if ((dd.round || 'morning') === 'morning' && dd.mvConfirm) { dd.mvConfirm = null; await s.setJSON(`day/${today}`, dd); } }
        return J({ ok: true, mv, appr: { ...a, bal: apprBal(a) } });
      }
      const inv = refNorm(body.invoice); const okP = ['YGS', 'YOSB', 'YPS'].find((p) => inv.startsWith(p) && /\d/.test(inv.slice(p.length)));
      if (!okP) return err('Invoice no. must start with YGS, YOSB or YPS and have a number');
      if (!body.dupOk) { const all: any[] = await listJSON(s, 'appr/'); const f = await refFind(s, [refKey(inv)], today);
        const hit = [...Object.values(f).flat().map((m: any) => `${m.reason} ${m.ref} (${m.date})`), ...all.flatMap((x) => (x.events || []).filter((e: any) => !e.void && e.type === 'sold' && refKey(e.invoice) === refKey(inv)).map((e: any) => `${x.no} sold ${e.invoice} (${e.date})`))];
        if (hit.length) return J({ error: `Invoice ${inv} already entered: ${hit.join('; ')}`, dupInv: hit }, 409); }
      (a.events ||= []).push({ type: 'sold', date: today, at: now(), by: me.id, byName: me.name, lines, wt, invoice: inv, note: String(body.note || '').slice(0, 200) });
      await s.setJSON(`appr/${no}`, a); await audit(s, me, 'approval-sold', { no, invoice: inv });
      await addAlert(s, { type: 'info', title: `${a.kind === 'partner' ? 'Partner drawing sold' : 'Approval sold'} · ${no}`, body: `${me.name}: ${Object.entries(lines).map(([k, n]) => `${k.split('|')[0]} ${n}`).join(', ')}${wt ? ` · ${wt} g` : ''} from ${src?.name || a.locId} ${a.kind === 'partner' ? `taken by ${a.party?.name || 'partner'} — billed` : 'sold at Grand Jewellers — invoice'} ${inv}.`, by: me.id });
      return J({ ok: true, appr: { ...a, bal: apprBal(a) } });
    }
    if (path === 'appr/unsold' && method === 'POST') {   // admin: undo a wrongly posted sale on an approval
      if (me.role !== 'admin') return err('Only admin', 403);
      const a: any = await s.get(`appr/${String(body.no || '').toUpperCase()}`, { type: 'json' }); const e = a?.events?.find((x: any) => x.type === 'sold' && x.at === +body.at && !x.void); if (!e) return err('Not found', 404);
      e.void = { at: now(), by: me.id, why: String(body.why || '').slice(0, 120) }; await s.setJSON(`appr/${a.no}`, a); await audit(s, me, 'approval-sale-undone', { no: a.no, invoice: e.invoice });
      return J({ ok: true, appr: { ...a, bal: apprBal(a) } });
    }

    // v2.52 smiths / suppliers list (data entry): add, edit, delete (kept as inactive so old entries keep the name)
    if ((path === 'parties/save' || path === 'parties/delete') && method === 'POST') {
      if (!can('move') && !can('setup') && !can('special') && !can('grandBul')) return err('Not allowed', 403);   // v2.53 bullion users too
      const doc: any = ((await s.get('cfg/parties', { type: 'json' })) as any) || { list: [] }; const list = doc.list;
      if (path === 'parties/delete') { const p = list.find((x: any) => x.id === body.id); if (!p) return err('Not found', 404); p.active = false; p.deletedAt = now(); p.deletedBy = me.id; await s.setJSON('cfg/parties', doc); await audit(s, me, 'party-deleted', { id: p.id, name: p.name }); return J({ ok: true, list }); }
      const b = body.party || {}; const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (!name) return err('Enter a name');
      const kind = ['smith', 'supplier', 'both', 'partner'].includes(b.kind) ? b.kind : 'smith';
      if (list.some((x: any) => x.active !== false && x.id !== b.id && x.name.toLowerCase() === name.toLowerCase())) return err(`${name} is already in the list`, 409);
      let p = list.find((x: any) => x.id === b.id);
      const f = { name, kind, phone: String(b.phone || '').replace(/[^\d+ ]/g, '').slice(0, 20), place: String(b.place || '').slice(0, 60), note: String(b.note || '').slice(0, 160) };
      if (p) { Object.assign(p, f, { active: true, updatedAt: now(), updatedBy: me.id }); await audit(s, me, 'party-edited', { id: p.id, name }); }
      else { p = { id: `p${now().toString(36)}${rid()}`, ...f, active: true, createdAt: now(), createdBy: me.id }; list.push(p); await audit(s, me, 'party-added', { id: p.id, name }); }
      await s.setJSON('cfg/parties', doc); return J({ ok: true, party: p, list });
    }

    // v2.46 admin: correct today's opening of one location (e.g. carry forward yesterday's book closing) — admin + PIN, audited
    if (path === 'loc/opening' && method === 'POST') {
      if (me.role !== 'admin') return err('Only the admin can correct an opening', 403);
      if (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN' : 'Enter your PIN', 403);
      const why = String(body.why || '').trim().slice(0, 160); if (!why) return err('Give a reason');
      await openDay(body.date); const locs = await getLocs(s); const loc = locs.find((l: any) => l.id === body.locId); if (!loc) return err('Pick a location');
      const day: any = await s.get(`day/${today}`, { type: 'json' }); if (!day || day.status === 'closed') return err('Today is closed', 409);
      const lines: any = {}; for (const [t, n] of Object.entries(body.lines || {})) { const v = Math.round(+(n as any) || 0); if (v > 0) lines[t] = v; }
      const wt = Math.max(0, r3(body.wt));
      const before = day.opening?.[loc.id] || { lines: {}, wt: 0 };
      (day.opening ||= {})[loc.id] = { ...before, lines, wt };
      ((day.openFix ||= {})[loc.id] ||= []).push({ at: now(), by: me.id, byName: me.name, why, before: { lines: before.lines || {}, wt: before.wt || 0 }, after: { lines, wt } });
      await s.setJSON(`day/${today}`, day);
      await audit(s, me, 'opening-corrected', { locId: loc.id, reason: why, before: sumLines(before.lines || {}), after: sumLines(lines), wtBefore: r3(before.wt || 0), wtAfter: wt });
      await addAlert(s, { type: 'info', title: `Opening corrected · ${loc.name}`, body: `${me.name} set today's opening of ${loc.name} to ${sumLines(lines)} pcs${wt ? ` · ${wt} g` : ''} (was ${sumLines(before.lines || {})} pcs${before.wt ? ` · ${r3(before.wt)} g` : ''}). Reason: ${why}`, by: me.id });
      return J({ ok: true });
    }

    // v2.39 transaction history of one location: every stock entry touching it, day by day, with opening / book closing / counted closing
    if (path === 'loc/txns' && method === 'GET') {
      if (!can('reports') && !can('move')) return err('Not allowed', 403);
      const okD = (x: string | null) => (/^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x! : today);
      const id = String(url.searchParams.get('loc') || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40); if (!id) return err('Pick a location');
      const from = okD(url.searchParams.get('from')), to = okD(url.searchParams.get('to'));
      const keys = (await dayKeys(s)).filter((k: string) => k >= from && k <= to).slice(-92);
      const tot = (x: any) => ({ pcs: sumLines(x?.lines || {}), wt: r3(+x?.wt || 0) });
      const days = await Promise.all(keys.map(async (k: string) => {
        const [day, mvs]: any[] = await Promise.all([s.get(`day/${k}`, { type: 'json' }), listJSON(s, `mv/${k}/`)]);
        const mine = mvs.filter((m: any) => (m.legs || []).some((g: any) => g.locId === id) || (m.edits || []).some((e: any) => (e.before?.legs || []).some((g: any) => g.locId === id))).sort((a: any, b: any) => a.at - b.at);
        const bk = computeExpected(day?.opening || {}, mvs)[id];
        return { date: k, closed: day?.status === 'closed', open: tot(day?.opening?.[id]), openLines: day?.opening?.[id]?.lines || {}, book: tot(bk), bookLines: bk?.lines || {}, counted: day?.closing?.[id] ? tot(day.closing[id]) : null, openFix: day?.openFix?.[id] || null, mvs: mine };
      }));
      return J({ days: days.filter((d) => d.mvs.length || d.open.pcs || d.open.wt || d.book.pcs).reverse(), today });
    }

    // v2.37 audit trail per location: every count, stock entry, correction, reversal, edit and setup change — one row per event
    if (path === 'loc/audit' && method === 'GET') {
      need('reports');
      const okD = (x: string | null) => (/^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x! : today);
      const only = String(url.searchParams.get('loc') || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
      const from = okD(url.searchParams.get('from')), to = okD(url.searchParams.get('to'));
      const inRange = (await dayKeys(s)).filter((k: string) => k >= from && k <= to); const keys = inRange.slice(only ? -92 : -14);   // all locations: 14 days per view
      const locs = await getLocs(s); const LB: any = Object.fromEntries(locs.map((l: any) => [l.id, l]));
      const ev: any[] = []; const add = (e: any) => { if (!only || e.locId === only) ev.push(e); };
      const KIND: any = { in: 'Stock in', out: 'Stock out', move: 'Transfer', set: 'Count set', accept: 'Count approved' };
      await Promise.all(keys.map(async (k: string) => {
        const [mvs, cts, auds]: any[] = await Promise.all([listJSON(s, `mv/${k}/`), listJSON(s, only ? `ct/${k}/${only}/` : `ct/${k}/`), listJSON(s, `aud/${k}/`)]);
        for (const c of cts) {
          const cnt = c.lines ? sumLines(c.lines) : null; const exp = sumLines(c.expected?.lines || {});
          const res = c.spotOf ? (c.spotMatch ? 'random recount matched' : 'random recount MISMATCH') : c.result === 'ok' ? 'matched' : c.result === 'var' ? 'variance' : (c.result || '');
          add({ at: c.at, date: k, locId: c.locId, cat: 'count', what: `${c.round === 'evening' ? 'Evening' : 'Morning'} count · ${res}`, lines: Object.fromEntries(Object.entries(c.diff || {}).filter(([, n]) => n)), pcs: cnt == null ? null : cnt - exp, wt: c.wt == null ? null : r3((+c.wt) - (+(c.expected?.wt) || 0)),
            info: [cnt == null ? '' : `counted ${cnt} pcs (book ${exp})`, c.wt == null ? '' : `weight ${r3(c.wt)} g (book ${r3(c.expected?.wt || 0)} g)`, c.verifyAll ? 'verify all' : '', c.late ? 'late count' : '', Object.entries(c.reasons || {}).map(([t, r]) => `${keyText(LB[c.locId] || {}, t)}: ${r}`).join('; '), c.note || ''].filter(Boolean).join(' · '),
            by: c.by, ...(c.void ? { void: `${c.void.byName || c.void.by} — ${c.void.reason || ''}` } : {}) });
          if (c.recountAllowed && !c.recountAllowed.spot && c.recountAllowed.by) add({ at: c.recountAllowed.at, date: k, locId: c.locId, cat: 'admin', what: 'Recount requested', by: c.recountAllowed.by, info: '' });
        }
        for (const m of mvs) {
          const legs = m.legs || []; const nm = (id: string) => { const l = LB[id]; return l ? (l.sec === 'box' && l.boxNo ? `Box ${String(l.boxNo).replace(/^BOX\s*-?\s*/i, '')} · ${l.name}` : l.name) : id; };
          for (const g of legs) {
            const L = Object.fromEntries(Object.entries(g.lines || {}).filter(([, n]) => n)); if (!Object.keys(L).length && !g.wt) continue;
            const others = legs.filter((x: any) => x.locId !== g.locId).map((x: any) => nm(x.locId)); const pcs = sumLines(L);
            const fix = m.kind === 'set' || m.kind === 'accept';
            add({ at: m.at, date: k, locId: g.locId, cat: fix ? 'fix' : 'move', what: m.reason || KIND[m.kind] || m.kind, lines: L, pcs, wt: g.wt ? r3(g.wt) : null,
              info: [m.kind === 'move' && others.length ? `${pcs < 0 || (g.wt || 0) < 0 ? 'to' : 'from'} ${others.join(', ')}` : '', m.ref ? `ref ${m.ref}` : '', m.note || ''].filter(Boolean).join(' · '), by: m.by, no: m.no || '', ...(m.void ? { void: `${m.void.byName || m.void.by} — ${m.void.why || ''}` } : {}) });
            for (const e of m.edits || []) add({ at: e.at, date: k, locId: g.locId, cat: 'admin', what: `Entry edited (${m.reason || KIND[m.kind] || m.kind})`, info: e.why || '', by: e.by, no: m.no || '' });
            if (m.void) add({ at: m.void.at, date: k, locId: g.locId, cat: 'admin', what: `Entry reversed (${m.reason || KIND[m.kind] || m.kind})`, info: m.void.why || '', by: m.void.by, no: m.no || '', lines: Object.fromEntries(Object.entries(L).map(([t, n]: any) => [t, -n])), pcs: -pcs, wt: g.wt ? r3(-g.wt) : null });
          }
        }
        for (const a of auds) {
          const base = { at: a.at, date: k, by: a.by, cat: 'admin' };
          if (a.act === 'count-takeover') add({ ...base, locId: a.locId, what: 'Count taken over', info: `from ${users.find((u) => u.id === a.from)?.name || a.from}` });
          else if (a.act === 'count-reset') { const ids = a.locId ? [a.locId] : locs.filter((l: any) => a.scope === 'all locations' || l.sec === a.scope || l.name === a.scope).map((l: any) => l.id); for (const id of ids) add({ ...base, locId: id, what: 'Count reset', info: `${a.scope}${a.round ? ` · ${a.round}` : ''} — ${a.reason || ''}` }); }
          else if (a.act === 'locations-merged') { add({ ...base, locId: a.into, what: 'Locations merged in', info: `${(a.from || []).map((id: string) => LB[id]?.name || id).join(', ')} · ${a.pcs || 0} pcs` }); for (const id of a.from || []) add({ ...base, locId: id, what: `Merged into ${a.name || a.into}`, info: `${a.pcs || 0} pcs moved` }); }
          else if (a.act === 'loc-created' || a.act === 'loc-edited' || a.act === 'loc-deleted') add({ ...base, locId: a.locId, cat: 'setup', what: { 'loc-created': 'Location created', 'loc-edited': 'Location edited', 'loc-deleted': 'Location deleted' }[a.act as string], info: [(a.ch || []).map((x: any) => `${x[0]}: ${x[1] === '' ? '—' : x[1]} → ${x[2] === '' ? '—' : x[2]}`).join('; '), a.reason || ''].filter(Boolean).join(' · ') });
          else if (a.act === 'opening-corrected') add({ ...base, locId: a.locId, cat: 'fix', what: 'Opening corrected', pcs: (a.after || 0) - (a.before || 0), wt: a.wtAfter != null ? r3(a.wtAfter - (a.wtBefore || 0)) : null, info: `${a.before} → ${a.after} pcs${a.wtAfter != null ? ` · ${a.wtBefore} → ${a.wtAfter} g` : ''} — ${a.reason || ''}` });
          else if (a.act === 'loc-photos') add({ ...base, locId: a.locId, cat: 'setup', what: 'Location photos changed', info: `${a.n ?? ''} photo(s)` });
        }
      }));
      ev.sort((a, b) => b.at - a.at);
      return J({ list: ev.slice(0, 3000), more: ev.length > 3000, days: keys.length, cut: inRange.length > keys.length ? keys[0] : null, names: Object.fromEntries(users.map((u) => [u.id, u.name])) });
    }

    if (path === 'erp' && method === 'POST') {
      need('erp'); await openDay(body.date);
      const n = (v: any) => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 200).map((x: any) => ({ name: String(x.name || '').trim().slice(0, 60), pcs: n(x.pcs) == null ? null : Math.round(n(x.pcs)!), lbl: n(x.lbl) == null ? null : Math.round(n(x.lbl)!), gr: n(x.gr) == null ? null : r3(n(x.gr)), net: n(x.net) == null ? null : r3(n(x.net)), ...(x.skip ? { skip: true } : {}) })).filter((x: any) => x.name);
      const t = body.total || {};
      const total = (t.pcs != null || t.lbl != null) ? { pcs: n(t.pcs) == null ? null : Math.round(n(t.pcs)!), lbl: n(t.lbl) == null ? null : Math.round(n(t.lbl)!), gr: n(t.gr), net: n(t.net) } : null;
      const reportDate = /^\d{4}-\d{2}-\d{2}$/.test(body.reportDate || '') && body.reportDate <= today ? body.reportDate : today;
      const rec = { date: today, reportDate, rows, total, ...(['pcs', 'lbl'].includes(body.basis) ? { basis: body.basis } : {}), ref: String(body.ref || '').slice(0, 80), source: body.source === 'pdf' ? 'pdf' : 'manual', fileName: String(body.fileName || '').slice(0, 80), by: me.id, at: now() };
      await s.setJSON(`erp/${today}`, rec);
      // weight-only ERP rows (no Pc / Lbl) → weight-only boxes, created once with the ERP weight
      const added: string[] = [];
      const data = await s.get('cfg/locs', { type: 'json' });
      const ERPSET = await getSettings(s);
      for (const x of rows) {
        if (x.pcs != null || x.lbl != null || !(x.gr || x.net)) continue;
        if (erpIgnored(x.name, ERPSET)) continue;   // v1.97 disregarded ERP rows (Findings loose 18/22/9K, MM gold part, new gold ornaments)
        if (data.locs.some((l: any) => l.erpName && l.erpName.toLowerCase().replace(/[^a-z0-9]/g, '') === x.name.toLowerCase().replace(/[^a-z0-9]/g, ''))) continue;
        const pm = /\((\d{1,2})K?\)/i.exec(x.name); const purity = pm ? `${pm[1]}K` : '';
        const nice = x.name.replace(/\((\d{1,2})K?\)/i, (_m, k) => `${k}K`).replace(/\s+/g, ' ').replace(/\b(loose)\b/i, 'Loose').trim();
        const loc = { id: 'B' + now().toString(36) + rid().slice(0, 3), sec: 'box', group: 'Loose stock (weight only)', name: nice, erpName: x.name, purity, cat: 'Gold', itemType: /finding/i.test(x.name) ? 'Findings' : '', mode: 'weight', ...defaultPlace(await getSettings(s), 'box'), images: [], active: true, order: data.locs.length + 1, note: 'Added from ERP (weight only, no count)' };
        data.locs.push(loc); added.push(loc.name);
        const wt = r3(x.gr ?? x.net);
        await s.setJSON(`mv/${today}/${now()}-${rid()}`, { id: `${now()}-${rid()}`, date: today, kind: 'set', reason: 'From ERP', ref: rec.fileName || 'ERP', note: `Opening weight from ERP ${reportDate} (gross)`, legs: [{ locId: loc.id, lines: {}, wt }], by: me.id, at: now() });
      }
      if (added.length) await s.setJSON('cfg/locs', data);
      const locs = await getLocs(s); const settings = await getSettings(s); const { day, mvs, counts } = await loadDay(s, today);
      const ec = await erpCmp(s, rec, locs, day, mvs, counts, settings);
      const bl = ec.basis === 'lbl' ? 'Lbl' : 'Pc';
      await addAlert(s, { type: ec.matched ? 'report' : 'variance', title: ec.matched ? 'ERP matched' : 'ERP does not match', body: `${me.name} loaded ERP ${reportDate}: ${ec.total.pcs ?? '—'} Pc / ${ec.total.lbl ?? '—'} Lbl. App ${ec.which} ${ec.total.app}. Difference ${ec.total.diff > 0 ? '+' : ''}${ec.total.diff} (${bl}).${added.length ? ` Added to Boxes (weight only): ${added.join(', ')}.` : ''}`, by: me.id, ok: ec.matched });
      return J({ ok: true, erp: rec, matched: ec.matched, added });
    }

    if (path === 'report' && method === 'POST') {
      need('count');
      const locs = await getLocs(s); const settings = await getSettings(s);
      const { day, mvs, counts } = await loadDay(s, today);
      const sm = summarize(locs, day.opening, mvs, counts, settings);
      const sec = SECTIONS.find((x) => x.key === body.sec); if (!sec) return err('Unknown section');
      const S = sm.sec[sec.key];
      const vlist = locs.filter((l) => l.sec === sec.key && ['var', 'stale'].includes(sm.status[l.id]?.state)).map((l) => `${l.name} (${sm.status[l.id].state === 'stale' ? '' : ''}${Object.entries(sm.status[l.id].diff).map(([t, d]: any) => `${t} ${d > 0 ? '+' : ''}${d}`).join(', ') || 'weight'}${sm.status[l.id].state === 'stale' ? ' — stock moved after check, recount' : ''})`);
      const text = `${sec.label} check done by ${me.name}: ${S.locs - S.pending}/${S.locs} checked, ${S.ok} OK, ${S.var + S.stale} variance, ${S.pending} pending. Counted ${S.counted} of ${S.checkedExp} expected pcs.` + (vlist.length ? ` Variances: ${vlist.join('; ')}` : '');
      await addAlert(s, { type: 'report', title: `${sec.label} check finished`, body: text, sec: sec.key, by: me.id, ok: !vlist.length });
      return J({ ok: true, text });
    }

    // v1.74 before the evening count the day's stock movements are confirmed complete (or "no movements today" is declared)
    if (path === 'moves/confirm' && method === 'POST') {
      need('move'); await openDay(body.date); const day: any = await ensureToday(s);
      if ((day.round || 'morning') !== 'morning') return J({ ok: true, already: true });
      const { mvs } = await loadDay(s, today, 'morning'); const n = mvs.filter((m: any) => !m.void).length;
      const none = !!body.none; if (!none && !n) return err('No movements are entered — choose "No movements today" if there were none.', 409);
      if (none && n) return err(`${n} movement${n > 1 ? 's are' : ' is'} already entered — confirm them instead.`, 409);
      day.mvConfirm = { by: me.id, byName: me.name, at: now(), none, count: n }; await s.setJSON(`day/${today}`, day);
      await addAlert(s, { type: 'info', title: none ? 'No stock movements today' : 'Stock movements confirmed', body: `${me.name} ${none ? 'declared no stock movements for today' : `confirmed ${n} stock movement${n > 1 ? 's' : ''} as complete`}.`, by: me.id });
      return J({ ok: true, mvConfirm: day.mvConfirm });
    }
    if (path === 'round' && method === 'POST') {
      need('move'); const day = await openDay(body.date);
      { const eo = (await getSettings(s)).eveOpen || '17:00'; if (body.round === 'evening' && me.role !== 'admin' && /^\d\d:\d\d$/.test(eo) && hmOf() < eo) return err(`The evening count opens at ${hm12(eo)}.`, 409); }   // v2.48
      if (body.round === 'evening' && (day.round || 'morning') === 'morning' && !day.mvConfirm && !day.waived?.movements && !(me.role === 'admin' && body.force)) return err("Confirm today's stock movements (or declare none) before the evening count.", 409);
      const to = body.round === 'evening' ? 'evening' : 'morning';
      if (to === 'morning' && me.role !== 'admin') return err('Only admin can go back to the morning count', 403);
      day.round = to; if (to === 'evening') { day.eveningAt = now(); day.eveningBy = me.id; }
      await s.setJSON(`day/${today}`, day);
      const locs = await getLocs(s); const settings = await getSettings(s); const d = await loadDay(s, today, 'morning');
      const r = roundsDone(locs, day, d.mvs, d.counts, [], settings).morning;
      await addAlert(s, { type: 'info', title: to === 'evening' ? 'Evening count started' : 'Back to morning count', body: `${me.name} ${to === 'evening' ? 'finished end-of-day entries and started the evening count' : 'reopened the morning count'}. Morning count: ${r.done}/${r.locs} verified.`, by: me.id });
      return J({ ok: true, round: to });
    }

    if (path === 'txns' && method === 'POST') {
      need('move'); await openDay(body.date);
      const locs = await getLocs(s); const byId = Object.fromEntries(locs.map((l) => [l.id, l]));
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 100);
      if (!rows.length) return err('No entries');
      const out: any[] = [];
      for (const [i, x] of rows.entries()) {
        const T = TXN_TYPES.find((t: any) => t.k === x.type); if (!T) return err(`Row ${i + 1}: choose a type`);
        if (T.admin && me.role !== 'admin') return err(`Row ${i + 1}: ${T.label} is admin only`, 403);
        const loc = byId[x.locId]; if (!loc) return err(`Row ${i + 1}: choose a location`);
        const qty = Math.max(0, Math.round(+x.qty || 0)); const wt = Math.max(0, r3(x.wt));
        if (!qty && !wt) return err(`Row ${i + 1}: enter quantity or weight`);
        if (qty && !x.item) return err(`Row ${i + 1}: choose the item`);
        const bad = refCheck(T.k, x.ref); if (bad) return err(`Row ${i + 1}: ${bad}`);   // v2.45
        const pf = await partyFor(s, T.k, x.party); if (pf.error) return err(`Row ${i + 1}: ${pf.error}`);   // v2.52
        out.push({ party: pf.party, T, loc, qty, wt, item: String(x.item || '').slice(0, 40), ref: REF_RULES[T.k] ? refNorm(x.ref) : String(x.ref || '').slice(0, 60), note: String(x.note || '').slice(0, 200) });
      }
      {   // v2.45 the same invoice number entered before → ask first (one bill can have several items); v2.47 exactly the same entry → only admin can save it again
        const keys = [...new Set(out.filter((r) => REF_RULES[r.T.k] && r.ref).map((r) => refKey(r.ref)))]; const f = keys.length ? await refFind(s, keys, today) : {};
        const dup = Object.values(f).flat().map((m: any) => refDupInfo(m, byId, users));
        for (const d of dup) d.same = out.some((r) => REF_RULES[r.T.k] && refKey(r.ref) === refKey(d.ref) && r.loc.id === d.locId && sameLeg(d, r.T.dir, r.item, r.qty, r.wt));
        if (dup.some((d: any) => d.same) && (!body.dupOk || (body.dupOk !== 'same' || me.role !== 'admin'))) return J({ error: 'Exactly the same entry is already saved', dup, same: true }, 409);
        if (dup.length && !body.dupOk) return J({ error: `Invoice ${[...new Set(dup.map((d: any) => d.ref))].join(', ')} already entered`, dup }, 409);
      }
      const saved = [];
      const dd = await loadDay(s, today); const expAll = computeExpected(dd.day.opening, dd.mvs);
      for (const r of out) {
        const sign = r.T.dir;
        const gaNo = APK[r.T.k] ? await apprNo(s, APK[r.T.k]) : '';   // v2.56
        const mv = { ...(r.party ? { party: r.party } : {}), id: `${now()}-${rid()}`, date: today, kind: sign > 0 ? 'in' : 'out', txn: r.T.k, reason: r.T.label, ref: gaNo || r.ref, note: r.note, qty: r.qty, wtTotal: r.wt,
          legs: [{ locId: r.loc.id, lines: r.qty ? { [r.item]: sign * r.qty } : {}, wt: r.loc.sec === 'box' && ((expAll[r.loc.id]?.wt || 0) > 0 || sign > 0) ? sign * r.wt : 0 }]   /* v1.28: weight for boxes only */, by: me.id, at: now(), eod: true };
        const L0 = (expAll[r.loc.id] ||= { lines: {}, wt: 0 }); L0.wt = r3(L0.wt + mv.legs[0].wt);
        (mv as any).no = await txnNo(s, today, mv.id);
        await s.setJSON(`mv/${today}/${mv.id}`, mv); saved.push(mv); await refIndex(s, mv);
        if (gaNo) await s.setJSON(`appr/${gaNo}`, { no: gaNo, kind: APK[r.T.k], party: r.party || null, date: today, at: mv.at, by: me.id, byName: me.name, mvId: mv.id, locId: r.loc.id, lines: r.qty ? { [r.item]: r.qty } : {}, wt: Math.abs(mv.legs[0].wt || 0), note: r.note, events: [] });
      }
      { const dd: any = await ensureToday(s); if ((dd.round || 'morning') === 'morning' && dd.mvConfirm) { dd.mvConfirm = null; await s.setJSON(`day/${today}`, dd); } }
      return J({ ok: true, saved: saved.length, mvs: saved.map((m: any) => ({ id: m.id, txn: m.txn, ref: m.ref })) });
    }

    if (path === 'move' && method === 'POST') {
      need(body.kind === 'set' ? 'setup' : 'move');
      if (body.reason === 'Stock withdrawal' && me.role !== 'admin') return err('Stock withdrawal is admin only', 403);
      await openDay(body.date);
      const locs = await getLocs(s);
      const byId = Object.fromEntries(locs.map((l) => [l.id, l]));
      const clean = (o: any) => { const r: any = {}; for (const [t, n] of Object.entries(o || {})) { const v = Math.round(+(n as any) || 0); if (v) r[t] = v; } return r; };
      const neg = (o: any) => Object.fromEntries(Object.entries(o).map(([t, n]: any) => [t, -n]));
      let legs: any[] = [];
      const lines = clean(body.lines); const wt = r3(body.wt);
      if (body.kind === 'in') { if (!byId[body.locId]) return err('Pick a location'); legs = [{ locId: body.locId, lines, wt }]; }
      else if (body.kind === 'out') { if (!byId[body.locId]) return err('Pick a location'); legs = [{ locId: body.locId, lines: neg(lines), wt: -wt }]; }
      else if (body.kind === 'move') {
        if (!byId[body.locId] || !byId[body.toLocId] || body.locId === body.toLocId) return err('Pick two different locations');
        // keep each piece's jewellery type when it moves to a location of another type; v1.77 a blank source purity takes the destination's, so a refill joins the counter's own line
        const toLines: any = {}; for (const [k, n] of Object.entries(lines)) { const k2 = lineKey(byId[body.toLocId], itemOf(k), jtOfLine(byId[body.locId], k), purOfLine(byId[body.locId], k) || defaultPur(byId[body.toLocId])); toLines[k2] = (toLines[k2] || 0) + (n as number); }
        legs = [{ locId: body.locId, lines: neg(lines), wt: -wt }, { locId: body.toLocId, lines: toLines, wt: r3(body.toWt ?? wt) }];
      } else if (body.kind === 'set' || body.kind === 'accept') {
        if (body.kind === 'accept') need('accept');
        const loc = byId[body.locId]; if (!loc) return err('Pick a location');
        const { day, mvs, counts } = await loadDay(s, today);
        const exp = computeExpected(day.opening, mvs)[loc.id] || { lines: {}, wt: 0 };
        let target: any;
        if (body.kind === 'set' && body.lines != null && sumLines(exp.lines) > 0 && !sumLines(clean(body.lines)) && !body.emptyOk) return err(`This would remove all ${sumLines(exp.lines)} pcs from ${loc.name}. Reload the app and confirm that it is empty.`, 409);   // v2.29
        if (body.kind === 'set') target = { lines: body.lines == null ? exp.lines : clean(body.lines), wt: body.wt == null ? exp.wt : r3(body.wt) };
        else {
          const c = latestCounts(counts)[loc.id]; if (!c) return err('No count to accept');
          if (c.mode !== 'weight' && sumLines(exp.lines) > 0 && !sumLines(c.lines) && !body.emptyOk) return err(`This count has 0 pieces but ${loc.name} should hold ${sumLines(exp.lines)}. Ask for a recount — or update the app and confirm that it is empty.`, 409);   // v2.28
          target = { lines: c.mode === 'weight' ? exp.lines : c.lines, wt: c.mode === 'count' ? exp.wt : c.wt }; body.countId = c.id;
        }
        const d: any = {}; for (const t of new Set([...Object.keys(exp.lines), ...Object.keys(target.lines)])) { const v = (target.lines[t] || 0) - (exp.lines[t] || 0); if (v) d[t] = v; }
        legs = [{ locId: loc.id, lines: d, wt: r3(target.wt - exp.wt) }];
        if (!sumLines(d) && !Object.keys(d).length && !legs[0].wt) return J({ ok: true, nochange: true });
      } else return err('Unknown movement');
      if (!legs.some((l) => Object.keys(l.lines).length || l.wt)) return err('Enter a quantity or weight');
      const txnK = TXN_TYPES.find((t: any) => t.label === body.reason)?.k || ({ 'Sales return': 'salesReturn' } as any)[body.reason];   // v2.45 invoice number rules
      const pfM = body.kind === 'in' || body.kind === 'out' ? await partyFor(s, txnK, body.party) : { party: null } as any; if (pfM.error) return err(pfM.error);   // v2.52
      if ((body.kind === 'in' || body.kind === 'out') && REF_RULES[txnK]) {
        const bad = refCheck(txnK, body.ref); if (bad) return err(bad); body.ref = refNorm(body.ref);
        { const f = await refFind(s, [refKey(body.ref)], today); const dup = Object.values(f).flat().map((m: any) => refDupInfo(m, byId, users)); const L0 = legs[0] || { lines: {}, wt: 0 };
          for (const d of dup) d.same = d.locId === L0.locId && JSON.stringify(Object.entries(d.lines || {}).sort()) === JSON.stringify(Object.entries(L0.lines || {}).sort()) && Math.abs((+d.wt || 0) - (+L0.wt || 0)) < 0.0005;
          if (dup.some((d: any) => d.same) && (body.dupOk !== 'same' || me.role !== 'admin')) return J({ error: 'Exactly the same entry is already saved', dup, same: true }, 409);
          if (dup.length && !body.dupOk) return J({ error: `Invoice ${body.ref} already entered`, dup }, 409); }
      }
      if (body.strict && body.kind === 'move') {   // v1.77 refill screen: cannot take more than the source is expected to hold
        const { day: sd, mvs: sm } = await loadDay(s, today); const have = (computeExpected(sd.opening, sm)[body.locId] || { lines: {} }).lines;
        for (const [k, n] of Object.entries(lines)) if ((n as number) > (have[k] || 0)) return err(`${byId[body.locId].name} only has ${have[k] || 0} ${keyText(byId[body.locId], k)}`, 409);
      }
      const gaNoM = body.kind === 'out' && APK[txnK] ? await apprNo(s, APK[txnK]) : ''; if (gaNoM) body.ref = gaNoM;   // v2.56
      const mv = { ...(pfM.party ? { party: pfM.party } : {}), id: `${now()}-${rid()}`, date: today, kind: body.kind, txn: TXN_TYPES.find((t: any) => t.label === body.reason)?.k, wtTotal: r3(body.wtTotal ?? body.wt), reason: String(body.reason || '').slice(0, 60), ref: String(body.ref || '').slice(0, 60), note: String(body.note || '').slice(0, 300), legs, by: me.id, at: now(), ...(body.kind === 'accept' ? { countId: body.countId } : {}), ...(body.kind === 'move' && body.revOf ? { revOf: String(body.revOf).slice(0, 40) } : {}) };   // v1.98 revOf = reversal of a refill / transfer
      if (body.kind === 'move') (mv as any).recv = { state: 'pending' };   // v1.74 phase 10: the receiving side confirms the transfer
      (mv as any).no = await txnNo(s, today, mv.id);
      await s.setJSON(`mv/${today}/${mv.id}`, mv); await refIndex(s, mv);
      if (gaNoM) { const L: any = {}; for (const [k, n] of Object.entries(legs[0].lines || {})) L[k] = Math.abs(n as number); await s.setJSON(`appr/${gaNoM}`, { no: gaNoM, kind: APK[txnK], party: pfM.party || null, date: today, at: mv.at, by: me.id, byName: me.name, mvId: mv.id, locId: legs[0].locId, lines: L, wt: Math.abs(legs[0].wt || 0), note: mv.note, events: [] }); }
      if (body.kind === 'set' || body.kind === 'accept') await audit(s, me, body.kind === 'accept' ? 'count-approved' : 'stock-set', { locId: body.locId });
      { const dd: any = await ensureToday(s); if ((dd.round || 'morning') === 'morning' && dd.mvConfirm) { dd.mvConfirm = null; await s.setJSON(`day/${today}`, dd); } }   // v1.74 a new movement needs re-confirming
      if (body.kind === 'set' || body.kind === 'accept') {
        const loc = byId[body.locId];
        await addAlert(s, { type: 'info', title: `${body.kind === 'accept' ? 'Count accepted' : 'Count set'} · ${loc.name}`, body: `${me.name} changed stock by ${Object.entries(legs[0].lines).map(([t, n]: any) => `${t} ${n > 0 ? '+' : ''}${n}`).join(', ') || '0 pcs'}${legs[0].wt ? `, ${legs[0].wt > 0 ? '+' : ''}${legs[0].wt} g` : ''}. ${mv.note}`, locId: loc.id, by: me.id });
      }
      return J({ ok: true, mv });
    }

    // v1.74 phase 10 — transfer acceptance: stock moves at once (so counts stay right) but the receiving side must confirm what arrived
    if (path === 'move/receive' && method === 'POST') {
      need('move'); await openDay(body.date);
      const key = `mv/${today}/${String(body.id).replace(/[^a-z0-9-]/gi, '')}`;
      const mv: any = await s.get(key, { type: 'json' }); if (!mv || mv.kind !== 'move' || mv.void) return err('Transfer not found');
      if (mv.recv && mv.recv.state !== 'pending' && !can('accept')) return err('Already ' + mv.recv.state, 409);
      if (mv.by === me.id && !can('accept')) return err('The person who sent the transfer cannot confirm it — ask the receiving side.', 403);
      const ok = body.ok !== false; const why = String(body.why || '').trim().slice(0, 140);
      if (!ok && !why) return err('Say what is different (what arrived)');
      mv.recv = { state: ok ? 'received' : 'disputed', by: me.id, byName: me.name, at: now(), why };
      await s.setJSON(key, mv);
      await audit(s, me, ok ? 'transfer-received' : 'transfer-disputed', { movement: mv.id, why });
      if (!ok) { const locs = await getLocs(s); const to = locs.find((l: any) => mv.legs?.[1]?.locId === l.id); await addAlert(s, { type: 'variance', title: `Transfer not as stated${to ? ' · ' + to.name : ''}`, body: `${me.name}: ${why}`, by: me.id }); }
      return J({ ok: true, mv });
    }

    // v1.94 reopen a past day's evening count / evening cash for late completion, and finish it
    // v2.01 count checklist — store in-charge / admin ticks every count of a round (OK / recheck) and signs off
    // v2.03 admin closes unfinished work that is not needed today (operation override; reason recorded, can be undone)
    if (path === 'waive' && method === 'POST') {
      if (me.role !== 'admin') return err('Only admin can close unfinished work', 403);
      const date = String(body.date || '');
      if (body.key === 'prevday') {   // v2.04 dismiss "<day> was not finished" (no late completion needed)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today) return err('Bad date');
        const kp = `day/${date}`; const pd: any = await s.get(kp, { type: 'json' }); if (!pd) return err('No record for that day');
        if (body.undo) delete pd.lateDismissed;
        else { const reason = String(body.reason || '').trim().slice(0, 200); if (!reason) return err('Give a reason');
          pd.lateDismissed = { by: me.id, byName: me.name, at: now(), reason };
          await addAlert(s, { type: 'info', title: `Closed by admin · ${date} unfinished work`, body: `${me.name}: ${reason}`, by: me.id }); }
        await audit(s, me, body.undo ? 'prevday-reopened' : 'prevday-closed-by-admin', { date, reason: body.reason || '' });
        await s.setJSON(kp, pd); return J({ ok: true });
      }
      if (date !== today) return err('Only today can be changed');
      const key = String(body.key || ''); if (!WAIVE_KEYS.includes(key)) return err('Unknown task');
      const k2 = `day/${date}`; const d: any = await s.get(k2, { type: 'json' }); if (!d) return err('No record for today'); if (d.status === 'closed') return err('The day is closed', 409);
      d.waived ||= {};
      if (body.undo) { delete d.waived[key]; await audit(s, me, 'task-reopened', { key }); }
      else { const reason = String(body.reason || '').trim().slice(0, 200); if (!reason) return err('Give a reason');
        d.waived[key] = { by: me.id, byName: me.name, at: now(), reason, label: String(body.label || key).slice(0, 60) };
        await audit(s, me, 'task-closed-by-admin', { key, reason });
        await addAlert(s, { type: 'info', title: `Closed by admin · ${String(body.label || key).slice(0, 60)}`, body: `${me.name}: ${reason}`, by: me.id }); }
      await s.setJSON(k2, d);
      return J({ ok: true, waived: d.waived });
    }
    if ((path === 'check/mark' || path === 'check/sign') && method === 'POST') {
      if (!isMgr()) return err('Only the store in-charge or admin can verify the count checklist', 403);
      const date = String(body.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return err('Bad date');
      const round = body.round === 'evening' ? 'evening' : 'morning';
      const key = `day/${date}`; const d: any = await s.get(key, { type: 'json' }); if (!d) return err('No record for that day');
      const C = ((d.ck ||= {})[round] ||= { items: {} });
      if (path === 'check/mark') {
        const locId = String(body.locId || '').slice(0, 60); if (!locId) return err('Location missing');
        const st = ['ok', 're', ''].includes(body.s) ? body.s : 'ok';
        if (!st) delete C.items[locId];
        else C.items[locId] = { s: st, cid: String(body.cid || '').slice(0, 60), note: String(body.note || '').slice(0, 200), by: me.id, byName: me.name, at: now() };
        if (C.signed && st === 're') delete C.signed;
        if (st === 're') await addAlert(s, { type: 'warn', title: `Recheck · ${String(body.locName || locId).slice(0, 60)}`, body: `${me.name}: ${C.items[locId].note || 'count needs checking'} (${round} count ${date})`, by: me.id });
      } else {
        C.signed = { by: me.id, byName: me.name, at: now(), note: String(body.note || '').slice(0, 200), n: +body.n || 0, disc: +body.disc || 0 };
        await audit(s, me, 'count-checklist-signed', { date, round, n: C.signed.n, disc: C.signed.disc });
      }
      await s.setJSON(key, d);
      return J({ ok: true, ck: d.ck });
    }
    if (path === 'late/open' && method === 'POST') {
      if (!isMgr()) return err('Only the admin or a manager can reopen a past evening count / cash', 403);
      const date = String(body.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today) return err('Choose a past day');
      if (date < istDate(new Date(Date.now() - 7 * 864e5))) return err('Only the last 7 days can be reopened', 409);
      const stock = !!body.stock, cash = !!body.cash; if (!stock && !cash) return err('Choose the evening count, the evening cash, or both');
      const reason = String(body.reason || '').trim().slice(0, 60); if (!reason) return err('Choose the reason');
      const key = `day/${date}`; const d: any = await s.get(key, { type: 'json' }); if (!d) return err('No record for that day');
      d.late = { open: true, stock, cash, reason, note: String(body.note || '').slice(0, 200), by: me.id, byName: me.name, at: now() };
      (d.lateLog ||= []).push({ ...d.late, action: 'opened' });
      await s.setJSON(key, d);
      await audit(s, me, 'late-opened', { date, stock, cash, reason });
      await addAlert(s, { type: 'info', title: `Late evening ${[stock && 'count', cash && 'cash'].filter(Boolean).join(' + ')} opened · ${date}`, body: `${me.name}: ${reason}${d.late.note ? ' — ' + d.late.note : ''}`, by: me.id });
      return J({ ok: true, day: d });
    }
    if (path === 'late/close' && method === 'POST') {
      if (!isMgr()) return err('Only the admin or a manager can finish a late evening count / cash', 403);
      const date = String(body.date || ''); const key = `day/${date}`; const d: any = await s.get(key, { type: 'json' });
      if (!d?.late?.open) return err('That day is not open for late completion', 409);
      const locs = await getLocs(s); const settings = await getSettings(s);
      let res: any = null;
      if (d.late.stock) { const L = await loadDay(s, date, 'evening'); const mc = L.allCounts.filter((c: any) => (c.round || 'morning') === 'morning'); const rd = roundsDone(locs, d, L.mvs, mc, L.counts, settings);
        res = rd.evening; d.summary = { ...(d.summary || {}), rounds: rd }; }
      d.late = { ...d.late, open: false, closedBy: me.id, closedByName: me.name, closedAt: now(), result: res ? { done: res.done, locs: res.locs, var: res.var } : null };
      (d.lateLog ||= []).push({ action: 'finished', by: me.id, byName: me.name, at: now(), result: d.late.result });
      await s.setJSON(key, d);
      await audit(s, me, 'late-finished', { date, result: d.late.result });
      await addAlert(s, { type: res && res.var ? 'variance' : 'report', ok: !(res && res.var), title: `Late evening completion finished · ${date}`, body: `${me.name}${res ? ` · evening count ${res.done}/${res.locs} verified${res.var ? `, ${res.var} mismatch(es)` : ''}` : ''}${d.late.cash ? ' · evening cash reopened for late closing' : ''}`, by: me.id });
      if (res && res.locs && res.done >= res.locs) { try { await tellSop({ type: 'count-evening', date, by: me.name, note: `late · ${res.done}/${res.locs} verified` }); } catch {} }
      return J({ ok: true, day: d });
    }

    // v1.93 admin: edit a stock entry or refill / transfer of the open day — rebuilt like a new entry; the original is kept in mv.edits, audited and alerted
    if (path === 'move/edit' && method === 'POST') {
      if (me.role !== 'admin') return err('Only the admin can edit stock entries', 403);
      const past = /^\d{4}-\d{2}-\d{2}$/.test(body.day || '') && body.day < today ? body.day : '';   // v2.39 past day: record correction, admin PIN
      if (past) { if (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN' : 'Enter your PIN to change a past day', 403); }
      else await openDay(body.date);
      const key = `mv/${past || today}/${String(body.id).replace(/[^a-z0-9-]/gi, '')}`;
      const mv: any = await s.get(key, { type: 'json' }); if (!mv) return err('Entry not found');
      if (mv.void) return err('This entry was reversed — it cannot be edited', 409);
      if (!['in', 'out', 'move'].includes(mv.kind)) return err('Count corrections cannot be edited here — set the count again instead', 409);
      const why = String(body.why || '').trim().slice(0, 140); if (!why) return err('Give a reason for the change');
      const locs = await getLocs(s); const byId = Object.fromEntries(locs.map((l) => [l.id, l]));
      const clean = (o: any) => { const r: any = {}; for (const [t, n] of Object.entries(o || {})) { const v = Math.max(0, Math.round(+(n as any) || 0)); if (v) r[String(t).slice(0, 60)] = v; } return r; };
      const neg = (o: any) => Object.fromEntries(Object.entries(o).map(([t, n]: any) => [t, -n]));
      const lines = clean(body.lines); const wt = Math.max(0, r3(body.wt || 0));
      let kind = mv.kind, txn = mv.txn, reason = mv.reason;
      if (mv.kind !== 'move' && body.txn) {   // the type can change (e.g. Sale ↔ Sales return)
        const T = TXN_TYPES.find((t: any) => t.k === body.txn); if (!T) return err('Choose the type');
        txn = T.k; reason = T.label; kind = T.dir > 0 ? 'in' : 'out';
      } else if (mv.kind !== 'move' && body.reason) reason = String(body.reason).slice(0, 60);
      let legs: any[];
      if (kind === 'move') {
        const from = byId[body.locId], to = byId[body.toLocId];
        if (!from || !to || from.id === to.id) return err('Pick two different locations');
        const toLines: any = {}; for (const [k, n] of Object.entries(lines)) { const k2 = lineKey(to, itemOf(k), jtOfLine(from, k), purOfLine(from, k) || defaultPur(to)); toLines[k2] = (toLines[k2] || 0) + (n as number); }
        legs = [{ locId: from.id, lines: neg(lines), wt: -wt }, { locId: to.id, lines: toLines, wt: r3(body.toWt ?? wt) }];
      } else {
        const loc = byId[body.locId]; if (!loc) return err('Pick a location');
        const sign = kind === 'in' ? 1 : -1; const keepWt = loc.sec === 'box';
        legs = [{ locId: loc.id, lines: sign > 0 ? lines : neg(lines), wt: keepWt ? sign * wt : 0 }];
      }
      if (!legs.some((l) => Object.keys(l.lines).length || l.wt)) return err('Enter a quantity or weight');
      const before = { kind: mv.kind, txn: mv.txn, reason: mv.reason, ref: mv.ref, note: mv.note, legs: mv.legs, qty: mv.qty, wtTotal: mv.wtTotal };
      const touched = [...new Set([...(mv.legs || []), ...legs].map((l: any) => l.locId))];
      Object.assign(mv, { kind, txn, reason, legs, ref: body.ref != null ? String(body.ref).slice(0, 60) : mv.ref, note: body.note != null ? String(body.note).slice(0, 200) : mv.note,
        qty: Object.values(lines).reduce((a: number, n: any) => a + n, 0) || mv.qty, wtTotal: wt || 0, editedAt: now(), editLocs: [...new Set([...(mv.editLocs || []), ...touched])] });
      (mv.edits ||= []).push({ at: now(), by: me.id, byName: me.name, why, before, ...(past ? { past: true } : {}) });
      if (kind === 'move' && !past) mv.recv = { state: 'pending', reset: 'edited' };   // the receiving side confirms the corrected transfer again
      await s.setJSON(key, mv); await refIndex(s, mv);
      await audit(s, me, 'movement-edited', { movement: mv.id, reason: why, ...(past ? { day: past } : {}) });
      if (past) { await addAlert(s, { type: 'info', title: `Past entry edited · ${mv.reason || mv.kind} · ${past}`, body: `${me.name} corrected a ${before.reason || before.kind} entry of ${past}${mv.ref ? ` (${mv.ref})` : ''}. Record only — today's stock is not changed. Reason: ${why}`, by: me.id }); return J({ ok: true, mv }); }
      { const dd: any = await ensureToday(s); if ((dd.round || 'morning') === 'morning' && dd.mvConfirm) { dd.mvConfirm = null; await s.setJSON(`day/${today}`, dd); } }
      await addAlert(s, { type: 'info', title: `Stock entry edited · ${mv.reason || mv.kind}`, body: `${me.name} changed a ${before.reason || before.kind} entry${mv.ref ? ` (${mv.ref})` : ''}. Reason: ${why}`, by: me.id });
      return J({ ok: true, mv });
    }

    if (path === 'move/void' && method === 'POST') {
      need('move');
      const past = /^\d{4}-\d{2}-\d{2}$/.test(body.day || '') && body.day < today ? body.day : '';   // v2.39 past day: admin + PIN, record only
      if (past) { if (me.role !== 'admin') return err('Only the admin can change a past day', 403); if (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN' : 'Enter your PIN to change a past day', 403); }
      else await openDay(body.date);
      const key = `mv/${past || today}/${String(body.id).replace(/[^a-z0-9-]/gi, '')}`;
      const mv: any = await s.get(key, { type: 'json' }); if (!mv) return err('Not found');
      if (mv.void) return err('Already reversed', 409);
      if (mv.kind === 'set' || mv.kind === 'accept') need('setup');
      if (!String(body.why || '').trim()) return err('Give a reason to reverse this entry');   // v1.74 reversals are audited, never deleted
      if (APK[mv.txn] && mv.ref) { const a: any = await s.get(`appr/${mv.ref}`, { type: 'json' }); if (a && (a.events || []).some((e: any) => !e.void)) return err(`Returns / sales are posted against ${mv.ref} — reverse those first`, 409); if (a) { a.void = { at: now(), by: me.id, why: String(body.why).slice(0, 120) }; await s.setJSON(`appr/${mv.ref}`, a); } }   // v2.56
      if (mv.appr && (mv.txn === 'grandApprovalReturn' || mv.txn === 'partnerReturn')) { const a: any = await s.get(`appr/${mv.appr}`, { type: 'json' }); const e = a?.events?.find((x: any) => x.mvId === mv.id); if (e) { e.void = { at: now(), by: me.id }; await s.setJSON(`appr/${mv.appr}`, a); } }
      await audit(s, me, 'movement-reversed', { movement: mv.id, reason: String(body.why).slice(0, 120) });
      mv.void = { by: me.id, byName: me.name, at: now(), why: String(body.why || '').slice(0, 120), ...(past ? { past: true } : {}) };
      await s.setJSON(key, mv);
      if (past) { await addAlert(s, { type: 'info', title: `Past entry reversed · ${past}`, body: `${me.name} reversed a ${mv.reason || mv.kind} entry of ${past}. Record only — today's stock is not changed. Reason: ${mv.void.why}`, by: me.id }); return J({ ok: true }); }
      { const dd: any = await ensureToday(s); if ((dd.round || 'morning') === 'morning' && dd.mvConfirm) { dd.mvConfirm = null; await s.setJSON(`day/${today}`, dd); } }
      await addAlert(s, { type: 'info', title: 'Stock entry reversed', body: `${me.name} reversed a ${mv.reason || mv.kind} entry. Reason: ${mv.void.why}`, by: me.id });
      return J({ ok: true });
    }


    // v1.80 admin: merge duplicate locations (e.g. one box that was set up as several "HUID Buffer" boxes, one per item) into ONE location.
    // Today's opening stock of the others moves into the target as separate item lines; the old locations are switched off (history kept).
    if (path === 'loc/merge' && method === 'POST') {
      if (me.role !== 'admin') return err('Only the admin can merge locations', 403);
      if (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN' : 'Enter your PIN to merge locations', 403);
      await openDay(body.date);
      const dayRec: any = await ensureToday(s); if (dayRec.status === 'closed') return err('The day is closed — reopen it before merging locations', 409);
      const data = await s.get('cfg/locs', { type: 'json' });
      const T = data.locs.find((l: any) => l.id === body.targetId); if (!T) return err('Choose the location to keep');
      const ids: string[] = [...new Set<string>((Array.isArray(body.sourceIds) ? body.sourceIds : []).map(String))].filter((i) => i !== T.id);
      if (!ids.length) return err('Choose at least one more location to merge into it');
      const src = ids.map((i) => data.locs.find((l: any) => l.id === i)); if (src.some((l: any) => !l)) return err('Unknown location');
      if (src.some((l: any) => l.sec !== T.sec)) return err('Only locations of the same kind can be merged (box with box, tray with tray…)');
      const { mvs, counts } = await loadDay(s, today);
      const live = mvs.filter((m: any) => !m.void && m.legs.some((g: any) => ids.includes(g.locId)));
      if (live.some((m: any) => m.legs.some((g: any) => ids.includes(g.locId) && g.wt))) return err('Some of these locations have weight entries today. Void them (Day log) before merging.', 409);
      const expBefore = computeExpected(dayRec.opening || {}, mvs); const movedPcs = ids.reduce((a, i) => a + sumLines((expBefore[i] || { lines: {} }).lines), 0);
      const op = dayRec.opening || (dayRec.opening = {});
      const to = (op[T.id] ||= { lines: {}, wt: 0 }); let moved = 0;
      const conv = (from: any, k: string) => lineKey(T, itemOf(k), jtOfLine(from, k), purOfLine(from, k) || defaultPur(T));
      for (const L of src) {
        const o = op[L.id]; if (o) { for (const [k, n] of Object.entries(o.lines || {})) { const k2 = conv(L, k); to.lines[k2] = (to.lines[k2] || 0) + (n as number); moved += n as number; } op[L.id] = { lines: {}, wt: 0 }; }
      }
      if (T.sec === 'box') { if (body.wt == null || body.wt === '' || !(+body.wt >= 0)) return err('Enter the weight of the merged box (g)'); to.wt = r3(body.wt); }
      await s.setJSON(`day/${today}`, dayRec);
      // today's piece entries on the old locations follow the stock to the target
      for (const m of live) { for (const g of m.legs) if (ids.includes(g.locId)) { const from = data.locs.find((l: any) => l.id === g.locId); const nl: any = {}; for (const [k, n] of Object.entries(g.lines || {})) { const k2 = conv(from, k); nl[k2] = (nl[k2] || 0) + (n as number); } g.locId = T.id; g.lines = nl; } await s.setJSON(`mv/${today}/${m.id}`, m); }
      // counts already taken on the old locations no longer describe anything: voided, kept in history
      for (const c of counts.filter((c: any) => !c.void && ids.includes(c.locId))) { c.void = { by: me.id, byName: me.name, at: now(), reason: `Merged into ${T.name}` }; await s.setJSON(`ct/${today}/${c.locId}/${c.id}`, c); }
      for (const L of src) { L.active = false; L.mergedInto = T.id; }
      await s.setJSON('cfg/locs', data);
      moved = movedPcs; await audit(s, me, 'locations-merged', { into: T.id, name: T.name, from: ids, pcs: moved });
      await addAlert(s, { type: 'info', title: `Locations merged · ${T.name}`, body: `${me.name} merged ${ids.length} location${ids.length === 1 ? '' : 's'} into ${T.name} (${moved} pcs).`, by: me.id });
      return J({ ok: true, moved });
    }

    if (path === 'loc' && method === 'POST') {
      need('setup');
      const data = await s.get('cfg/locs', { type: 'json' });
      const L = body.loc || {};
      const fields = ['sec', 'group', 'name', 'purity', 'cat', 'itemType', 'boxNo', 'insert', 'qty', 'empty', 'mode', 'images', 'note', 'order', 'erpName', 'itemNotes', 'area', 'sub', 'jtype', 'jtypes', 'cover', 'spot'];
      let loc = data.locs.find((l: any) => l.id === L.id); let before: any = null;
      if (L.active === false && loc) {
        const day = await ensureToday(s); const { mvs } = await loadDay(s, today);
        const e = computeExpected(day.opening, mvs)[loc.id];
        if (e && (sumLines(e.lines) || e.wt)) {
          // Deleting a location that still holds stock: admin only, with a reason; stock is written off to zero (logged)
          if (me.role !== 'admin') return err('This location still has stock. Move it or set it to zero first — or ask admin to delete it.', 409);
          if (!String(body.reason || '').trim()) return err('Give a reason to delete a location that still has stock', 409);
          const neg: any = {}; for (const [t, n] of Object.entries(e.lines)) if (n) neg[t] = -(n as number);
          const mv = { id: `${now()}-${rid()}`, date: today, kind: 'set', reason: 'Location deleted', note: String(body.reason).slice(0, 200), legs: [{ locId: loc.id, lines: neg, wt: -(e.wt || 0) }], by: me.id, at: now() };
          (mv as any).no = await txnNo(s, today, mv.id);
          await s.setJSON(`mv/${today}/${mv.id}`, mv);
          await addAlert(s, { type: 'info', title: `Location deleted · ${loc.name}`, body: `${me.name} deleted ${loc.name} with ${sumLines(e.lines)} pcs${e.wt ? ` / ${e.wt} g` : ''} written off. Reason: ${body.reason}`, by: me.id });
        }
        loc.active = false; loc.deletedAt = now(); loc.deletedBy = me.id;
        await audit(s, me, 'loc-deleted', { locId: loc.id, reason: String(body.reason || '').slice(0, 120) });
      } else if (loc) { before = JSON.parse(JSON.stringify(loc)); for (const f of fields) if (f in L) loc[f] = L[f]; loc.active = true; }
      else {
        if (!SECTIONS.find((x) => x.key === L.sec) || !L.name) return err('Section and name are required');
        loc = { id: (L.sec === 'counter' ? 'C' : L.sec === 'tray' ? 'T' : 'B') + now().toString(36), active: true, images: [] };
        for (const f of fields) if (f in L) loc[f] = L[f];
        loc.order = loc.order ?? data.locs.length + 1;
        data.locs.push(loc);
        await audit(s, me, 'loc-created', { locId: loc.id, ch: [['name', '', loc.name], ['section', '', loc.sec], ...(loc.boxNo ? [['box no', '', String(loc.boxNo)]] : [])] });
      }
      if (loc && Array.isArray(loc.jtypes)) {   // v1.14 several jewellery types: keep list valid, jtype = single type or Mixed
        loc.jtypes = normJts(loc.jtypes);
        if (loc.jtypes.length === 1) loc.jtype = loc.jtypes[0]; else if (loc.jtypes.length > 1) loc.jtype = 'Mixed'; else delete loc.jtypes;
      }
      await s.setJSON('cfg/locs', data);
      if (before) {   // v2.37 audit trail: what changed on the location (before → after)
        const show = (v: any) => v == null ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? '' : String(v).slice(0, 40);
        const FL: any = { sec: 'section', cat: 'category', itemType: 'item', boxNo: 'box no', qty: 'slots', empty: 'empty slots', mode: 'count mode', erpName: 'ERP name', area: 'main location', sub: 'sub location', jtype: 'jewellery type', jtypes: 'jewellery types', cover: 'cover weight', spot: 'random check' };
        const ch: any[] = before.active === false ? [['status', 'deleted', 'active']] : []; let photos = false;
        for (const f of fields) if (JSON.stringify(before[f] ?? null) !== JSON.stringify(loc[f] ?? null)) { if (f === 'images') photos = true; else if (f !== 'order' && f !== 'itemNotes' && f !== 'jtype') ch.push([FL[f] || f, show(before[f]), show(loc[f])]); }
        if (ch.length) await audit(s, me, 'loc-edited', { locId: loc.id, ch: ch.slice(0, 20) });
        if (photos) await audit(s, me, 'loc-photos', { locId: loc.id, n: (loc.images || []).length });
      }
      return J({ ok: true, loc });
    }

    if (path === 'img' && method === 'POST') {
      const isCash = !!body.cash; if (isCash) { if (!can('cash') && !can('cashVerify')) need('cash'); }   // v1.74 ERP report evidence
      const isDoc = !!body.doc;   // v1.19 business documents (v1.95 + Office, text, zip and 3D files), readable only with the docs permission
      if (isDoc) need('docsEdit'); else if (!isCash && !can('setup') && !can('count')) need('setup');
      const m = /^data:([\w.+\/-]+);base64,(.+)$/.exec(body.dataUrl || '');
      if (!m || !(isDoc ? DOC_MIMES.includes(m[1]) : /^image\/(jpeg|png|webp)$/.test(m[1]))) return err(isDoc ? 'This file type is not supported — use a photo, PDF, Excel, Word, PowerPoint, text, zip or 3D (GLB) file' : 'Bad image');
      const buf = Buffer.from(m[2], 'base64'); if (buf.length > (isDoc ? 4_000_000 : 1_500_000)) return err(isDoc ? 'File too large (max 4 MB)' : 'Image too large');
      const key = crypto.randomUUID();
      await s.set(`img/${key}`, buf, { metadata: { type: m[1], by: me.id, at: now(), ...(isDoc ? { doc: true, name: String(body.name || '').replace(/[\r\n"]/g, '').slice(0, 120) } : {}), ...(isCash ? { cash: true } : {}) } });
      return J({ key });
    }

    if (path === 'audit' && method === 'GET') { if (me.role !== 'admin') return err('Admin only', 403); const dte = (url.searchParams.get('date') || today).replace(/[^0-9-]/g, ''); return J({ date: dte, list: (await listJSON(s, `aud/${dte}/`)).sort((a: any, b: any) => b.at - a.at).slice(0, 400) }); }
    if (path === 'day/readiness' && method === 'GET') { if (!can('close') && !can('accept') && !can('reports')) need('close'); return J(await dayReadiness(s, today)); }
    // v1.74 phase 11 — one consolidated, printable daily report (any date; live for an open day, final for a closed one)
    if (path === 'day/report' && method === 'GET') {
      if (!can('close') && !can('accept') && !can('reports')) need('close');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '') ? url.searchParams.get('date')! : today;
      const locs = await getLocs(s); const settings = await getSettings(s); const users = await getUsers(s);
      const nm = (id: string) => users.find((u: any) => u.id === id)?.name || id || '';
      const ln = (id: string) => locs.find((l: any) => l.id === id)?.name || id;
      const dd = await loadDay(s, date, 'evening'); const rdy = await dayReadiness(s, date);
      const cash = await listJSON(s, `cash/${date}/`);
      const summary = daySummaryLine(locs, dd.day, dd.mvs, dd.counts, settings);
      const movements = dd.mvs.slice().sort((a: any, b: any) => a.at - b.at).map((m: any) => ({ at: m.at, kind: m.kind, reason: m.reason, by: nm(m.by), void: m.void ? { by: m.void.byName, why: m.void.why } : null, recv: m.recv ? { state: m.recv.state, by: m.recv.byName || '', why: m.recv.why || '' } : null,
        legs: (m.legs || []).map((g: any) => ({ loc: ln(g.locId), pcs: Object.values(g.lines || {}).reduce((a: number, n: any) => a + n, 0), wt: g.wt })) }));
      const spots = dd.allCounts.filter((c: any) => c.spotOf).map((c: any) => ({ loc: ln(c.locId), first: nm(c.spotBy), recount: nm(c.by), match: !!c.spotMatch }));
      const variances = locs.filter((l: any) => l.active !== false && ['var', 'stale'].includes(summarize(locs, dd.day.opening, dd.mvs, dd.counts, settings).status[l.id]?.state)).length;
      return J({ date, status: dd.day.status, round: dd.day.round || 'morning', shop: settings.shopName, summary, readiness: rdy.items.map((i: any) => ({ label: i.label, ok: i.ok, detail: i.detail })), movements, mvConfirm: dd.day.mvConfirm ? { by: nm(dd.day.mvConfirm.by), none: !!dd.day.mvConfirm.none, count: dd.day.mvConfirm.count } : null,
        cash: cash.map((c: any) => ({ counter: c.counter, shift: c.shift, physical: c.gt, erp: c.acme === '' ? null : c.acme, variance: c.variance ?? null, state: c.state, countedBy: c.countedByName, verifiedBy: c.verifiedByName, remarks: c.remarks || '' })),
        spots, openVariances: variances, closed: dd.day.report ? { at: dd.day.report.at, by: dd.day.report.byName } : null, override: dd.day.override || null, reopenLog: dd.day.reopenLog || [], generatedBy: me.name, generatedAt: now() });
    }
    if (path === 'close' && method === 'POST') {
      need('close');
      if (body.date !== today) return err('Only today can be closed');
      if (body.synced === false) return err('Not synchronised with the server — wait for "Synced" and try again.', 409);
      const rdy = await dayReadiness(s, today);   // v1.74 readiness is decided on the server; employees cannot bypass it
      if (!rdy.ready) {
        const why = rdy.items.filter((i: any) => !i.ok).map((i: any) => `${i.label} (${i.detail})`).join('; ');
        if (me.role !== 'admin') return err(`The day is not ready to close — ${why}.`, 409);
        if (!String(body.override || '').trim()) return err(`Not ready: ${why}. Admin must give a reason to close anyway.`, 409);
      }
      if (!rdy.ready) await audit(s, me, 'day-closed-override', { reason: String(body.override).slice(0, 120), failed: rdy.blocking });
      const day = await closeDay(s, today, me.id);
      await audit(s, me, 'day-closed', { ready: rdy.ready });
      { const cashNow = await listJSON(s, `cash/${today}/`); const rp = await dayReadiness(s, today);
        day.report = { at: now(), by: me.id, byName: me.name, readiness: rp.items.map((i: any) => ({ key: i.key, label: i.label, ok: i.ok, detail: i.detail })), movements: { count: (await loadDay(s, today)).mvs.filter((m: any) => !m.void).length, confirm: day.mvConfirm || null },
          cash: cashNow.map((c: any) => ({ counter: c.counter, shift: c.shift, physical: c.gt, erp: c.acme === '' ? null : c.acme, variance: c.variance ?? null, state: c.state, countedBy: c.countedByName, verifiedBy: c.verifiedByName, photo: !!c.erpPhoto, remarks: c.remarks || '' })) };
        if (body.override) day.override = { by: me.id, byName: me.name, why: String(body.override).slice(0, 200), failed: rdy.items.filter((i: any) => !i.ok).map((i: any) => i.key) };
        await s.setJSON(`day/${today}`, day); }
      const sm = day.summary;
      await addAlert(s, { type: 'close', title: `Day closed · ${today}`, body: `Closed by ${me.name}. Closing stock ${sm.closing} pcs (opening ${sm.opening}, in ${sm.in}, out ${sm.out}). Checked ${sm.checked}/${sm.locs}, variances ${sm.variances}. Closing becomes tomorrow's opening.`, by: me.id, ok: !sm.variances });
      return J({ ok: true, day });
    }
    if (path === 'reopen' && method === 'POST') {
      need('close'); if (me.role !== 'admin') return err('Only admin can reopen', 403);
      if (!String(body.reason || '').trim()) return err('Give a reason to reopen the day');
      if (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash) return err(body.pin ? 'Wrong PIN' : 'Enter your PIN to reopen the day', 403);
      const day = await s.get(`day/${today}`, { type: 'json' });
      if (!day || day.status !== 'closed') return err('Today is not closed');
      await audit(s, me, 'day-reopened', { reason: String(body.reason).slice(0, 120) });
      day.reopenLog = [...(day.reopenLog || []), { by: me.id, byName: me.name, at: now(), reason: String(body.reason).slice(0, 200), previousReport: day.report || null }];
      await addAlert(s, { type: 'info', title: `Day reopened · ${today}`, body: `${me.name} reopened the closed day. Reason: ${String(body.reason).slice(0, 120)}`, by: me.id });
      day.status = 'open'; delete day.closing; delete day.summary; delete day.report; day.reopenedBy = me.id; day.reopenedAt = now();
      await s.setJSON(`day/${today}`, day);
      return J({ ok: true });
    }

    if (path === 'history') {
      need('reports');
      const keys = (await dayKeys(s)).slice(-90).reverse();
      const days = await Promise.all(keys.map((k: string) => s.get(`day/${k}`, { type: 'json' })));
      return J({ days: days.filter(Boolean).map((d: any) => ({ date: d.date, status: d.status, summary: d.summary || null, closedBy: d.closedBy, autoClosed: d.autoClosed })) });
    }

    if (path === 'alerts') {
      need('alerts');
      const dates = (await dayKeys(s)).slice(-7);
      if (!dates.includes(today)) dates.push(today);
      const lists = await Promise.all(dates.map((d: string) => listJSON(s, `al/${d}/`)));
      const list = lists.flat().sort((a: any, b: any) => b.at - a.at).slice(0, 300);
      const seen = +((await s.get(`seen/${me.id}`)) || 0);
      return J({ alerts: list, seen });
    }
    if (path === 'alerts/seen' && method === 'POST') { await s.set(`seen/${me.id}`, String(now())); return J({ ok: true }); }

    // v1.34 Google review requests: log who was asked (any signed-in user), list recent
    if (path === 'review/log' && method === 'POST') {
      const t = (v: any, n = 60) => String(v ?? '').trim().slice(0, n); const at = now(); const ph = t(body.phone, 20).replace(/[^0-9]/g, '');
      const rec = { id: `${at}-${rid().slice(0, 6)}`, at, date: today, by: me.id, byName: me.name, name: t(body.name), phone: ph, shop: t(body.shop, 80), via: t(body.via, 20), lang: t(body.lang, 10) };
      await s.setJSON(`rv/${today.slice(0, 7)}/${rec.id}`, rec); return J({ ok: true, rec });
    }
    if (path === 'review/log' && method === 'GET') {
      const m = today.slice(0, 7); const d = new Date(today + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); const pm = d.toISOString().slice(0, 7);
      const all = [...await listJSON(s, `rv/${pm}/`), ...await listJSON(s, `rv/${m}/`)].sort((a: any, b: any) => b.at - a.at);
      return J({ list: all.slice(0, 200), month: all.filter((x: any) => x.date.startsWith(m)).length, today: all.filter((x: any) => x.date === today).length });
    }
    // ================= v1.36 separate group (not part of stock): bullion boxes (999 / 995) + Grand-Yamie label stock =================
    if (path.startsWith('sx')) {
      const full = can('special'), gOnly = !full && can('grandBul');   // v1.37 Grand staff see only the Grand bullion box
      if (!full && !gOnly) need('special');
      const sideOk = (b: any, side: string) => side === 'grand' ? (me.role === 'admin' || can('grandBul')) : full;
      const T = (v: any, n = 80) => String(v ?? '').trim().slice(0, n);
      const W = (v: any) => { const n = Math.round(+v * 1000) / 1000; return Number.isFinite(n) ? n : NaN; };
      const D = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : today;
      const SX_DEFAULT = [
        { id: 'gbul', kind: 'bullion', name: 'Grand Bullion', purities: ['999', '995'], sides: ['yamie', 'grand'], boxWt: 0, opening: {}, openingG: {} },
        { id: 'ybul', kind: 'bullion', name: 'Yamie Bullion Box', purities: ['999', '995'], boxWt: 0, opening: {} },
        { id: 'gys', kind: 'labels', name: 'Grand-Yamie Stock', note: 'Grand stock held at Yamie', boxWt: 0, opening: {} },
      ];
      const boxes: any[] = (await s.get('sx/boxes', { type: 'json' })) || SX_DEFAULT;
      { const g = boxes.find((b) => b.id === 'gbul'); if (g && !g.sides) { g.sides = ['yamie', 'grand']; g.openingG ||= {}; if (g.name === 'Grand Bullion Box') g.name = 'Grand Bullion'; } }   // v1.37 split: at Yamie + at Grand
      const box = (id: any) => boxes.find((b) => b.id === id);
      if (path === 'sx' && method === 'GET') {
        const [entries, labels, issues, dayEnd] = await Promise.all([listJSON(s, 'sxe/'), gOnly ? [] : listJSON(s, 'sxl/'), gOnly ? [] : listJSON(s, 'sxi/'), listJSON(s, 'sxd/')]);
        if (gOnly) return J({ boxes: boxes.filter((b) => b.id === 'gbul'), gOnly: true, dayEnd: dayEnd.sort((a: any, b: any) => b.date.localeCompare(a.date)).slice(0, 60), entries: entries.filter((e: any) => e.boxId === 'gbul').sort((a: any, b: any) => a.date.localeCompare(b.date) || a.at - b.at), labels: [], issues: [], userNames: Object.fromEntries((await getUsers(s)).map((x: any) => [x.id, x.name])) });
        return J({ boxes, dayEnd: dayEnd.sort((a: any, b: any) => b.date.localeCompare(a.date)).slice(0, 60), entries: entries.sort((a: any, b: any) => a.date.localeCompare(b.date) || a.at - b.at), labels, issues: issues.sort((a: any, b: any) => b.at - a.at), userNames: Object.fromEntries((await getUsers(s)).map((x: any) => [x.id, x.name])) });
      }
      if (path === 'sx/box' && method === 'POST') {   // name, box weight, opening (admin / setup)
        const b = box(body.id); if (!b) return err('Box not found');
        if (body.name !== undefined) b.name = T(body.name, 50) || b.name;
        if (body.boxWt !== undefined && !full) return err('No permission', 403);
        if (body.boxWt !== undefined) { const w = W(body.boxWt); if (!(w >= 0)) return err('Enter the box weight'); b.boxWt = w; b.boxWtAt = now(); b.boxWtBy = me.id; }
        if (body.opening && typeof body.opening === 'object') { need('setup'); const key = body.side === 'grand' && b.sides ? 'openingG' : 'opening'; b[key] ||= {};
          for (const [k, v] of Object.entries(body.opening as any)) { if (!b.purities?.includes(k)) continue; const w = W((v as any).wt); if (!(w >= 0)) return err(`Opening ${k}: enter the weight`); b[key][k] = { wt: w, date: D((v as any).date), by: me.id, at: now() }; } }
        await s.setJSON('sx/boxes', boxes); return J({ ok: true, box: b });
      }
      if (path === 'sx/entry' && method === 'POST') {   // bullion receipt / issue
        const b = box(body.boxId); if (!b || b.kind !== 'bullion') return err('Box not found');
        const dir = body.dir === 'out' ? 'out' : 'in'; const pur = T(body.purity, 10); if (!b.purities.includes(pur)) return err('Pick 999 or 995');
        const side = b.sides && body.side === 'grand' ? 'grand' : 'yamie'; if (!sideOk(b, side)) return err(side === 'grand' ? 'Bullion at Grand is entered by Grand staff' : 'Bullion at Yamie is entered by Yamie', 403);
        const wt = W(body.wt); if (!(wt > 0)) return err('Enter the weight');
        // v2.58 edit an entry: admin any time; the person who entered it, on the same day
        const old: any = body.id ? await s.get(`sxe/${b.id}/${T(body.id, 40)}`, { type: 'json' }) : null;
        if (body.id && (!old || old.void)) return err('Entry not found');
        if (old && me.role !== 'admin' && !(old.by === me.id && istDay(old.at) === istDay(now()))) return err('Only admin can change this entry (staff can fix their own entry the same day)', 403);
        if (old && (old.side || 'yamie') !== side) return err('Entry is on the other side');
        if (dir === 'out') { const ents = (await listJSON(s, `sxe/${b.id}/`)).filter((e: any) => (e.side || 'yamie') === side && e.id !== old?.id); const bal = ((side === 'grand' ? b.openingG : b.opening)?.[pur]?.wt || 0) + ents.filter((e: any) => !e.void && e.purity === pur).reduce((a: number, e: any) => a + (e.dir === 'in' ? e.wt : -e.wt), 0);
          if (wt > Math.round(bal * 1000) / 1000 + 1e-9) return err(`Only ${bal.toFixed(3)} g of ${pur} in the box`); }
        const at = now(); const flds = { dir, purity: pur, wt, date: D(body.date), party: T(body.party), smith: T(body.smith), ref: T(body.ref, 60), mode: T(body.mode, 20), note: T(body.note, 200) };
        if (old) { const before: any = {}; for (const k of Object.keys(flds)) if ((old as any)[k] !== (flds as any)[k]) before[k] = (old as any)[k];
          if (!Object.keys(before).length) return J({ ok: true, entry: old, nochange: true });
          const e = { ...old, ...flds, edits: [...(old.edits || []), { at, by: me.id, byName: me.name, before }] }; await s.setJSON(`sxe/${b.id}/${e.id}`, e);
          await audit(s, me, 'bullion-edited', { box: b.id, id: e.id, before }); return J({ ok: true, entry: e }); }
        const e = { id: `${at}-${rid().slice(0, 6)}`, boxId: b.id, ...(b.sides ? { side } : {}), ...flds, by: me.id, at };
        await s.setJSON(`sxe/${b.id}/${e.id}`, e); return J({ ok: true, entry: e });
      }
      if (path === 'sx/dayend' && method === 'POST') {   // v1.37 Grand staff report the Grand-side bullion balance at day end
        const b = box('gbul'); if (!b) return err('Box not found'); if (!sideOk(b, 'grand')) return err('Only Grand staff can send the Grand balance', 403);
        const bal: any = {}; for (const p of b.purities) { const w = W(body.bal?.[p]); if (!(w >= 0)) return err(`Enter the ${p} balance`); bal[p] = w; }
        const ents = (await listJSON(s, 'sxe/gbul/')).filter((e: any) => e.side === 'grand' && !e.void); const date = D(body.date);
        const book: any = {}; for (const p of b.purities) book[p] = Math.round((((b.openingG || {})[p]?.wt || 0) + ents.filter((e: any) => e.purity === p && e.date <= date).reduce((a: number, e: any) => a + (e.dir === 'in' ? e.wt : -e.wt), 0)) * 1000) / 1000;
        const rec = { date, bal, book, note: T(body.note, 200), by: me.id, byName: me.name, at: now() };
        await s.setJSON(`sxd/gbul/${date}`, rec); return J({ ok: true, rec });
      }
      if (path === 'sx/void' && method === 'POST') {   // cancel a wrong entry (admin), kept for audit
        const k = `sxe/${T(body.boxId, 20)}/${T(body.id, 40)}`; const e: any = await s.get(k, { type: 'json' }); if (!e) return err('Entry not found');
        if (me.role !== 'admin' && !(e.by === me.id && istDay(e.at) === istDay(now()))) return err('Only admin can delete this entry (staff can delete their own entry the same day)', 403);   // v2.58
        if (!T(body.reason, 120)) return err('Give a reason');
        e.void = { by: me.id, at: now(), reason: T(body.reason, 120) }; await s.setJSON(k, e); await audit(s, me, 'bullion-deleted', { box: e.boxId, id: e.id, reason: e.void.reason }); return J({ ok: true });
      }
      if (gOnly && /^sx\/(receive|label|issue)$/.test(path)) return err('No permission', 403);
      if (path === 'sx/receive' && method === 'POST') {   // Grand-Yamie: receipt of labelled pieces
        const b = box(body.boxId); if (!b || b.kind !== 'labels') return err('Box not found');
        const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 500); if (!rows.length) return err('Nothing to receive');
        const date = D(body.date); const at = now(); const out: any[] = []; const seen = new Set();
        for (const r of rows) { const label = T(r.label, 30).toUpperCase(); if (!label) return err('Every row needs a label number'); if (seen.has(label)) return err(`${label} is listed twice`); seen.add(label);
          const wt = W(r.wt); if (!(wt > 0)) return err(`${label}: enter the weight`); if (!T(r.item)) return err(`${label}: pick the item`);
          const old = await s.get(`sxl/${b.id}/${label}`, { type: 'json' }); if (old && old.status === 'in') return err(`${label} is already in the box`);
          const net = r.net === '' || r.net == null ? null : W(r.net);
          out.push({ boxId: b.id, label, code: T(r.code, 6), item: T(r.item, 40), purity: T(r.purity, 12), wt, net: Number.isFinite(net) ? net : null, docNo: T(r.docNo || body.docNo, 40), docDate: T(r.docDate || body.docDate, 12), src: T(body.src, 20), party: T(r.party || body.party), rdate: date, rby: me.id, rat: at, rref: T(body.ref, 60), status: 'in', history: old ? [...(old.history || []), { rdate: old.rdate, idate: old.idate, to: old.to }].slice(-10) : [] }); }
        await Promise.all(out.map((x) => s.setJSON(`sxl/${b.id}/${x.label}`, x))); return J({ ok: true, count: out.length, wt: out.reduce((a, x) => a + x.wt, 0) });
      }
      if (path === 'sx/label' && method === 'POST') {   // fix item / purity / weight / party of a piece in the box
        const k = `sxl/${T(body.boxId, 20)}/${T(body.label, 30).toUpperCase()}`; const x = await s.get(k, { type: 'json' }); if (!x) return err('Label not found');
        if (body.delete) { if (me.role !== 'admin') return err('Only admin can delete', 403); if (x.status !== 'in') return err('Issued pieces cannot be deleted'); await s.delete(k); return J({ ok: true }); }
        if (x.status !== 'in') return err('Already issued — cannot edit');
        if (body.item !== undefined) x.item = T(body.item, 40) || x.item; if (body.purity !== undefined) x.purity = T(body.purity, 12); if (body.party !== undefined) x.party = T(body.party);
        if (body.wt !== undefined) { const w = W(body.wt); if (!(w > 0)) return err('Enter the weight'); x.wt = w; }
        if (body.net !== undefined) { const w = body.net === '' ? null : W(body.net); x.net = Number.isFinite(w as any) ? w : null; } if (body.docNo !== undefined) x.docNo = T(body.docNo, 40); if (body.docDate !== undefined) x.docDate = T(body.docDate, 12);
        x.eby = me.id; x.eat = now(); await s.setJSON(k, x); return J({ ok: true, label: x });
      }
      if (path === 'sx/issue' && method === 'POST') {   // Grand-Yamie: issue labels back to Grand (by hand / courier)
        const b = box(body.boxId); if (!b || b.kind !== 'labels') return err('Box not found');
        const list = [...new Set((Array.isArray(body.labels) ? body.labels : []).map((x: any) => T(x, 30).toUpperCase()).filter(Boolean))].slice(0, 500);
        if (!list.length) return err('Pick the labels to issue'); const mode = body.mode === 'courier' ? 'courier' : 'hand'; const to = T(body.to); if (!to) return err(mode === 'courier' ? 'Enter the courier name' : 'Enter who took it');
        const xs = await Promise.all(list.map((l) => s.get(`sxl/${b.id}/${l}`, { type: 'json' })));
        const bad = list.filter((l, i) => !xs[i] || xs[i].status !== 'in'); if (bad.length) return err(`Not in the box: ${bad.slice(0, 8).join(', ')}${bad.length > 8 ? '…' : ''}`);
        const at = now(); const id = `${at}-${rid().slice(0, 6)}`; const date = D(body.date);
        const r3 = (v: number) => Math.round(v * 1000) / 1000;
        const iss = { id, boxId: b.id, date, mode, to, ref: T(body.ref, 60), note: T(body.note, 200), labels: list, qty: list.length, wt: r3(xs.reduce((a: number, x: any) => a + x.wt, 0)), net: r3(xs.reduce((a: number, x: any) => a + (x.net || 0), 0)), by: me.id, at,
          items: Object.values(xs.reduce((m: any, x: any) => { const k = `${x.item}|${x.purity}`; (m[k] ||= { item: x.item, purity: x.purity, qty: 0, wt: 0, net: 0 }); m[k].qty++; m[k].wt = r3(m[k].wt + x.wt); m[k].net = r3(m[k].net + (x.net || 0)); return m; }, {})) };
        await Promise.all(xs.map((x: any) => s.setJSON(`sxl/${b.id}/${x.label}`, { ...x, status: 'out', idate: date, iby: me.id, iat: at, issueId: id, mode, to, iref: iss.ref })));
        await s.setJSON(`sxi/${b.id}/${id}`, iss); return J({ ok: true, issue: iss });
      }
      return err('Not found', 404);
    }
    if (path === 'rpsent' && method === 'POST') {   // v1.32: a report was shared (WhatsApp / email / file) — log it; clears the daily report reminder
      need('share'); const t = (v: any, n = 80) => String(v ?? '').slice(0, n); const at = now();
      const rec = { id: `${at}-${rid().slice(0, 6)}`, date: today, at, by: me.id, title: t(body.title, 120), via: t(body.via, 20), to: t(body.to), daily: !!body.daily };
      await s.setJSON(`rps/${today}/${rec.id}`, rec); return J({ ok: true, rec });
    }
    if (path === 'master/rename' && method === 'POST') {   // v1.28: rename a main location / sub display / item type and move locations that use it
      need('setup'); const kind = body.kind; const from = String(body.from || '').trim(), to = String(body.to || '').trim().slice(0, 40);
      if (!from || !to || from === to) return err('Enter the new name');
      const cur = await getSettings(s); const main = String(body.main || '');
      if (kind === 'area') { if (cur.mainLocs.some((m: any) => m.name === to)) return err(`“${to}” already exists`); const m = cur.mainLocs.find((m: any) => m.name === from); if (!m) return err('Not found'); m.name = to; }
      else if (kind === 'sub') { const m = cur.mainLocs.find((m: any) => m.name === main); const x = m?.subs?.find((x: any) => x.name === from); if (!x) return err('Not found'); if (m.subs.some((y: any) => y.name === to)) return err(`“${to}” already exists`); x.name = to; }
      else if (kind === 'item') { if (cur.itemTypes.includes(to)) return err(`“${to}” already exists`); cur.itemTypes = cur.itemTypes.map((x: string) => x === from ? to : x); }
      else return err('Unknown list');
      const data = await s.get('cfg/locs', { type: 'json' }); let n = 0;
      for (const l of data.locs) { if (kind === 'area' && l.area === from) { l.area = to; n++; } if (kind === 'sub' && l.area === main && l.sub === from) { l.sub = to; n++; } if (kind === 'item' && l.itemType === from) { l.itemType = to; n++; } }
      if (kind === 'item' && cur.erpItemMap?.[from]) { cur.erpItemMap[to] = cur.erpItemMap[from]; delete cur.erpItemMap[from]; }
      await s.setJSON('cfg/locs', data); await s.setJSON('cfg/settings', cur);
      return J({ ok: true, moved: n });
    }
    if (path === 'settings' && method === 'POST') {
      need('setup');
      const cur = await getSettings(s); const b = body.settings || {};
      await audit(s, me, 'settings-changed', { keys: Object.keys(b).slice(0, 30) });
      const next: any = { ...cur };
      if (typeof b.shopName === 'string') next.shopName = b.shopName.slice(0, 60);
      if (b.erpBasis === 'lbl' || b.erpBasis === 'pcs') next.erpBasis = b.erpBasis;
      for (const k of ['erpItemMap', 'erpCatMap']) if (b[k] && typeof b[k] === 'object') next[k] = Object.fromEntries(Object.entries(b[k]).slice(0, 60).map(([a, v]: any) => [String(a).trim().slice(0, 30), String(v).trim().slice(0, 60)]).filter(([a]) => a));
      if (Array.isArray(b.erpIgnore)) next.erpIgnore = b.erpIgnore.map((x: any) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 40);
      if (Array.isArray(b.erpOrder)) next.erpOrder = b.erpOrder.map((x: any) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 80);
      for (const k of ['itemTypes', 'purities', 'categories', 'reasons']) if (Array.isArray(b[k])) next[k] = b[k].map((x: any) => String(x).trim().slice(0, 30)).filter(Boolean);
      if (b.cashBundle && typeof b.cashBundle === 'object') { const per: any = {}; for (const d of CASH_DENOMS) { const v = Math.floor(+b.cashBundle.per?.[d] || 0); if (v >= 1 && v <= 1000) per[d] = v; } next.cashBundle = { def: Math.max(1, Math.min(1000, Math.floor(+b.cashBundle.def) || 100)), per }; }
      if (b.cashPhotoReq != null) next.cashPhotoReq = !!b.cashPhotoReq;
      if (b.cashVerifyPin != null) next.cashVerifyPin = !!b.cashVerifyPin;
      if (typeof b.locPhoto === 'boolean') next.locPhoto = b.locPhoto;
      if (b.floor && typeof b.floor === 'object') {   // v2.15 showroom floor map
        const n = (v: any, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
        const zones = (Array.isArray(b.floor.zones) ? b.floor.zones : []).slice(0, 80).map((z: any) => ({ t: String(z.t || '').slice(0, 40), x: n(z.x, 0, 47), y: n(z.y, 0, 89), w: n(z.w, 1, 48), h: n(z.h, 1, 90) })).filter((z: any) => z.t);
        const pos: any = {}; for (const [id, p] of Object.entries(b.floor.pos || {}).slice(0, 600)) { const q: any = p; pos[String(id).slice(0, 40)] = { x: n(q.x, 0, 47), y: n(q.y, 0, 89), w: n(q.w, 1, 48), h: n(q.h, 1, 90), ...(typeof q.v === 'boolean' ? { v: q.v } : {}) }; }
        const rows = Math.max(30, Math.min(90, Math.round(+b.floor.rows || 30)));
        next.floor = { rows, zones, pos };
      }
      if (Array.isArray(b.locPhotoAreas)) next.locPhotoAreas = b.locPhotoAreas.map((x: any) => String(x).slice(0, 60)).slice(0, 20);
      if (['auto', 'both', 'weight', 'count'].includes(b.boxCheck)) next.boxCheck = b.boxCheck;   // v1.96
      if (Array.isArray(b.boxFullDays)) next.boxFullDays = [...new Set(b.boxFullDays.map((x: any) => Math.round(+x)).filter((x: number) => x >= 0 && x <= 6))];
      if (typeof b.eveOpen === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.eveOpen)) next.eveOpen = b.eveOpen;   // v2.48
      if (b.boxFullEvery != null) next.boxFullEvery = Math.max(0, Math.min(60, Math.round(+b.boxFullEvery || 0)));
      if (typeof b.boxFullAnchor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.boxFullAnchor)) next.boxFullAnchor = b.boxFullAnchor;
      if (typeof b.boxFullForce === 'string' && (b.boxFullForce === '' || /^\d{4}-\d{2}-\d{2}$/.test(b.boxFullForce))) next.boxFullForce = b.boxFullForce;
      if (b.wtTol != null) next.wtTol = Math.max(0, r3(b.wtTol));
      if (b.blind != null) next.blind = !!b.blind;
      if (b.spotPct != null) next.spotPct = Math.max(0, Math.min(100, Math.round(+b.spotPct || 0)));   // v1.74 random recount checks (% of verified counts)
      if (b.reqPhotos != null) next.reqPhotos = !!b.reqPhotos;
      if (Array.isArray(b.labelCodes)) next.labelCodes = b.labelCodes.slice(0, 60).map((x: any) => ({ item: String(x.item || '').trim().slice(0, 40), code: String(x.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) })).filter((x: any) => x.item && x.code);
      // v1.32 holidays, report recipients, daily report
      if (b.holidays && typeof b.holidays === 'object') next.holidays = { sunday: b.holidays.sunday !== false,
        dates: (Array.isArray(b.holidays.dates) ? b.holidays.dates : []).filter((x: any) => /^\d{4}-\d{2}-\d{2}$/.test(x?.date)).map((x: any) => ({ date: x.date, name: String(x.name || 'Holiday').trim().slice(0, 40) })).sort((a: any, c: any) => a.date.localeCompare(c.date)).slice(-200) };
      if (Array.isArray(b.rpRecipients)) next.rpRecipients = b.rpRecipients.slice(0, 20).map((x: any) => ({ name: String(x.name || '').trim().slice(0, 40), wa: String(x.wa || '').replace(/[^0-9]/g, '').slice(0, 15), email: String(x.email || '').trim().slice(0, 80) })).filter((x: any) => x.name && (x.wa || x.email));
      if (b.rpDaily && typeof b.rpDaily === 'object') next.rpDaily = { on: !!b.rpDaily.on, time: /^\d{2}:\d{2}$/.test(b.rpDaily.time) ? b.rpDaily.time : '20:00', type: String(b.rpDaily.type || 'place').slice(0, 20) };
      if (Array.isArray(b.mainLocs)) { const K = ['counter', 'tray', 'box']; const t = (v: any) => String(v ?? '').trim().slice(0, 40); const seen = new Set();
        const ml = b.mainLocs.map((m: any) => ({ name: t(m.name), kind: K.includes(m.kind) ? m.kind : 'box', subs: (Array.isArray(m.subs) ? m.subs : []).map((x: any) => ({ name: t(x.name), ...(K.includes(x.kind) && x.kind !== m.kind ? { kind: x.kind } : {}) })).filter((x: any, i: number, a: any[]) => x.name && a.findIndex((y: any) => y.name === x.name) === i) }))
          .filter((m: any) => m.name && !seen.has(m.name) && (seen.add(m.name), true));
        if (ml.length) next.mainLocs = ml; }
      for (const k of ['areas', 'subDisplays']) if (Array.isArray(b[k]) && !Array.isArray(b.mainLocs)) next[k] = b[k].map((x: any) => String(x).trim().slice(0, 40)).filter(Boolean);
      if (typeof b.erpPlatinum === 'string' && b.erpPlatinum.trim()) next.erpPlatinum = b.erpPlatinum.trim().slice(0, 60);
      if (typeof b.erpTanih === 'string' && b.erpTanih.trim()) next.erpTanih = b.erpTanih.trim().slice(0, 60);
      if (typeof b.erpSilver === 'string' && b.erpSilver.trim()) next.erpSilver = b.erpSilver.trim().slice(0, 60);
      if (typeof b.waNumber === 'string') next.waNumber = b.waNumber.replace(/[^0-9]/g, '').slice(0, 15);
      // v1.28 jewellery types managed by admin
      const str = (v: any, n = 40) => String(v ?? '').trim().slice(0, n);
      if (b.jtLabels && typeof b.jtLabels === 'object') next.jtLabels = Object.fromEntries(Object.entries(b.jtLabels).map(([k, v]: any) => [str(k, 60), str(v)]).filter(([, v]) => v));
      if (b.jtShort && typeof b.jtShort === 'object') next.jtShort = Object.fromEntries(Object.entries(b.jtShort).map(([k, v]: any) => [str(k, 60), str(v, 20)]).filter(([, v]) => v));
      if (b.itemLabels && typeof b.itemLabels === 'object') next.itemLabels = Object.fromEntries(Object.entries(b.itemLabels).map(([k, v]: any) => [str(k, 30), str(v)]).filter(([k, v]) => k && v));   // v1.54 product display names
      if (Array.isArray(b.jtHidden)) next.jtHidden = b.jtHidden.map((x: any) => str(x, 60)).filter((x: string) => x && x !== 'Plain Gold Jewellery');
      if (b.cc && typeof b.cc === 'object') {   // v1.60 counting configuration (admin) — validated, change history kept
        if (me.role !== 'admin') return err('Only admin can change the counting configuration', 403);
        const nc = ccOf({ cc: b.cc }); const errs = ccValidate(nc); if (errs.length) return err(errs.join('. '));
        const before = ccOf(cur); next.cc = nc;
        if (JSON.stringify(before) !== JSON.stringify(nc)) await s.setJSON(`cch/${now()}-${rid().slice(0, 4)}`, { at: now(), by: me.id, byName: me.name, before, after: nc, note: String(b.ccNote || '').slice(0, 200) });
      }
      if (b.sa && typeof b.sa === 'object') {   // v1.64 sound alerts (admin)
        if (me.role !== 'admin') return err('Only admin can change sound alerts', 403);
        next.sa = saOf({ sa: b.sa });
      }
      if (Array.isArray(b.teams)) next.teams = b.teams.slice(0, 30).map((t: any, i: number) => ({ id: str(t.id, 20).replace(/[^a-z0-9-]/gi, '') || `t${now()}${i}`, name: str(t.name) || `Team ${i + 1}`,
        members: (Array.isArray(t.members) ? t.members : []).map((x: any) => str(x, 40)).filter((x: string) => users.some((u: any) => u.id === x)),
        scope: (Array.isArray(t.scope) ? t.scope : []).slice(0, 400).map((x: any) => str(x, 140)).filter((x: string) => /^[asgl]\|/.test(x)) }));   // v1.56 counting teams
      if (b.teamStrict != null) next.teamStrict = !!b.teamStrict;
      if (Array.isArray(b.jtOrder)) next.jtOrder = b.jtOrder.map((x: any) => str(x, 60)).filter(Boolean);
      if (Array.isArray(b.jtCustom)) { const used = new Set(['G', 'D', 'P', 'T', 'S']);
        next.jtCustom = b.jtCustom.slice(0, 15).map((c: any) => ({ name: str(c.name, 60), code: str(c.code, 1).toUpperCase(), label: str(c.label || c.name), short: str(c.short || c.label || c.name, 20), metal: ['Gold', 'Platinum', 'Silver'].includes(c.metal) ? c.metal : 'Gold' }))
          .filter((c: any) => c.name && /^[A-Z]$/.test(c.code) && !used.has(c.code) && (used.add(c.code), true) && !['Plain Gold Jewellery', 'Diamond Jewellery', 'Platinum', 'Tanih - CVD Jewellery', 'Silver', 'Mixed'].includes(c.name)); }
      await s.setJSON('cfg/settings', next);
      return J({ ok: true, settings: next });
    }

    // ----- database backup (admin only): list keys, then fetch values in batches -----
    if (path === 'backup/keys') {
      if (me.role !== 'admin') return err('Only admin can back up the database', 403);
      const { blobs } = await s.list();
      const keys = blobs.map((b: any) => b.key).filter((k: string) => k !== 'meta/secret').sort();
      const last = await s.get('meta/lastBackup', { type: 'json' }); const lastRestore = await s.get('meta/lastRestore', { type: 'json' });
      return J({ lastRestore, data: keys.filter((k: string) => !k.startsWith('img/')), images: keys.filter((k: string) => k.startsWith('img/')).map((k: string) => k.slice(4)), last });
    }
    if (path === 'backup/get' && method === 'POST') {
      if (me.role !== 'admin') return err('Only admin can back up the database', 403);
      const keys: string[] = (body.keys || []).filter((k: any) => typeof k === 'string' && k !== 'meta/secret' && !k.startsWith('img/')).slice(0, 400);
      const vals = await Promise.all(keys.map((k) => s.get(k)));
      const out: any = {};
      keys.forEach((k, i) => { const v = vals[i]; if (v == null) return; try { out[k] = { j: JSON.parse(v) }; } catch { out[k] = { t: v }; } });
      return J({ items: out });
    }
    // v2.30 automatic backups: list, open one, make one now, put missing photos back
    if (path.startsWith('backup/auto')) {
      if (me.role !== 'admin') return err('Only admin can use backups', 403);
      if (path === 'backup/auto' && method === 'GET') return J(await listSnaps(bstore()));
      if (path === 'backup/auto/file' && method === 'GET') {
        const n = url.searchParams.get('name') || ''; if (!validSnap(n)) return err('Unknown backup');
        const f: any = await bstore().get(`snap/${n}`, { type: 'arrayBuffer' }); if (!f) return err('This backup is no longer kept', 404);
        await audit(s, me, 'backup-opened', { name: n });
        return new Response(f, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });
      }
      if (path === 'backup/auto/run' && method === 'POST') { const i = await runAutoBackup(s, bstore(), { tag: body.before ? 'before-restore' : 'manual', by: me.name }); await audit(s, me, 'backup-made', { name: i.name }); return J({ ok: true, info: i }); }
      if (path === 'backup/auto/photos' && method === 'POST') return J({ ok: true, ...(await restoreMissingPhotos(s, bstore())) });
      return err('Not found', 404);
    }
    if (path === 'backup/done' && method === 'POST') {
      if (me.role !== 'admin') return err('Only admin can back up the database', 403);
      const rec = { at: now(), by: me.id, byName: me.name, keys: +body.keys || 0, images: +body.images || 0, bytes: +body.bytes || 0, photos: !!body.photos };
      await s.setJSON('meta/lastBackup', rec);
      return J({ ok: true, last: rec });
    }
    // ----- restore from backup (admin only) -----
    // Only these record types can be written by a restore; meta/secret and meta/* are never touched.
    if (path.startsWith('restore/') && me.role !== 'admin') return err('Only admin can restore the database', 403);
    if (path === 'restore/put' && method === 'POST') {
      const items = body.items || {}; let n = 0; const skipped: string[] = [];
      for (const [k, v] of Object.entries(items) as any) {
        if (!RESTORABLE.test(k) || !v || (v.j === undefined && typeof v.t !== 'string')) { skipped.push(k); continue; }
        if (v.j !== undefined) await s.setJSON(k, v.j); else await s.set(k, v.t);
        n++;
      }
      return J({ ok: true, written: n, skipped });
    }
    if (path === 'restore/img' && method === 'POST') {
      const key = String(body.key || '').replace(/[^a-z0-9-]/gi, '');
      const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,(.+)$/.exec(body.dataUrl || '');
      if (!key || !m) return err('Bad photo');
      if (body.onlyIfNew && (await s.getWithMetadata(`img/${key}`, { type: 'arrayBuffer' }))) return J({ ok: true, kept: true });
      await s.set(`img/${key}`, Buffer.from(m[2], 'base64'), { metadata: { type: m[1], by: me.id, at: now(), restored: true, ...(body.doc ? { doc: true } : {}) } });
      return J({ ok: true });
    }
    if (path === 'restore/delete' && method === 'POST') {
      // Replace mode: remove data records that are not in the backup (photos are kept).
      const keys: string[] = (body.keys || []).filter((k: any) => typeof k === 'string' && RESTORABLE.test(k)).slice(0, 400);
      await Promise.all(keys.map((k) => s.delete(k)));
      return J({ ok: true, deleted: keys.length });
    }
    if (path === 'restore/done' && method === 'POST') {
      const rec = { at: now(), by: me.id, byName: me.name, mode: body.mode === 'merge' ? 'merge' : 'replace', file: String(body.file || '').slice(0, 120), exportedAt: String(body.exportedAt || '').slice(0, 40), written: +body.written || 0, deleted: +body.deleted || 0, photos: +body.photos || 0 };
      await s.setJSON('meta/lastRestore', rec);
      await addAlert(s, { type: 'restore', title: `Database restored from backup (${rec.mode})`, body: `${me.name} restored ${rec.written} records${rec.deleted ? `, removed ${rec.deleted}` : ''}${rec.photos ? `, ${rec.photos} photos` : ''} from ${rec.file || 'a backup file'}${rec.exportedAt ? ` taken ${rec.exportedAt.slice(0, 16).replace('T', ' ')}` : ''}.`, by: me.id });
      return J({ ok: true, last: rec });
    }
    // ----- v1.17 cash closing (shared register) -----
    if (path === 'cash' && method === 'GET') {
      if (!can('cash') && !can('cashVerify') && !can('reports')) need('cash');
      const to = url.searchParams.get('to') || today; const from = url.searchParams.get('from') || istDate(new Date(Date.now() - 62 * 864e5));
      const { blobs } = await s.list({ prefix: 'cash/' });
      const keys = blobs.map((b: any) => b.key).filter((k: string) => { const d = k.split('/')[1]; return d >= from && d <= to; });
      const recs = (await Promise.all(keys.map((k: string) => s.get(k, { type: 'json' })))).filter(Boolean).sort((a: any, b: any) => (b.date + b.updatedAt).localeCompare(a.date + a.updatedAt));
      const oc = url.searchParams.get('openFor'); const od = url.searchParams.get('openDate') || today;
      const opening = oc ? await cashOpening(s, od, oc) : undefined;
      return J({ opening, records: recs, from, to, today, users: users.filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, role: u.role, verify: u.role === 'admin' || (u.perms || []).includes('cashVerify') })) });
    }
    if (path === 'cash/save' && method === 'POST') {
      if (!can('cash') && !can('cashVerify')) need('cash');
      const R = body.rec || {}; const final = !!body.final;
      const date = String(R.date || today).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return err('Choose a valid date (not in the future)');
      if (date < today && !isMgr()) await lateDay(date, 'cash');   // v1.94 past-day chits: admin / manager, or a day reopened for late evening cash
      const counter = String(R.counter || '').trim().slice(0, 40); const shift = R.shift === 'Morning' ? 'Morning' : 'Evening';
      if (!counter) return err('Select the counter');
      { const eo = (await getSettings(s)).eveOpen || '17:00'; if (shift === 'Evening' && date === today && me.role !== 'admin' && /^\d\d:\d\d$/.test(eo) && hmOf() < eo) return err(`The closing cash count opens at ${hm12(eo)}. Use the opening (morning) count before that.`, 409); }   // v2.48
      const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const id = `${date}_${slug(counter)}_${slug(shift)}`; const key = `cash/${date}/${slug(counter)}_${slug(shift)}`;
      const old = await s.get(key, { type: 'json' });
      if (old && R.updatedAt && old.updatedAt && R.updatedAt !== old.updatedAt) return err('This chit was changed on another device — reload the page, then save again.', 409);   // v1.74 no silent overwrite between devices
      if (old?.state === 'closed') return err(`This chit was already closed by ${old.verifiedByName}. Ask admin to reopen it.`, 409);
      const denoms = CASH_DENOMS.map((d) => { const x = (R.denoms || []).find((y: any) => +y.note === d) || {}; return { note: d, bundles: Math.max(0, Math.floor(+x.bundles || 0)), loose: Math.max(0, Math.floor(+x.loose || 0)) }; });
      const rec: any = { id, date, counter, shift, chit: String(R.chit || '').trim().slice(0, 30), denoms, coins: Math.max(0, +R.coins || 0), acme: R.acme === '' || R.acme == null ? '' : +R.acme, remarks: String(R.remarks || '').trim().slice(0, 600),
        countedBy: old?.countedBy || me.id, countedByName: old?.countedByName || me.name, createdAt: old?.createdAt || now(), updatedAt: now(), updatedBy: me.id, state: 'draft', log: [...(old?.log || []), { at: now(), by: me.id, name: me.name, act: final ? 'close' : 'save' }].slice(-30) };
      // the counter is whoever entered it first; a different staff member can be named as counter
      if (R.countedBy && users.find((u) => u.id === R.countedBy)) { rec.countedBy = R.countedBy; rec.countedByName = users.find((u) => u.id === R.countedBy).name; }
      if (shift === 'Morning') { rec.acme = ''; rec.opening = await cashOpening(s, date, counter); }   // carried forward from the previous evening closing
      // v1.74 locked physical count + ERP evidence cannot be silently changed; a recount keeps the earlier count in history
      const stg = await getSettings(s); const photoReq = stg.cashPhotoReq !== false; const reopenRc = !!old?.recount?.open;
      rec.bs = old?.bs || cashBS(stg); rec.history = old?.history || []; if (old?.recount) rec.recount = old.recount;
      if (old?.physLocked && !reopenRc) { rec.denoms = old.denoms; rec.coins = old.coins; Object.assign(rec, { physLocked: true, physLockedAt: old.physLockedAt, physLockedBy: old.physLockedBy }); }
      else if (R.physLocked) { Object.assign(rec, { physLocked: true, physLockedAt: now(), physLockedBy: me.id }); if (reopenRc) rec.recount = { ...old.recount, open: false, doneAt: now() }; }
      if (old?.submitted && !reopenRc) { rec.acme = old.acme; rec.erpPhoto = old.erpPhoto; rec.submitted = true; rec.submittedAt = old.submittedAt; }
      else {
        if (shift === 'Evening' && rec.acme !== '' && !rec.physLocked) return err('Confirm the physical cash count before entering the ERP balance');
        if (/^[a-z0-9-]{8,60}$/i.test(String(R.erpPhoto?.key || R.erpPhoto || ''))) rec.erpPhoto = { key: String(R.erpPhoto?.key || R.erpPhoto), by: me.id, byName: me.name, at: now(), cash: id };
        else if (old?.erpPhoto) rec.erpPhoto = old.erpPhoto;
        if (R.submitted) {
          if (!rec.physLocked) return err('Confirm the physical cash count first');
          if (shift === 'Evening' && rec.acme === '') return err('Enter the ERP closing balance');
          if (shift === 'Evening' && photoReq && !rec.erpPhoto) return err('Take a photo of the ERP report showing the date, cash account and closing balance');
          rec.submitted = true; rec.submittedAt = now();
        }
      }
      Object.assign(rec, cashCalc(rec));
      if (rec.submitted && rec.variance && !rec.remarks) return err('Give a reason for the cash difference');
      // routine morning opening that matches the carried-forward cash completes without a verifier; differences wait for a manager
      if (!final && shift === 'Morning' && rec.submitted && rec.variance === 0 && !rec.opening?.disputed) Object.assign(rec, { state: 'closed', verifiedBy: me.id, verifiedByName: `${me.name} (matched opening)`, closedAt: now(), autoMatched: true });
      if (final) {
        if (stg.cashVerifyPin !== false && (!body.pin || hashPin(String(body.pin), me.salt) !== me.pinHash)) return err(body.pin ? 'Wrong PIN — not verified' : 'Enter your PIN to verify', 403);
        if (!rec.submitted && !(old?.state === 'closed')) return err('The counter has not submitted this count yet', 409);
        if (rec.variance && !can('accept')) return err('A manager must approve a cash difference', 403);
        if (!can('cashVerify')) return err('Only a manager or admin can verify and close cash', 403);
        if (shift === 'Evening' && rec.acme === '') return err('Enter the ACME closing balance');
        if (rec.countedBy === me.id) return err('The verifier must be a different person from the one who counted the cash', 409);
        if (rec.variance && !rec.remarks) return err('Explain the cash variance in remarks');
        Object.assign(rec, { state: 'closed', verifiedBy: me.id, verifiedByName: me.name, closedAt: now() });
        await audit(s, me, 'cash-verified', { chit: rec.id, variance: rec.variance || 0, counter: rec.counter, shift: rec.shift });
        if (rec.variance) await addAlert(s, { type: 'variance', title: `Cash ${rec.result} · ${counter} · ${shift}`, body: `${date} ${shift}: counted ₹${rec.gt.toLocaleString('en-IN')} vs ${shift === 'Morning' ? `carried-forward opening ₹${(+rec.expected).toLocaleString('en-IN')} (closing of ${rec.opening?.date})` : `ACME ₹${(+rec.acme).toLocaleString('en-IN')}`} → ${rec.variance > 0 ? '+' : ''}₹${rec.variance.toLocaleString('en-IN')}. ${rec.remarks}`, by: me.id });
        else await addAlert(s, { type: 'report', ok: true, title: `Cash ${rec.result === 'nobase' ? 'opening recorded' : 'tallied'} · ${counter} · ${shift}`, body: `${date} ${shift}: ₹${rec.gt.toLocaleString('en-IN')} counted by ${rec.countedByName}, verified by ${me.name}.`, by: me.id });
      }
      await s.setJSON(key, rec);
      // 9-Dec-2026: a completed count ticks the SOP step; Verify & close adds the verification to it.
      if (date === today && (final || rec.gt > 0)) await tellSop({ type: shift === 'Morning' ? 'cash-morning' : 'cash-evening', stage: final ? 'verified' : 'counted', date, by: final ? me.name : rec.countedByName, note: `${counter}: ₹${(rec.gt || 0).toLocaleString('en-IN')} counted by ${rec.countedByName}${final ? (rec.variance ? `, variance ₹${rec.variance}` : '') : ' (not verified yet)'}` });
      return J({ ok: true, rec });
    }
    // v1.74 verifier asks the counter to count again; the earlier count stays in the chit history
    if (path === 'cash/recount' && method === 'POST') {
      if (!can('cashVerify')) return err('Only a verifier can ask for a recount', 403);
      const date = String(body.date || ''); const id = String(body.id || ''); const key = `cash/${date}/${id.split('_').slice(1).join('_')}`; const rec: any = await s.get(key, { type: 'json' });
      if (!rec) return err('Not found', 404); if (rec.state === 'closed') return err('Already closed', 409);
      if (!String(body.reason || '').trim()) return err('Say what to recheck');
      rec.history = [...(rec.history || []), { at: now(), by: me.id, byName: me.name, reason: String(body.reason).slice(0, 200), denoms: rec.denoms, coins: rec.coins, acme: rec.acme, erpPhoto: rec.erpPhoto || null, gt: rec.gt }];
      await audit(s, me, 'cash-recount-requested', { chit: rec.id, reason: String(body.reason).slice(0, 120) });
      rec.recount = { open: true, by: me.id, byName: me.name, reason: String(body.reason).slice(0, 200), at: now() }; rec.physLocked = false; rec.submitted = false; rec.state = 'draft';
      rec.log = [...(rec.log || []), { at: now(), by: me.id, name: me.name, act: 'recount-request', reason: String(body.reason).slice(0, 200) }];
      await s.setJSON(key, rec); return J({ ok: true, rec });
    }
    if (path === 'cash/reopen' && method === 'POST') {
      if (me.role !== 'admin') return err('Only admin can reopen a closed cash chit', 403);
      const date = String(body.date || ''); const id = String(body.id || '');
      const key = `cash/${date}/${id.split('_').slice(1).join('_')}`; const rec = await s.get(key, { type: 'json' });
      if (!rec) return err('Not found', 404);
      if (!String(body.reason || '').trim()) return err('Give a reason to reopen');
      await audit(s, me, 'cash-reopened', { chit: rec.id, reason: String(body.reason).slice(0, 120) });
      rec.state = 'draft'; rec.log = [...(rec.log || []), { at: now(), by: me.id, name: me.name, act: 'reopen', reason: String(body.reason).slice(0, 200) }]; delete rec.verifiedBy; delete rec.verifiedByName; delete rec.closedAt;
      await s.setJSON(key, rec);
      await addAlert(s, { type: 'info', title: `Cash chit reopened · ${rec.counter}`, body: `${me.name} reopened ${rec.date} ${rec.shift}. Reason: ${body.reason}`, by: me.id });
      return J({ ok: true, rec });
    }
    // v2.47 admin: a count entered in the wrong shift → move it to the other shift; or clear a chit so it can be counted again (earlier count kept in history)
    if ((path === 'cash/move' || path === 'cash/clear') && method === 'POST') {
      if (me.role !== 'admin') return err('Only admin can do this', 403);
      const reason = String(body.reason || '').trim().slice(0, 200); if (!reason) return err('Give a reason');
      const date = String(body.date || ''); const id = String(body.id || ''); const sub = id.split('_').slice(1).join('_');
      const key = `cash/${date}/${sub}`; const rec: any = await s.get(key, { type: 'json' }); if (!rec) return err('Not found', 404);
      const snap = { at: now(), by: me.id, byName: me.name, reason: `${path === 'cash/move' ? 'Moved' : 'Cleared'} by admin: ${reason}`, denoms: rec.denoms, coins: rec.coins, acme: rec.acme, erpPhoto: rec.erpPhoto || null, gt: rec.gt, shift: rec.shift };
      if (path === 'cash/clear') {
        rec.history = [...(rec.history || []), snap];
        rec.denoms = (rec.denoms || []).map((d: any) => ({ note: d.note, bundles: 0, loose: 0 })); rec.coins = 0; rec.acme = ''; delete rec.erpPhoto;
        Object.assign(rec, { physLocked: false, submitted: false, state: 'draft' }); delete rec.recount; delete rec.verifiedBy; delete rec.verifiedByName; delete rec.closedAt; delete rec.autoMatched; delete rec.submittedAt;
        rec.log = [...(rec.log || []), { at: now(), by: me.id, name: me.name, act: 'clear', reason }].slice(-30); rec.updatedAt = now(); Object.assign(rec, cashCalc(rec));
        await s.setJSON(key, rec); await audit(s, me, 'cash-cleared', { chit: rec.id, reason });
        await addAlert(s, { type: 'info', title: `Cash chit cleared · ${rec.counter} · ${rec.shift}`, body: `${me.name} cleared ${rec.date} ${rec.shift} (was ₹${(snap.gt || 0).toLocaleString('en-IN')}) so it can be counted again. Reason: ${reason}`, by: me.id });
        return J({ ok: true, rec });
      }
      const to = rec.shift === 'Morning' ? 'Evening' : 'Morning';
      const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const nkey = `cash/${date}/${slug(rec.counter)}_${slug(to)}`; const tgt: any = await s.get(nkey, { type: 'json' });
      if (tgt && (tgt.gt > 0 || tgt.submitted || tgt.state === 'closed')) return err(`The ${to} chit of ${rec.counter} already has a count (₹${(tgt.gt || 0).toLocaleString('en-IN')}). Clear that one first.`, 409);
      const n: any = { ...rec, id: `${date}_${slug(rec.counter)}_${slug(to)}`, shift: to, history: [...(rec.history || []), snap], updatedAt: now(), state: 'draft', log: [...(rec.log || []), { at: now(), by: me.id, name: me.name, act: `moved ${rec.shift} → ${to}`, reason }].slice(-30) };
      delete n.verifiedBy; delete n.verifiedByName; delete n.closedAt; delete n.autoMatched; delete n.recount;
      if (to === 'Morning') { n.acme = ''; delete n.erpPhoto; n.opening = await cashOpening(s, date, rec.counter); } else { delete n.opening; n.acme = ''; n.submitted = false; delete n.submittedAt; }
      Object.assign(n, cashCalc(n));
      if (to === 'Morning' && n.submitted && n.variance === 0 && !n.opening?.disputed) Object.assign(n, { state: 'closed', verifiedBy: me.id, verifiedByName: `${me.name} (matched opening)`, closedAt: now(), autoMatched: true });
      await s.setJSON(nkey, n); await s.delete(key);
      await audit(s, me, 'cash-moved', { chit: rec.id, to: n.id, reason });
      await addAlert(s, { type: 'info', title: `Cash count moved · ${rec.counter}`, body: `${me.name} moved the ${date} count of ₹${(n.gt || 0).toLocaleString('en-IN')} from ${rec.shift} to ${to}. The ${rec.shift} chit is empty again. Reason: ${reason}`, by: me.id });
      return J({ ok: true, rec: n, removed: rec.id });
    }
    // ----- v1.19 business documents (licences, GST, bank accounts, UPI QR) -----
    if (path === 'docs' && method === 'GET') {
      if (!can('docs') && !can('docsEdit')) need('docs');
      const { blobs } = await s.list({ prefix: 'doc/' });
      const docs = (await Promise.all(blobs.map((b: any) => s.get(b.key, { type: 'json' })))).filter((d: any) => d && !d.deleted).sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999) || String(a.title).localeCompare(String(b.title)));
      const us = await getUsers(s); const shared = us.filter((u: any) => u.active !== false && (u.role === 'admin' || (u.perms || []).some((x: string) => x === 'docs' || x === 'docsEdit'))).map((u: any) => u.name);   // v2.44 "Shared access"
      return J({ docs, canEdit: can('docsEdit'), shared });
    }
    if (path === 'docs/save' && method === 'POST') {
      need('docsEdit');
      const D = body.doc || {}; const id = D.id && /^[\w-]{6,40}$/.test(D.id) ? D.id : 'd' + now().toString(36) + rid();
      const old = await s.get(`doc/${id}`, { type: 'json' });
      const str = (v: any, n = 120) => String(v ?? '').trim().slice(0, n);
      const doc: any = { id, type: str(D.type, 40) || 'Other', title: str(D.title, 80), number: str(D.number, 60), vehicle: str(D.vehicle, 20).toUpperCase().replace(/\s+/g, ' '), vehicleName: str(D.vehicleName, 60), remind: Math.max(1, Math.min(365, +D.remind || 30)), remindOff: !!D.remindOff, issuedBy: str(D.issuedBy, 80), issueDate: str(D.issueDate, 10), expiry: str(D.expiry, 10), notes: str(D.notes, 1000),
        bank: D.bank ? { holder: str(D.bank.holder, 80), bank: str(D.bank.bank, 60), account: str(D.bank.account, 30), ifsc: str(D.bank.ifsc, 15).toUpperCase(), branch: str(D.bank.branch, 80), kind: str(D.bank.kind, 30) } : null,
        upi: D.upi ? { id: str(D.upi.id, 80), name: str(D.upi.name, 80), gen: !!D.upi.gen } : null,
        place: D.place ? { name: str(D.place.name, 80), address: str(D.place.address, 300), mapUrl: /^https?:\/\//i.test(str(D.place.mapUrl, 500)) ? str(D.place.mapUrl, 500) : '', lat: Number.isFinite(+D.place.lat) && D.place.lat !== '' ? +(+D.place.lat).toFixed(6) : null, lng: Number.isFinite(+D.place.lng) && D.place.lng !== '' ? +(+D.place.lng).toFixed(6) : null, phone: str(D.place.phone, 40), hours: str(D.place.hours, 120), landmark: str(D.place.landmark, 120), reviewUrl: /^https?:\/\//i.test(str(D.place.reviewUrl, 300)) ? str(D.place.reviewUrl, 300) : '' } : null,
        files: (Array.isArray(D.files) ? D.files : []).slice(0, 20).map((f: any) => { const url = str(f.url, 1000); if (f.kind === 'link' || (!f.key && url)) return /^https?:\/\/\S+$/i.test(url) ? { kind: 'link', url, label: str(f.label, 80) } : null;   // v1.95 web links + any supported file
          return { key: String(f.key || '').replace(/[^a-z0-9-]/gi, ''), mime: str(f.mime, 120), label: str(f.label, 80), name: str(f.name, 120), size: Math.max(0, +f.size || 0) }; }).filter((f: any) => f && (f.key || f.url)),
        order: D.order ?? old?.order, createdAt: old?.createdAt || now(), createdBy: old?.createdBy || me.id, updatedAt: now(), updatedBy: me.id, updatedByName: me.name };
      if (!doc.title) doc.title = doc.vehicle ? `${doc.type.replace('Vehicle ', '')} · ${doc.vehicle}` : doc.type;
      await s.setJSON(`doc/${id}`, doc); docsMemo = null;
      return J({ ok: true, doc });
    }
    if (path === 'docs/remind-now' && method === 'POST') { if (me.role !== 'admin') return err('Admin only', 403); return J(await runDocReminders(s, { force: true })); }
    if (path === 'docs/delete' && method === 'POST') {
      need('docsEdit');
      const id = String(body.id || ''); const d = await s.get(`doc/${id}`, { type: 'json' }); if (!d) return err('Not found', 404);
      await s.delete(`doc/${id}`); docsMemo = null; for (const f of d.files || []) await s.delete(`img/${f.key}`);
      await addAlert(s, { type: 'info', title: `Document deleted · ${d.title}`, body: `${me.name} deleted ${d.type} “${d.title}”.`, by: me.id });
      return J({ ok: true });
    }
    // ----- v1.49 gold coin prices: Bhima Ernakulam benchmark → our price (same module as Price Check) -----
    if (path === 'coins' && method === 'GET') {
      if (!can('coins') && !can('coinSet')) need('coins');
      return J({ log: (await s.get('coin/log', { type: 'json' })) || [], set: (await s.get('coin/set', { type: 'json' })) || null });
    }
    if (path === 'coins/save' && method === 'POST') {
      need('coins');
      const E = body.entry || {}, n = (v: any, lo = 0, hi = 1e7) => { const x = Number(v); return Number.isFinite(x) && x > lo && x < hi ? Math.round(x * 100) / 100 : 0; };
      const W = ['1', '2', '4', '8'], p: any = {}, o: any = {};
      for (const w of W) { if (n(E.p?.[w])) p[w] = n(E.p[w]); if (n(E.o?.[w])) o[w] = n(E.o[w]); }
      if (!Object.keys(p).length) return err('Enter Bhima prices first');
      const entry = { id: 'c' + now().toString(36) + rid().slice(0, 4), at: now(), by: me.name, byId: me.id, br: n(E.br, 0, 1e6), r22: n(E.r22, 0, 1e6), mtype: ['pct', 'g', 'coin'].includes(E.mtype) ? E.mtype : 'pct', margin: Math.max(-100000, Math.min(100000, Number(E.margin) || 0)), round: [1, 5, 10, 50, 100].includes(+E.round) ? +E.round : 50, mode: E.mode === 'near' ? 'near' : 'up', gst: Math.max(0, Math.min(28, Number(E.gst) || 3)), p, o };
      const log = ((await s.get('coin/log', { type: 'json' })) as any[]) || [];
      const next = [entry, ...log].slice(0, 1000); await s.setJSON('coin/log', next);
      return J({ ok: true, entry, log: next });
    }
    if (path === 'coins/del' && method === 'POST') {
      need('coinSet');
      const log = ((await s.get('coin/log', { type: 'json' })) as any[]) || [];
      const next = log.filter((e: any) => e.id !== String(body.id || '')); await s.setJSON('coin/log', next);
      return J({ ok: true, log: next });
    }
    if (path === 'coins/set' && method === 'POST') {
      need('coinSet');
      const X = body.set || {};
      const set = { mtype: ['pct', 'g', 'coin'].includes(X.mtype) ? X.mtype : 'pct', margin: X.mtype === 'g' || X.mtype === 'coin' ? Math.max(-100000, Math.min(100000, Math.round(Number(X.margin) || 0))) : Math.max(-50, Math.min(100, Number(X.margin) || 0)), round: [1, 5, 10, 50, 100].includes(+X.round) ? +X.round : 50, mode: X.mode === 'near' ? 'near' : 'up',
        disc: (Array.isArray(X.disc) ? X.disc : []).map((t: any) => String(t || '').trim().slice(0, 140)).filter(Boolean).slice(0, 10), by: me.name, at: now() };
      await s.setJSON('coin/set', set);
      return J({ ok: true, set });
    }
    if (path === 'users') { need('users'); return J({ users: users.map(pubUser), perms: PERMS, roles: ROLE_PERMS }); }
    if (path === 'users/save' && method === 'POST') {
      need('users');
      const data = await s.get('cfg/users', { type: 'json' });
      const U = body.user || {};
      let u = data.users.find((x: any) => x.id === U.id);
      if (!u) {
        const id = String(U.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'user';
        let nid = id, i = 2; while (data.users.find((x: any) => x.id === nid)) nid = id + i++;
        if (!/^\d{4,6}$/.test(String(body.pin || ''))) return err('Set a 4–6 digit PIN');
        if (TRIVIAL(String(body.pin))) return err('Choose a PIN that is not a repeated or sequential number, and not the factory PIN.');
        u = { id: nid, salt: rid() }; data.users.push(u);
      }
      if (u.id === 'admin' && (U.role && U.role !== 'admin' || U.active === false)) return err('The main admin cannot be demoted or disabled');
      if (U.name) u.name = String(U.name).slice(0, 40);
      if (U.role && ROLE_PERMS[U.role as keyof typeof ROLE_PERMS]) u.role = U.role;
      if (Array.isArray(U.perms)) u.perms = U.perms.filter((x: string) => x in PERMS);
      else if (!u.perms) u.perms = ROLE_PERMS[u.role as keyof typeof ROLE_PERMS];
      if (Array.isArray(U.settingsOff)) u.settingsOff = U.settingsOff.map((x: any) => String(x)).filter((x: string) => /^[a-z0-9:_-]{1,40}$/i.test(x)).slice(0, 80);   // v1.80 admin limits which Settings tiles this user sees
      if (U.active != null) u.active = !!U.active;
      if (typeof U.phone === 'string') u.phone = U.phone.replace(/[^0-9]/g, '').slice(0, 15);
      if (body.pin) { if (!/^\d{4,6}$/.test(String(body.pin))) return err('PIN must be 4–6 digits'); if (TRIVIAL(String(body.pin))) return err('Choose a PIN that is not a repeated or sequential number, and not the factory PIN.'); u.salt = rid(); u.pinHash = hashPin(body.pin, u.salt); u.tv = (u.tv || 0) + 1; }
      if (U.active === false) u.tv = (u.tv || 0) + 1;
      await s.setJSON('cfg/users', data); await audit(s, me, U.id ? 'user-edited' : 'user-created', { user: u.id, role: u.role, pinReset: !!body.pin, active: u.active !== false });
      return J({ ok: true, user: pubUser(u) });
    }
    if (path === 'me/pin' && method === 'POST') {
      if (hashPin(body.old, me.salt) !== me.pinHash) return err('Current PIN is wrong');
      if (!/^\d{4,6}$/.test(String(body.pin || ''))) return err('PIN must be 4–6 digits');
      if (TRIVIAL(String(body.pin))) return err('Choose a PIN that is not a repeated or sequential number, and not the factory PIN.');
      const data = await s.get('cfg/users', { type: 'json' });
      const u = data.users.find((x: any) => x.id === me.id); u.salt = rid(); u.pinHash = hashPin(body.pin, u.salt); u.tv = (u.tv || 0) + 1; u.pinChangedAt = now();
      await s.setJSON('cfg/users', data); await audit(s, me, 'pin-changed', {});
      return J({ ok: true, token: await issue(s, u) });   // this device stays signed in; every other session ends
    }

    return err('Not found', 404);
  } catch (e: any) {
    return err(e.message || 'Server error', e.status || 500);
  }
};

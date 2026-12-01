// One login for Orders (/api/o) and Repairs (/api/r). Run on a FRESH test server: node test/server.mjs
import crypto from 'node:crypto';
const H = 'http://localhost:' + (process.env.PORT || 8788);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok  ', m); } else { fail++; console.log('FAIL', m); } };
async function call(sec, tok, p, body) { const r = await fetch(`${H}/api/${sec}/${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, d: await r.json().catch(() => ({})) }; }
const hash = (pin, salt) => crypto.pbkdf2Sync(String(pin), salt, 20000, 32, 'sha256').toString('hex');
const user = (id, name, role, pin) => ({ id, name, role, phone: '', salt: 's' + id, pinHash: hash(pin, 's' + id), active: true, mustChange: false, created: 1 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');

// first start: one seeded Admin, same in both sections
let lo = await call('o', null, 'login-list'), lr = await call('r', null, 'login-list');
ok(lo.d.setup && lr.d.setup && lo.d.users[0].id === 'admin' && lr.d.users.length === 1, 'fresh start: same seeded Admin in both sections');
let T = (await call('o', null, 'login', { userId: 'admin', pin: '1986' })).d.token;
ok(!!T, 'admin logs in through Orders');

// restore the old Order Desk staff list: the untouched seed Admin is replaced by the backup's admin
const odUsers = { users: [user('admin', 'Praveen', 'admin', '4321'), user('u1', 'Anu', 'staff', '1111'), user('u2', 'Meera', 'manager', '3333')] };
let r = await call('o', T, 'bk/put', { key: 'cfg/users', part: 0, parts: 1, b64: b64(odUsers) });
ok(r.s === 200, 'Orders restore writes the staff list');
lr = await call('r', null, 'login-list');
ok(lr.d.users.map((u) => u.name).join() === 'Praveen,Anu,Meera' && !lr.d.setup, 'Repairs sees the restored staff; seed Admin gone');
ok((await call('r', null, 'login', { userId: 'admin', pin: '1986' })).s === 401, 'old first-start PIN no longer works');
const P = (await call('r', null, 'login', { userId: 'admin', pin: '4321' })).d.token;
ok(!!P, 'Praveen logs in through Repairs with the Order Desk PIN');

// a token from one section works in the other
ok((await call('o', P, 'state')).s === 200, 'Repairs token opens Orders');
const A = (await call('o', null, 'login', { userId: 'u1', pin: '1111' })).d.token;
ok((await call('r', A, 'state')).s === 200, 'Orders token opens Repairs');
ok((await call('r', 'x.y', 'state')).s === 401, 'bad token refused');

// restore the old Repair Desk staff: same names keep their PIN, new names are added
const rdUsers = { users: [user('admin', 'Praveen', 'admin', '9999'), user('r7', 'anu', 'manager', '2222'), user('r8', 'Sajan', 'staff', '5555')] };
r = await call('r', P, 'bk/put', { key: 'cfg/users', part: 0, parts: 1, b64: b64(rdUsers) });
lo = await call('o', null, 'login-list');
ok(lo.d.users.map((u) => u.name).join() === 'Praveen,Anu,Meera,Sajan', 'Repairs restore adds only new names (Sajan)');
ok((await call('o', null, 'login', { userId: 'admin', pin: '4321' })).s === 200 && (await call('o', null, 'login', { userId: 'u1', pin: '1111' })).s === 200, 'existing staff keep their PIN');
ok((await call('o', null, 'login', { userId: 'r8', pin: '5555' })).s === 200, 'added staff log in with their old PIN');
r = await call('r', P, 'bk/del', { keys: ['cfg/users', 'meta/secret'] });
ok((await call('o', null, 'login-list')).d.users.length === 4, 'restore "replace" never deletes the staff list');
r = await call('o', P, 'bk/list', {});
ok(r.d.keys.includes('cfg/users') && !r.d.keys.includes('meta/secret'), 'backup includes the staff list, not the signing key');

// staff changes in one section reach the other (settings version changes)
const st0 = await call('r', P, 'state');
const cfgv0 = st0.d.cfgv;
r = await call('o', P, 'user', { user: { name: 'Divya', role: 'staff', pin: '7777' } });
ok(r.s === 200, 'admin adds Divya in Orders');
const ch = await call('r', P, 'changes?since=' + st0.d.now + '&cfgv=' + encodeURIComponent(cfgv0));
ok(ch.d.cfgv !== cfgv0 && (ch.d.users || []).some((u) => u.name === 'Divya'), 'Repairs phones get Divya on the next sync');
const dId = ch.d.users.find((u) => u.name === 'Divya').id;
r = await call('r', P, 'user', { user: { id: dId, active: false } });
ok((await call('o', null, 'login', { userId: dId, pin: '7777' })).s === 401, 'disabled in Repairs = disabled in Orders');

// wrong PINs lock in both sections
for (let i = 0; i < 5; i++) await call('o', null, 'login', { userId: 'u2', pin: '0000' });
ok((await call('r', null, 'login', { userId: 'u2', pin: '3333' })).s === 429, '5 wrong PINs in Orders lock the user in Repairs too');

// own PIN change applies to both
r = await call('r', A, 'mypin', { pin: '1212' });
ok((await call('o', null, 'login', { userId: 'u1', pin: '1212' })).s === 200, 'PIN changed in Repairs works in Orders');

// permissions stay per section
r = await call('r', P, 'roleperms', { rolePerms: { manager: ['intake'], staff: [] } });
const Sj = (await call('r', null, 'login', { userId: 'r8', pin: '5555' })).d.token;
let job = await call('r', Sj, 'job', { create: true, job: { name: 'Annie', phone: '9847000000', item: 'Chain', status: 'received', photos: {}, history: [] } });
ok(job.s === 403, 'Repairs staff permissions are separate (intake taken away)');
job = await call('r', P, 'job', { create: true, job: { name: 'Annie', phone: '9847000000', item: 'Chain', status: 'received', photos: {}, history: [] } });
ok(job.s === 200 && job.d.job.id === 'YR-000001', 'admin receives a repair: YR-000001');
const en = await call('o', Sj, 'order', { create: true, order: { cust: { name: 'Meera', phone: '9000000001' }, items: [] } });
ok(en.s === 200, 'same staff can still create enquiries in Orders');
ok((await call('o', P, 'state')).d.orders.length === 1 && (await call('r', P, 'state')).d.jobs.length === 1, 'orders and repairs stay in their own stores');

// a phone that never synced (since=0) gets a quick 'load everything' answer instead of a 55-year change scan
for (const sec of ['o', 'r']) { const t0 = Date.now(); const c = await call(sec, P, 'changes?since=0&cfgv='); ok(c.s === 200 && /^full-/.test(c.d.resetAt) && Date.now() - t0 < 500, `${sec}: changes since 0 answers at once and asks for a full load`); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

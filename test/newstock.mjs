// New stock: bills + smith / supplier accounts (Praveen's worked sheet, 8 Dec 2026). Run on a FRESH test server: node test/server.mjs
const B = 'http://localhost:' + (process.env.PORT || 8788) + '/api/o/';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('ok  ', m); } else { fail++; console.log('FAIL', m); } };
const call = async (tok, p, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, d: await r.json() }; };
let A = (await call(null, 'login', { userId: 'admin', pin: '1986' })).d.token;
if ((await call(A, 'mypin', { pin: '4321', name: 'Praveen' })).s === 200) A = (await call(null, 'login', { userId: 'admin', pin: '4321' })).d.token;
// smith: issue 100 g of 999 at 91.8% → 117.65; receipt 118.3 with 2.5% making @ 11,900 + polishing 500 → closing 0.65 payable
let r = await call(A, 'np/acct', { party: { name: 'Ravi', kind: 'smith', brand: 'yamie' } }); const k = r.d.party.k; ok(r.d.party.calc === 91.8, 'smith account opens at 91.8%');
r = await call(A, 'np/acct', { k, entry: { type: 'issue', date: '2026-12-01', bullion: 100, purity: 99.9 } }); const is = r.d.led.at(-1);
ok(is.alloyed === 108.824 && is.alloy === 8.824 && is.total === 117.647, 'issue 100 g 999 → 108.824 + alloy 8.824 = 117.647');
r = await call(A, 'np/save', { bill: { date: '2026-12-08', brand: 'yamie', kind: 'smith', supplier: 'Ravi', rate: 11900, polish: 500, lines: [{ item: 'Chain', purity: '22K', pcs: 1, gross: 118.3, mk: 2.5 }] } });
ok(r.s === 200 && r.d.bill.tot.mkCash === 35194.25 && r.d.bill.tot.cash === 35694.25, 'smith receipt: making ₹35,194.25 + polishing = ₹35,694.25');
r = await call(A, 'np/acct?k=' + k); ok(r.d.party.bal === 0.653, 'smith closing 0.653 g payable');
// supplier: 25.30 × 95% = 24.035 fine; RTGS at 99.5 @ 12,830.10 + 156, GST 3%
r = await call(A, 'np/save', { bill: { date: '2026-12-08', brand: 'yamie', kind: 'supplier', supplier: 'Thrissur Chains', billNo: 'TC-1', lines: [{ item: 'Chain', purity: '22K', pcs: 1, gross: 25.3, mk: 95 }] } }); ok(r.d.bill.tot.fine === 24.035, 'supplier fine 24.035 g');
r = await call(A, 'np/acct'); const sk = r.d.parties.find((p) => p.name === 'Thrissur Chains').k; ok(r.d.parties.find((p) => p.k === sk).bal === 24.035, 'supplier balance 24.035');
r = await call(A, 'np/acct', { k: sk, entry: { type: 'rtgs', fine: 24.035, purity: 99.5, rate: 12830.10, other: 156, gst: 3 } }); const e = r.d.led.at(-1);
ok(e.conv === 24.156 && e.gst === 9302.31 && Math.abs(e.total - 319379.37) < 0.01 && r.d.party.bal === 0, 'RTGS ₹3,19,379.37 and closing 0');
r = await call(A, 'np/save', { bill: { date: '2026-12-08', brand: 'grand', kind: 'supplier', supplier: 'Kochi Works', lines: [{ item: 'Ring', purity: '22K', pcs: 1, gross: 25.3, mk: 95 }] } });
r = await call(A, 'np/acct'); const gk = r.d.parties.find((p) => p.name === 'Kochi Works').k;
r = await call(A, 'np/acct', { k: gk, entry: { type: 'bullion', fine: 24.035, purity: 99.9 } }); ok(r.d.led.at(-1).wt === 24.059 && r.d.party.bal === 0, 'bullion 24.059 g of 999, closing 0');
// bill edit/delete follows into the account
r = await call(A, 'np?m=2026-12'); const tb = r.d.bills.find((b) => b.supplier === 'Thrissur Chains');
r = await call(A, 'np/del', { m: '2026-12', id: tb.id }); r = await call(A, 'np/acct'); ok(r.d.parties.find((p) => p.k === sk).bal === -24.035, 'deleting the bill takes it out of the account');
// permissions
const u = await call(A, 'user', { user: { name: 'Anu', role: 'staff', pin: '1111' } }); const sid = (u.d.users || []).find((x) => x.name === 'Anu')?.id;
const St = sid ? (await call(null, 'login', { userId: sid, pin: '1111' })).d.token : null;
if (St) { ok((await call(St, 'np?m=2026-12')).s === 403, 'staff without permission: no bills'); ok((await call(St, 'np/acct')).s === 403, 'staff without permission: no accounts'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

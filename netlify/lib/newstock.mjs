// New stock — purchase bills and smith / supplier accounts (Yamie & Grand). Shared by the server (orders.mts) and the Orders page (copied into src/orders/js/17-newstock.js by build).
export const NS_PUR = { '22K': 91.6, '18K': 75, '14K': 58.5, '9K': 37.5 };
const r3 = (v) => Math.round((+v || 0) * 1000) / 1000;
const r2 = (v) => Math.round((+v || 0) * 100) / 100;
/** One line: net = gross − tag (pcs × tag wt / pc) − stone.
 *  Supplier: fine payable = net × making % (touch, e.g. 95%).
 *  Handmade smith: no fine gold — the received weight (net) is credited at the smith's calculation point (e.g. 91.8%);
 *  making = net × making % in weight, paid in cash at the gold rate. */
export function nsLine(l, bill) {
  const pcs = Math.max(0, Math.round(+l.pcs || 0)), gross = r3(l.gross), tag = r3(pcs * (+l.tagPc || 0)), stone = r3(l.stoneWt), net = r3(gross - tag - stone);
  const smith = bill && bill.kind === 'smith', mk = +l.mk || 0;
  const fine = smith ? net : r3(net * mk / 100), mkWt = smith ? Math.round(net * mk * 100) / 10000 : 0, mkCash = smith ? r2(net * mk / 100 * (+bill.rate || 0)) : 0;
  const hm = r2(l.hm != null && l.hm !== '' ? l.hm : pcs * (+(bill && bill.hmRate) || 0));
  return { pcs, gross, tag, stone, net, fine, mkWt, mkCash, stoneChg: r2(l.stoneChg), hm };
}
export function nsBill(bill) {
  const L = (bill.lines || []).map((l) => nsLine(l, bill)), t = { pcs: 0, gross: 0, tag: 0, stone: 0, net: 0, fine: 0, mkWt: 0, mkCash: 0, stoneChg: 0, hm: 0 };
  for (const x of L) for (const k in t) t[k] += x[k];
  for (const k of ['gross', 'tag', 'stone', 'net', 'fine']) t[k] = r3(t[k]); t.mkWt = Math.round(t.mkWt * 10000) / 10000;
  t.mkCash = r2(t.mkCash); t.stoneChg = r2(t.stoneChg); t.hm = r2(t.hm); t.polish = r2(bill.polish); t.delivery = r2(bill.delivery);
  t.cash = r2(t.mkCash + t.polish + t.stoneChg + t.hm + t.delivery);
  return { L, t };
}
// ---------- smith & supplier accounts ----------
/** Issue to a smith (Praveen's method, 8 Dec 2026): bullion (999 / 995) calculated to the smith's point (e.g. 91.8%):
 *  100 g × 99.9 ÷ 91.8 = 108.824 g; alloy = 8.824 g; total issue = 108.824 + 8.824 = 117.648 g. */
export function nsIssue(e) { const b = +e.bullion || 0, pur = +e.purity || 99.9, calc = +e.calc || 91.8, al = b * pur / calc, alloy = al - b; return { bullion: r3(b), purity: pur, calc, alloyed: r3(al), alloy: r3(alloy), total: r3(al + alloy) }; }
/** Supplier settled by RTGS: fine weight converted to the bullion purity, × rate, + other charges, + GST. */
export function nsRtgs(e) { const fine = +e.fine || 0, pur = +e.purity || 99.5, conv = fine * 100 / pur, amt = r2(conv * (+e.rate || 0)), other = r2(e.other), base = r2(amt + other), gstP = e.gst === '' || e.gst == null ? 3 : +e.gst, gst = r2(base * gstP / 100);
  return { fine: r3(fine), purity: pur, conv: r3(conv), convX: conv, rate: +e.rate || 0, amt, other, base, gstP, gst, total: r2(base + gst) }; }
/** Supplier settled in bullion: fine weight ÷ bullion purity = bullion weight to hand over. */
export function nsBullion(e) { const fine = +e.fine || 0, pur = +e.purity || 99.9; return { fine: r3(fine), purity: pur, wt: r3(fine * 100 / pur), wtX: fine * 100 / pur }; }
/** Effect of a ledger entry on the balance (+ = payable to the party, − = receivable from them). */
export function nsDelta(e) {
  if (e.type === 'bill') return +e.wt || 0;
  if (e.type === 'issue') return -(+e.total || 0);
  if (e.type === 'rtgs' || e.type === 'bullion') return -(+e.fine || 0);
  return +e.wt || 0;   // opening / adjustment (signed)
}
export const NS_ETYPE = { opening: 'Opening balance', adj: 'Adjustment', bill: 'Receipt (bill)', issue: 'Gold issued', rtgs: 'Settled — RTGS', bullion: 'Settled — bullion' };

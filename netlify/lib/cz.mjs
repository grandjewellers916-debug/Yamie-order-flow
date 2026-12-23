// CZ → diamond weight conversion (equal stone volume, shape and cutting proportions). One calculation engine for the
// server (orders.mts), the Orders page and Price Check: build.mjs copies it into web/orders/index.html and web/cz/cz.js.
// Natural and lab-grown diamond share one density, so they share the formula; the type only decides the rate card.
export const CZ_SG = { diamond: 3.52, def: 5.8, min: 5.6, max: 6, step: 0.01 };
export const CZ_TYPES = [['diamond', 'Natural Diamond'], ['labgrown', 'Lab-Grown Diamond']];   // keys = the order's stone types
export const CZ_NOTE = 'Estimated for equivalent stone volume. Final weight may vary depending on cut, dimensions and material density.';
/** Text → plain decimal: digits with up to `dp` decimals. Returns { v } or { err }. '' = { blank }. */
export function czNum(t, dp) {
  const s = String(t == null ? '' : t).trim();
  if (s === '') return { blank: true };
  if (/^-/.test(s)) return { err: 'Weight cannot be negative' };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return { err: 'Enter a valid number' };
  if ((s.split('.')[1] || '').length > dp) return { err: `Use up to ${dp} decimal places` };
  return { v: parseFloat(s) };
}
/** Whole positive stone count. */
export function czCount(t) {
  const s = String(t == null ? '' : t).trim();
  if (s === '') return { err: 'Enter the number of stones' };
  if (/^\d+\.\d*$/.test(s) || /^\.\d+$/.test(s)) return { err: 'Number of stones must be a whole number' };
  if (!/^\d+$/.test(s) || +s < 1) return { err: 'Number of stones must be 1 or more' };
  if (+s > 100000) return { err: 'Number of stones is too large' };
  return { v: +s };
}
export function czSg(t) {
  const n = czNum(t, 2);
  if (n.err || n.blank) return { err: 'CZ specific gravity must be 5.60 to 6.00' };
  return n.v < CZ_SG.min || n.v > CZ_SG.max ? { err: 'CZ specific gravity must be 5.60 to 6.00' } : n;
}
/** The conversion. wt in unit 'g' or 'ct', sg = CZ specific gravity, n = stones. Full precision; null when the input is not usable. */
export function czCalc(wt, unit, sg, n) {
  const w = +wt, s = +sg, c = +n;
  if (!(w > 0) || !Number.isFinite(w) || !(s >= CZ_SG.min && s <= CZ_SG.max) || !(c >= 1) || !Number.isInteger(c)) return null;
  const czCt = unit === 'ct' ? w : w * 5, ct = czCt * (CZ_SG.diamond / s), cents = ct * 100;
  return { czCt, czG: czCt / 5, ct, g: ct / 5, cents, n: c, avgCt: ct / c, avgCents: cents / c, min: czCt * (CZ_SG.diamond / CZ_SG.max), max: czCt * (CZ_SG.diamond / CZ_SG.min) };
}
/** Rounded for display only: at least `dp` decimals, more when a small weight would lose its figures (0.0004 ct is not "0.000"). */
export function czFmt(v, dp) {
  v = +v || 0; let d = dp;
  while (v > 0 && d < 12 && v < Math.pow(10, 1 - d)) d++;
  return v.toFixed(d);
}
export const czShown = (ct) => czFmt(ct, 3);
/** Rate card: { natural: [{ upto, rate }], lab: [...] } — ₹ per carat by the weight of ONE stone; blank `upto` = all bigger stones. */
export function czCard(card) {
  const list = (a) => (Array.isArray(a) ? a : []).slice(0, 60).map((r) => ({ upto: +(r && r.upto) > 0 ? +r.upto : '', rate: Math.max(0, +(r && r.rate) || 0) })).filter((r) => r.rate > 0)
    .sort((a, b) => (a.upto === '' ? 1e9 : a.upto) - (b.upto === '' ? 1e9 : b.upto));
  return { natural: list(card && card.natural), lab: list(card && card.lab) };
}
export function czRate(card, type, avgCt) {
  if (!(avgCt > 0)) return null;
  const L = czCard(card)[type === 'labgrown' ? 'lab' : 'natural'], i = L.findIndex((r) => r.upto === '' || avgCt <= r.upto + 1e-9);
  if (i < 0) return null;
  const from = i ? L[i - 1].upto : 0;
  return { rate: L[i].rate, label: L[i].upto === '' ? (from ? `above ${from} ct` : 'all sizes') : `${from ? from + '–' : 'up to '}${L[i].upto} ct` };
}
/** Same conversion again? (weight, density, type, count and rate unchanged) */
export const czKey = (c) => [(+(c.unit === 'ct' ? c.wt : c.wt * 5)).toPrecision(12), (+c.sg).toFixed(2), c.type, +c.n, c.rate === '' || c.rate == null ? '' : +c.rate, c.grp || ''].join('|');
/** The conversion record kept on an order's stone (s.cz). Throws a readable message when a value is not allowed. */
export function czRecord(c) {
  const w = czNum(c.wt, 12), n = czCount(c.n), s = czSg(c.sg);
  if (w.blank || w.err || !(w.v > 0)) throw new Error(w.err || 'Enter the CZ weight');
  if (n.err) throw new Error(n.err); if (s.err) throw new Error(s.err);
  if (!['diamond', 'labgrown'].includes(c.type)) throw new Error('Choose natural or lab-grown diamond');
  const unit = c.unit === 'ct' ? 'ct' : 'g', x = czCalc(w.v, unit, s.v, n.v), rate = +c.rate > 0 ? +c.rate : '';
  return { id: String(c.id || '').slice(0, 24), grp: String(c.grp || '').trim().slice(0, 40), wt: w.v, unit, czG: x.czG, sg: s.v, type: c.type, n: n.v, mixed: !!c.mixed,
    ct: x.ct, g: x.g, cents: x.cents, avgCt: x.avgCt, min: x.min, max: x.max, shown: czShown(x.ct), rate, val: rate === '' ? 0 : Math.round(x.ct * rate * 100) / 100 };
}
/** An order stone row made from a conversion. It REPLACES the CZ row, so CZ and diamond are never both priced. `old` = the CZ row. */
export function czStone(c, old) {
  const r = czRecord(c), was = old && old.cz ? old.cz.orig || null : old || null, same = old || {};
  const s = { type: r.type, gem: '', shape: same.shape || 'Round', size: same.size || '', ct: r.shown, pcs: r.n, wtg: czFmt(r.g, 4), quality: old && old.cz ? same.quality || '' : '', colour: old && old.cz ? same.colour || '' : '',
    setting: same.setting || '', unit: 'ct', rate: r.rate, charge: '', grp: r.grp, cz: r };
  if (was) { const o = JSON.parse(JSON.stringify(was)); delete o.cz; r.orig = o; }
  return s;
}

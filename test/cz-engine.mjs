// CZ → diamond engine checks. node test/cz-engine.mjs
import * as C from '../netlify/lib/cz.mjs';
let p = 0, f = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) p++; else { f++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const x = C.czCalc(0.176, 'g', 5.8, 12);
eq([C.czFmt(x.czCt, 3), C.czFmt(x.ct, 3), C.czFmt(x.cents, 2), C.czFmt(x.g, 4), C.czFmt(x.avgCt, 4), C.czFmt(x.avgCents, 2), C.czFmt(x.min, 3), C.czFmt(x.max, 3)],
  ['0.880', '0.534', '53.41', '0.1068', '0.0445', '4.45', '0.516', '0.553'], 'spec example');
eq(C.czCalc(0.88, 'ct', 5.8, 12).ct.toFixed(10), x.ct.toFixed(10), 'grams and carats give the same weight');
const one = C.czCalc(1, 'ct', 5.8, 1); eq([one.avgCt, one.n], [one.ct, 1], 'single stone');
eq(C.czCalc(1, 'ct', 5.6, 1).ct, C.czCalc(1, 'ct', 5.8, 1).max, 'SG 5.60 = maximum'); eq(C.czCalc(1, 'ct', 6, 1).ct, C.czCalc(1, 'ct', 5.8, 1).min, 'SG 6.00 = minimum');
const t = C.czCalc(0.000001, 'g', 5.8, 1); for (const [v, d] of [[t.ct, 3], [t.g, 4], [t.cents, 2], [t.avgCt, 4]]) eq(parseFloat(C.czFmt(v, d)) > 0, true, 'tiny weight not shown as zero: ' + C.czFmt(v, d));
for (const [w, s, n] of [[0, 5.8, 1], [-1, 5.8, 1], ['x', 5.8, 1], [1, 0, 1], [1, 5.59, 1], [1, 6.01, 1], [1, 5.8, 0], [1, 5.8, 1.5], [Infinity, 5.8, 1]]) eq(C.czCalc(w, 'g', s, n), null, `refused ${w}/${s}/${n}`);
eq(!!C.czNum('-1', 6).err, true, 'negative'); eq(!!C.czNum('1e5', 6).err, true, '1e5'); eq(!!C.czNum('0.1234567', 6).err, true, '7 decimals'); eq(C.czNum('0.123456', 6).v, 0.123456, '6 decimals');
eq(!!C.czCount('2.5').err, true, 'fraction of a stone'); eq(!!C.czCount('0').err, true, 'zero stones'); eq(C.czCount('12').v, 12, '12 stones');
const card = { natural: [{ upto: '', rate: 90000 }, { upto: 0.07, rate: 60000 }, { upto: 0.18, rate: 70000 }], lab: [{ upto: 0.07, rate: 9000 }] };
eq(C.czRate(card, 'diamond', 0.0445).rate, 60000, 'natural slab'); eq(C.czRate(card, 'diamond', 0.07).rate, 60000, 'slab edge'); eq(C.czRate(card, 'diamond', 0.0701).rate, 70000, 'next slab'); eq(C.czRate(card, 'diamond', 2).label, 'above 0.18 ct', 'open slab');
eq(C.czRate(card, 'labgrown', 0.0445).rate, 9000, 'lab-grown has its own rate'); eq(C.czRate(card, 'labgrown', 0.5), null, 'no slab = no rate'); eq(C.czRate(null, 'diamond', 1), null, 'no card');
const s = C.czStone({ id: 'a', wt: 0.176, unit: 'g', sg: 5.8, type: 'labgrown', n: 12, rate: 20000, grp: 'Side Stones' }, { type: 'synthetic', unit: 'pc', pcs: 12, rate: 50, charge: 600, shape: 'Pear', size: '2' });
eq([s.type, s.pcs, s.ct, s.wtg, s.unit, s.rate, s.charge, s.shape, s.size, s.cz.orig.rate, s.cz.wt, s.cz.val], ['labgrown', 12, '0.534', '0.1068', 'ct', 20000, '', 'Pear', '2', 50, 0.176, Math.round(x.ct * 20000 * 100) / 100], 'stone row');
eq(C.czStone({ ...s.cz, type: 'diamond' }, s).cz.orig.type, 'synthetic', 'converting again keeps the original CZ');
console.log(`cz-engine ${p} passed, ${f} failed`); process.exit(f ? 1 : 0);

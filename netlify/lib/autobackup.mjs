// v2.30 — automatic nightly backup of the whole stock database.
// Written to a SEPARATE Netlify Blobs store ('yamie-stock-backup'), so nothing the app does to the live data can touch it.
//   snap/<YYYY-MM-DD>            one gzip file per day, same format as a downloaded backup (kept 30 days; the first one of each month kept 12 months)
//   snap/<YYYY-MM-DD>-<tag>-<ts> extra copies: 'manual' (Back up now) and 'before-restore' (newest 10 kept)
//   img/<key>                    photos and document files, copied once
//   info/<snap name>             date, size, record counts · meta/last, meta/fail
import { gzipSync, gunzipSync } from 'node:zlib';
import { istDate } from '../../web/core.mjs';

// not data: sign-in secret, PIN locks, "counting now" claims, retry cache
const SKIP = /^(img\/|idem\/|lock\/|cl\/|meta\/secret$)/;
const NAME = /^\d{4}-\d{2}-\d{2}(-(manual|before-restore)-\d+)?$/;
export const validSnap = (n) => NAME.test(String(n || ''));

async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const x = list[i++]; await fn(x); } })); }

export async function runAutoBackup(s, b, { tag = '', by = 'Automatic', imgMs = 6000 } = {}) {
  const t0 = Date.now(); const today = istDate(); const name = tag ? `${today}-${tag}-${t0}` : today;
  try {
    const all = (await s.list()).blobs.map((x) => x.key); const keys = all.filter((k) => !SKIP.test(k)).sort();
    const data = {}; const gone = [];
    await pool(keys, 60, async (k) => { const v = await s.get(k); if (v == null) { gone.push(k); return; } try { data[k] = { j: JSON.parse(v) }; } catch { data[k] = { t: v }; } });
    // never keep an empty or broken copy
    if (!data['cfg/locs'] || !data['cfg/users'] || !keys.some((k) => k.startsWith('day/'))) throw new Error('main records are missing');
    if (gone.length > 25) throw new Error(`${gone.length} records could not be read`);
    const n = Object.keys(data).length;
    const file = { app: 'Yamie Stock Check', format: 'yamie-stock-backup', formatVersion: 1, appVersion: 'auto', exportedAt: new Date(t0).toISOString(), exportedBy: by, today, counts: { records: n, photos: 0 }, data, images: {} };
    const gz = gzipSync(JSON.stringify(file));
    await b.set(`snap/${name}`, gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength));
    // read it back and open it: a backup only counts if it can be read again
    const back = await b.get(`snap/${name}`, { type: 'arrayBuffer' });
    if (!back || Object.keys(JSON.parse(gunzipSync(Buffer.from(back)).toString()).data).length !== n) throw new Error('the saved copy could not be read back');
    const days = keys.filter((k) => k.startsWith('day/')).length;
    const info = { name, at: t0, by, tag, date: today, records: n, days, bytes: gz.length, ms: 0 };
    // photos / documents: only the ones not copied yet; the rest follow in the next run
    const have = new Set((await b.list({ prefix: 'img/' })).blobs.map((x) => x.key)); const imgs = all.filter((k) => k.startsWith('img/')); const t1 = Date.now(); let copied = 0;
    await pool(imgs.filter((k) => !have.has(k)), 6, async (k) => { if (Date.now() - t1 > imgMs) return; const e = await s.getWithMetadata(k, { type: 'arrayBuffer' }); if (e) { await b.set(k, e.data, { metadata: e.metadata || {} }); copied++; } });
    info.photos = imgs.filter((k) => have.has(k)).length + copied; info.photosAll = imgs.length; info.ms = Date.now() - t0;
    await b.setJSON(`info/${name}`, info);
    if (!tag) await b.setJSON('meta/last', info);
    await prune(b, today);
    return info;
  } catch (e) {
    await b.setJSON('meta/fail', { at: Date.now(), error: String(e?.message || e).slice(0, 200) }).catch(() => {});
    throw e;
  }
}

/** Keep 30 daily copies, the first copy of each of the last 12 months, and the newest 10 extra copies. */
export function toDelete(names, today) {
  const dBack = (n) => new Date(Date.parse(today + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
  const daily = names.filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort(); const extra = names.filter((n) => validSnap(n) && !daily.includes(n)).sort((a, b) => +b.split('-').pop() - +a.split('-').pop());
  const first = {}; for (const n of daily) first[n.slice(0, 7)] ||= n;
  const keepM = new Set(Object.values(first).filter((n) => n >= dBack(366)));
  return [...daily.filter((n) => n < dBack(30) && !keepM.has(n)), ...extra.slice(10)];
}
async function prune(b, today) {
  const names = (await b.list({ prefix: 'snap/' })).blobs.map((x) => x.key.slice(5));
  for (const n of toDelete(names, today)) { await b.delete(`snap/${n}`); await b.delete(`info/${n}`); }
}
export async function listSnaps(b) {
  const l = (await b.list({ prefix: 'info/' })).blobs; const out = (await Promise.all(l.map((x) => b.get(x.key, { type: 'json' })))).filter(Boolean).sort((x, y) => y.at - x.at);
  return { list: out, last: await b.get('meta/last', { type: 'json' }), fail: await b.get('meta/fail', { type: 'json' }) };
}
/** Photos and document files missing from the live data are copied back (existing ones are left alone). */
export async function restoreMissingPhotos(s, b, ms = 8000) {
  const live = new Set((await s.list({ prefix: 'img/' })).blobs.map((x) => x.key)); const miss = (await b.list({ prefix: 'img/' })).blobs.map((x) => x.key).filter((k) => !live.has(k)); const t = Date.now(); let n = 0;
  await pool(miss, 6, async (k) => { if (Date.now() - t > ms) return; const e = await b.getWithMetadata(k, { type: 'arrayBuffer' }); if (e) { await s.set(k, e.data, { metadata: e.metadata || {} }); n++; } });
  return { copied: n, left: miss.length - n };
}

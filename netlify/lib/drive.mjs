// v2.31 — second copy of every backup in the owner's Google Drive.
// The app never signs in to Google. The owner pastes a small Apps Script into his own Google account (scriptText in web/core.mjs) and gives the app its web address.
// The script accepts a file only with the secret key, and can only be used to ADD files: nothing here can read or delete anything in Drive.
import crypto from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { istDate } from '../../web/core.mjs';

export const DRIVE_URL = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,200}\/exec$/;
const PHOTO_MAX = 15_000_000;

export async function driveCfg(b) {
  let c = await b.get('drive/cfg', { type: 'json' });
  if (!c) { c = { key: crypto.randomBytes(24).toString('hex'), url: '', on: false }; await b.setJSON('drive/cfg', c); }
  return c;
}
export async function driveStatus(b) {
  const c = await driveCfg(b); const [last, fail] = await Promise.all([b.get('drive/last', { type: 'json' }), b.get('drive/fail', { type: 'json' })]);
  return { on: !!c.on, folder: c.folder || '', account: c.account || '', key: c.key, last, fail };
}
async function call(url, body, ms = 24000) {
  let r, t;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', signal: AbortSignal.timeout(ms) }); t = await r.text(); }
  catch (e) { throw new Error(e?.name === 'TimeoutError' ? 'Google did not answer in time' : 'Google could not be reached'); }
  let j; try { j = JSON.parse(t); } catch { throw new Error(r.status === 404 ? 'No script at this address — copy the Web app URL again' : 'Google asked for a sign-in — in the deployment set “Who has access” to “Anyone”'); }
  if (!j.ok) throw new Error(String(j.error || 'The script refused the file').slice(0, 200));
  return j;
}
export async function driveConnect(b, url, by) {
  if (!DRIVE_URL.test(url)) throw new Error('This is not a Web app URL. It starts with https://script.google.com/macros/s/ and ends with /exec');
  const c = await driveCfg(b); const j = await call(url, { key: c.key, ping: true });
  await b.setJSON('drive/cfg', { ...c, url, on: true, folder: String(j.folder || '').startsWith('https://drive.google.com/') ? j.folder : '', account: String(j.account || '').slice(0, 120), at: Date.now(), by });
  await b.delete('drive/fail');
}
/** Turning it off also makes a new key, so the old script stops accepting files. */
export async function driveOff(b) { await b.delete('drive/cfg'); await b.delete('drive/fail'); }

/** Send the newest backup. Photos and documents go along whenever one was added or removed since the last file that had them. */
export async function driveSend(b) {
  const c = await driveCfg(b); if (!c.on || !c.url) throw new Error('Google Drive is not connected');
  try {
    const infos = (await Promise.all((await b.list({ prefix: 'info/' })).blobs.map((x) => b.get(x.key, { type: 'json' })))).filter(Boolean).sort((x, y) => y.at - x.at);
    const I = infos[0]; if (!I) throw new Error('There is no backup yet');
    let gz = Buffer.from(await b.get(`snap/${I.name}`, { type: 'arrayBuffer' }));
    const prev = await b.get('drive/last', { type: 'json' }); const keys = (await b.list({ prefix: 'img/' })).blobs.map((x) => x.key).sort();
    const sig = crypto.createHash('sha256').update(c.key + '\n' + keys.join('\n')).digest('hex').slice(0, 24); let withP = false, big = false;
    if (keys.length && prev?.sig !== sig) {
      const images = {}; let size = 0;
      for (let i = 0; i < keys.length && !big; i += 8) for (const [k, e] of await Promise.all(keys.slice(i, i + 8).map(async (k) => [k, await b.getWithMetadata(k, { type: 'arrayBuffer' })]))) {
        if (!e) continue; size += e.data.byteLength; if (size > PHOTO_MAX) { big = true; break; }
        images[k.slice(4)] = `data:${e.metadata?.type || 'image/jpeg'};base64,${Buffer.from(e.data).toString('base64')}`;
      }
      if (!big) { const f = JSON.parse(gunzipSync(gz).toString()); f.images = images; f.counts.photos = Object.keys(images).length; gz = gzipSync(JSON.stringify(f)); withP = true; }
    }
    const hm = new Date(I.at + 5.5 * 3600e3).toISOString().slice(11, 16).replace(':', '');
    const name = `yamie-core-backup-${I.date}-${hm}${withP ? '-photos' : ''}.json.gz`;
    const j = await call(c.url, { key: c.key, name, data: gz.toString('base64') });
    if (+j.size !== gz.length) throw new Error('The file in Google Drive is not complete');
    const rec = { at: Date.now(), date: istDate(), name, backup: I.name, backupAt: I.at, bytes: gz.length, photos: withP, big, sig: withP ? sig : prev?.sig || '' };
    await b.setJSON('drive/last', rec); return rec;
  } catch (e) { await b.setJSON('drive/fail', { at: Date.now(), error: String(e?.message || e).slice(0, 200) }).catch(() => {}); throw e; }
}

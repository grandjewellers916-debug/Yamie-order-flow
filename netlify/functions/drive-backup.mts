// Scheduled 9:45, 10:15, 10:45 and 11:15 pm IST, after the nightly backup: copies it to Google Drive if that is connected; later runs only retry.
import { getStore } from '@netlify/blobs';
import { driveCfg, driveSend } from '../lib/drive.mjs';
import { istDate } from '../../web/core.mjs';
export default async () => {
  const s = getStore({ name: 'yamie-stock', consistency: 'strong' }); const b = getStore({ name: 'yamie-stock-backup', consistency: 'strong' });
  if (!(await driveCfg(b)).on) return new Response('not connected');
  const [last, auto]: any[] = await Promise.all([b.get('drive/last', { type: 'json' }), b.get('meta/last', { type: 'json' })]);
  const today = istDate(); const lastTry = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(11, 16) >= '23:10';
  if (auto?.date === today && last?.backupAt >= auto.at) return new Response('already done');
  try { if (auto?.date !== today && !lastTry) return new Response('tonight\'s backup is not ready yet'); return new Response(JSON.stringify(await driveSend(b))); }
  catch (e: any) {
    if (lastTry) { const at = Date.now(), id = `${at}-drive`; await s.setJSON(`al/${today}/${id}`, { id, date: today, at, type: 'variance', title: 'Google Drive backup failed', body: `Tonight's copy did not reach Google Drive: ${String(e?.message || e).slice(0, 150)}. The backup inside the app is separate. Open Settings › Backup.`, by: 'system' }); }
    return new Response(String(e?.message || e), { status: 500 });
  }
};
export const config = { schedule: '15,45 16-17 * * *' };

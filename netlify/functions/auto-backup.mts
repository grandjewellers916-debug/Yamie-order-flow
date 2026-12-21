// Scheduled 9:30, 10:00, 10:30 and 11:00 pm IST: the first run makes the day's backup, the others only retry if it failed (see netlify/lib/autobackup.mjs)
import { getStore } from '@netlify/blobs';
import { runAutoBackup } from '../lib/autobackup.mjs';
import { istDate } from '../../web/core.mjs';
export default async () => {
  const s = getStore({ name: 'yamie-stock', consistency: 'strong' }); const b = getStore({ name: 'yamie-stock-backup', consistency: 'strong' });
  const last: any = await b.get('meta/last', { type: 'json' });
  if (last?.date === istDate() && new Date(last.at + 5.5 * 3600e3).toISOString().slice(11, 16) >= '21:00') return new Response('already done');
  try { return new Response(JSON.stringify(await runAutoBackup(s, b))); }
  catch (e: any) {
    const at = Date.now(), date = istDate(); const lastTry = new Date(at + 5.5 * 3600e3).toISOString().slice(11, 16) >= '22:55';
    if (lastTry) { const id = `${at}-backup`; await s.setJSON(`al/${date}/${id}`, { id, date, at, type: 'variance', title: 'Automatic backup failed', body: `Tonight's backup was not made: ${String(e?.message || e).slice(0, 150)}. Open Settings › Backup and tap Back up now.`, by: 'system' }); }
    return new Response(String(e?.message || e), { status: 500 });
  }
};
export const config = { schedule: '0,30 16-17 * * *' };

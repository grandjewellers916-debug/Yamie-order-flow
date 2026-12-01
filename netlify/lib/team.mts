// One login for Orders and Repairs.
// Each section keeps its own Netlify Blobs store (orders: "yamie-order", repairs: "yamie-repair"),
// but staff logins live in one shared store "yamie-team":
//   cfg/users      staff list (pbkdf2 PIN hash)  — same for both sections
//   meta/secret    signs login tokens            — a token works in both sections
//   lock/<uid>     wrong-PIN locks
//   meta/teamv     bumped when the staff list changes, so phones of both sections reload it
// teamStore(app) gives the section's handler one store object that sends those keys to the shared store
// and everything else to the section's own store; the handlers' code stays as it was.
import { getStore } from '@netlify/blobs';

const isTeam = (k: string) => k === 'cfg/users' || k === 'meta/secret' || k === 'meta/teamv' || k.startsWith('lock/');
const isSeedAdmin = (u: any) => u && u.id === 'admin' && u.name === 'Admin' && u.mustChange;

export function teamStore(appName: string) {
  const app: any = getStore({ name: appName, consistency: 'strong' });
  const team: any = getStore({ name: 'yamie-team', consistency: 'strong' });
  const pick = (k: string) => (isTeam(k) ? team : app);
  const bumpTeam = () => team.set('meta/teamv', String(Date.now()));
  return {
    app, team,
    async get(k: string, o?: any) {
      if (k === 'meta/cfgv') {   // section settings version + staff list version
        const [a, t] = await Promise.all([app.get(k), team.get('meta/teamv')]);
        return a || t ? `${a || '0'}.${t || '0'}` : null;
      }
      return pick(k).get(k, o);
    },
    getWithMetadata(k: string, o?: any) { return pick(k).getWithMetadata(k, o); },
    async set(k: string, v: any, o?: any) { const r = await pick(k).set(k, v, o); if (k === 'cfg/users') await bumpTeam(); return r; },
    async setJSON(k: string, v: any, o?: any) { const r = await pick(k).setJSON(k, v, o); if (k === 'cfg/users') await bumpTeam(); return r; },
    delete(k: string) { return pick(k).delete(k); },
    list(o?: any) { return app.list(o); },
  };
}

/**
 * Store used by backup & restore. A backup also carries the staff list (cfg/users).
 * Restoring merges staff instead of replacing them, so backups from the old Order Desk and
 * Repair Desk can both be restored: staff already here (same id or same name) keep their PIN;
 * new names are added; the untouched first-start "Admin" is replaced by the backup's admin.
 */
export function backupStore(ts: any) {
  return {
    async list(o?: any) {
      const r = await ts.app.list(o);
      if (!o || !o.prefix) r.blobs = [...r.blobs, { key: 'cfg/users' }];
      return r;
    },
    get: (k: string, o?: any) => ts.get(k, o),
    getWithMetadata: (k: string, o?: any) => ts.getWithMetadata(k, o),
    async set(k: string, v: any, o?: any) {
      if (k !== 'cfg/users') return ts.set(k, v, o);
      let inc: any[] = [];
      try { inc = JSON.parse(Buffer.from(v).toString()).users || []; } catch (e) { return { modified: false }; }
      const cur: any = (await ts.team.get('cfg/users', { type: 'json' })) || { users: [] };
      let list: any[] = cur.users.filter((u: any) => !isSeedAdmin(u));
      for (const u of inc) {
        if (!u || !u.id || !u.name || !u.pinHash) continue;
        if (list.some((x) => x.id === u.id || String(x.name).trim().toLowerCase() === String(u.name).trim().toLowerCase())) continue;
        list.push(u);
      }
      if (!list.some((u) => u.role === 'admin' && u.active !== false)) list = cur.users;   // never lose the last admin
      return ts.setJSON('cfg/users', { users: list });
    },
    delete: (k: string) => (isTeam(k) ? Promise.resolve() : ts.delete(k)),
  };
}

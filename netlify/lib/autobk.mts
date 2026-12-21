// V1.11.11 Automatic nightly backup of the whole shared database (photos included) into a separate Blobs store.
// A snapshot only copies records that changed since the last one (by etag), so each night is quick and small.
//   o/<key>@<etag>   one copy of a record (data + metadata)
//   s/<day>          snapshot: { day, at, n, bytes, keys: [[key, objKey]] }
//   run              the snapshot in progress (continues on the next run if time runs out)
//   idx              { objKey: size } every copy kept
// Kept: the last 14 nights, plus the first snapshot of each of the last 6 months.
const KEEP_DAYS = 14, KEEP_MONTHS = 6
const okSrc = (k: string) => !!k && !k.startsWith("__bk/")

// "Backup day" in India time: a backup made between midnight and 6 am still belongs to the previous day
export function bkDay(now = Date.now()) {
  return new Date(now + 5.5 * 3600e3 - 6 * 3600e3).toISOString().slice(0, 10)
}

export async function autoStep(src: any, dst: any, opts: { budgetMs?: number; now?: number; force?: boolean } = {}) {
  const t0 = Date.now(), budget = opts.budgetMs ?? 8000, day = bkDay(opts.now)
  let run: any = await dst.get("run", { type: "json" })
  if (!(run && run.day === day) && !opts.force && (await dst.get("s/" + day, { type: "json" }))) return { done: true, day, already: true }
  if (!run || run.day !== day) {
    const { blobs } = await src.list()
    run = { day, at: Date.now(), list: blobs.filter((b: any) => okSrc(b.key)).map((b: any) => [b.key, b.etag || ""]), i: 0, keys: [], bytes: 0 }
  }
  const idx: Record<string, number> = ((await dst.get("idx", { type: "json" })) as any) || {}
  let copied = 0
  while (run.i < run.list.length && Date.now() - t0 < budget) {
    const [key, etag] = run.list[run.i]
    let ok = etag ? `o/${key}@${etag}` : ""
    if (!ok || !(ok in idx)) {
      const e = await src.getWithMetadata(key, { type: "arrayBuffer" })
      if (e === null) { run.i++; continue }           // deleted meanwhile
      const tag = e.etag || etag || "d" + day
      ok = `o/${key}@${tag}`
      if (!(ok in idx)) {
        const buf = new Uint8Array(e.data as ArrayBuffer)
        await dst.set(ok, buf, e.metadata && Object.keys(e.metadata).length ? { metadata: e.metadata } : undefined)
        idx[ok] = buf.length; copied++
      }
    }
    run.keys.push([key, ok]); run.bytes += idx[ok] || 0; run.i++
  }
  await dst.setJSON("idx", idx)
  if (run.i < run.list.length) { await dst.setJSON("run", run); return { done: false, day, i: run.i, n: run.list.length, copied } }
  const snap = { day, at: Date.now(), started: run.at, n: run.keys.length, bytes: run.bytes, keys: run.keys }
  await dst.setJSON("s/" + day, snap)
  await dst.delete("run")
  await prune(dst, idx)
  return { done: true, day, n: snap.n, copied }
}

async function prune(dst: any, idx: Record<string, number>) {
  const { blobs } = await dst.list({ prefix: "s/" })
  const days = blobs.map((b: any) => b.key.slice(2)).sort().reverse()
  const keep = new Set(days.slice(0, KEEP_DAYS))
  const months = new Map<string, string>()
  for (const d of [...days].reverse()) if (!months.has(d.slice(0, 7))) months.set(d.slice(0, 7), d)
  ;[...months.values()].sort().reverse().slice(0, KEEP_MONTHS).forEach((d) => keep.add(d))
  for (const d of days) if (!keep.has(d)) await dst.delete("s/" + d)
  // copies no kept snapshot uses any more
  const used = new Set<string>()
  for (const d of keep) { const s: any = await dst.get("s/" + d, { type: "json" }); for (const [, o] of s?.keys || []) used.add(o) }
  let gone = 0
  for (const o of Object.keys(idx)) if (!used.has(o)) { await dst.delete(o); delete idx[o]; gone++ }
  if (gone) await dst.setJSON("idx", idx)
}

// Calls from the app (admins): list snapshots, read one, back up now
export async function autoOp(src: any, dst: any, op: string, a: any) {
  if (op === "list") {
    const { blobs } = await dst.list({ prefix: "s/" })
    const snaps = []
    for (const b of blobs) { const s: any = await dst.get(b.key, { type: "json" }); if (s) snaps.push({ day: s.day, at: s.at, n: s.n, bytes: s.bytes }) }
    snaps.sort((x, y) => (x.day < y.day ? 1 : -1))
    const run: any = await dst.get("run", { type: "json" })
    return { snaps, run: run ? { day: run.day, i: run.i, n: run.list.length } : null, today: bkDay() }
  }
  const snap: any = a?.day ? await dst.get("s/" + String(a.day).slice(0, 10), { type: "json" }) : null
  if (op === "keys") { if (!snap) throw new Error("no_snapshot"); return { keys: snap.keys.map((x: any) => x[0]) } }
  if (op === "get") {
    if (!snap) throw new Error("no_snapshot")
    const hit = snap.keys.find((x: any) => x[0] === a.key)
    if (!hit) return { missing: true }
    const e = await dst.getWithMetadata(hit[1], { type: "arrayBuffer" })
    if (e === null) return { missing: true }
    const u = new Uint8Array(e.data as ArrayBuffer), off = Math.max(0, Math.floor(Number(a.off) || 0))
    return { total: u.length, b64: Buffer.from(u.subarray(off, off + 2_500_000)).toString("base64"), ...(off === 0 ? { meta: e.metadata || null } : {}) }
  }
  if (op === "now") return autoStep(src, dst, { budgetMs: 8000, force: !!a?.force })
  throw new Error("bad_op")
}

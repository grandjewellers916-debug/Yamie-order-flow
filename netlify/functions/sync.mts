import { getStore } from "@netlify/blobs"
import { backupOp } from "../lib/backup.mts"
import { autoOp } from "../lib/autobk.mts"
import type { Config } from "@netlify/functions"

// Shared database for all Yamie Price Check phones (Android app, iPhone home-screen app).
// Every call needs the shop key (env SHOP_KEY). Stock, settings and user changes need an admin login (x-user + x-pin).
// Stored in one site-wide Blobs store: meta, stock, rates, settings, users, auth (legacy admin PIN).

const APP_ORIGINS = ["https://appassets.androidplatform.net", "https://yamie-price-check.netlify.app"]
const STOCK_FIELDS = ["key", "barcode", "item", "category", "carat", "gw", "nw", "sw", "dw", "dq", "sa", "serial", "label", "location", "pcs", "sq", "supplier", "mk", "mkType", "huid", "huidNo", "cw", "stoneName", "saDia", "saClr", "labelDate", "size", "model", "nlc", "fva", "fvaMan", "mkMan", "imp", "pname", "design", "scol", "mcol", "stype", "jw", "at"]
const RATE_KEYS = ["22k", "18k", "14k", "9k", "platinum", "silver"]

type Meta = { stock: number; rates: number; settings: number; users: number; quotes: number; leads?: number; imgs: number; count: number; history: any[] }

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin") || ""
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type,x-shop-key,x-admin-pin,x-user,x-pin",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
    "Cache-Control": "no-store",
  }
  // Any web address may call (the web version on a computer, a downloaded copy, a custom domain, deploy links):
  // the data is guarded by the shop key and user PINs in headers, never by cookies, so the caller's origin adds nothing
  h["Access-Control-Allow-Origin"] = APP_ORIGINS.includes(o) || o ? o : "*"
  return h
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "content-type": "application/json" } })

// V1.9.35 customer page look (per shop): background, gold rates strip, headings and offer badges
const CP_BG = ["silk", "velvet", "blush", "plain", "custom"], CP_COL = ["maroon", "gold", "green", "rose", "navy", "black"]
function cleanCp(v: any) {
  const o = v && typeof v === "object" ? v : {}
  const s = (x: any, n: number) => String(x ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n)
  return {
    bg: CP_BG.includes(o.bg) ? o.bg : "silk", bgv: Number(o.bgv) || 0, hasD: !!o.hasD, hasM: !!o.hasM,
    rates: o.rates !== false, rk: (Array.isArray(o.rk) ? o.rk : ["r22", "r18", "r14", "r9"]).filter((x: any) => ["r22", "r18", "r14", "r9", "platinum", "silver"].includes(x)).slice(0, 6),
    tag: s(o.tag ?? "Everyday fine jewellery", 50), head: s(o.head ?? "Your Curated Jewellery Edit", 70), sub: s(o.sub ?? "Handpicked designs, selected just for you", 100),
    cta: s(o.cta ?? "To purchase, call / chat with us", 60),
    offers: (Array.isArray(o.offers) ? o.offers : []).slice(0, 20).map((x: any) => ({
      id: s(x?.id, 20) || Math.random().toString(36).slice(2, 9), t: s(x?.t, 32), c: CP_COL.includes(x?.c) ? x.c : "maroon", on: x?.on !== false,
      to: ["all", "type", "labels"].includes(x?.to) ? x.to : "all", v: (Array.isArray(x?.v) ? x.v : []).map((y: any) => s(y, 60)).filter(Boolean).slice(0, 200),
      till: /^\d{4}-\d{2}-\d{2}$/.test(String(x?.till || "")) ? String(x.till) : "",
    })).filter((x: any) => x.t),
    // V1.9.40 more WhatsApp / call numbers on the customer page (name + number)
    contacts: (Array.isArray(o.contacts) ? o.contacts : []).slice(0, 8).map((x: any) => ({ n: s(x?.n, 40), ph: String(x?.ph ?? "").replace(/[^\d+]/g, "").slice(0, 16) })).filter((x: any) => x.ph.replace(/\D/g, "").length >= 10),
    // V1.9.36 web-only prices: extra savings for customers who enquire through a link
    wtxt: s(o.wtxt ?? "Web-exclusive prices — extra savings when you enquire from this page", 100),
    wp: (Array.isArray(o.wp) ? o.wp : []).slice(0, 20).map((x: any) => ({
      id: s(x?.id, 20) || Math.random().toString(36).slice(2, 9), t: s(x?.t, 32), on: x?.on !== false,
      k: ["lpct", "fpct", "mpct", "flat"].includes(x?.k) ? x.k : "lpct", v: Math.max(0, Math.min(x?.k === "flat" ? 10_000_000 : 90, Number(x?.v) || 0)),
      to: ["all", "type", "labels"].includes(x?.to) ? x.to : "all", vs: (Array.isArray(x?.vs) ? x.vs : []).map((y: any) => s(y, 60)).filter(Boolean).slice(0, 200),
      till: /^\d{4}-\d{2}-\d{2}$/.test(String(x?.till || "")) ? String(x.till) : "",
    })).filter((x: any) => x.v > 0),
  }
}
function cpMatch(o: any, x: any, vals: string[]) {
  const low = (v: any) => String(v || "").toLowerCase()
  return o.to === "all" || (o.to === "labels" ? vals.map((y) => y.toUpperCase()).includes(x.k) : vals.some((y) => [low(x.c), low(x.it)].includes(low(y))))
}
// the best web-only price for one design: only counts when it is lower than the price the page would show anyway
function cpWeb(cp: any, x: any) {
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)
  let best = 0, name = ""
  for (const o of cp?.wp || []) {
    if (!o.on || (o.till && o.till < today) || !cpMatch(o, x, o.vs)) continue
    const P = Number(x.p) || 0, F = Number(x.f) || 0, M = Number(x.m) || 0
    let w = 0
    if (o.k === "lpct" && P) w = P * (1 - o.v / 100)
    else if (o.k === "fpct" && (F || P)) w = (F || P) * (1 - o.v / 100)
    else if (o.k === "mpct" && P && M) w = P - M * o.v / 100
    else if (o.k === "flat" && (F || P)) w = (F || P) - o.v
    if (!w) continue
    w = Math.round(w / 10) * 10
    const ref = F || P
    if (w > 0 && w < ref && (!best || w < best)) { best = w; name = o.t }
  }
  return best ? { w: best, wn: name } : {}
}
function cpBadges(cp: any, x: any) {
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)
  const low = (v: any) => String(v || "").toLowerCase()
  return (cp?.offers || []).filter((o: any) => o.on && (!o.till || o.till >= today) && (o.to === "all" || (o.to === "labels" ? o.v.map((y: string) => y.toUpperCase()).includes(x.k) : o.v.some((y: string) => [low(x.c), low(x.it)].includes(low(y)))))).slice(0, 2).map((o: any) => ({ t: o.t, c: o.c }))
}

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("")
}
async function pbkdf(pin: string, saltHex: string) {
  const salt = new Uint8Array((saltHex.match(/../g) || []).map((h) => parseInt(h, 16)))
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 60000, hash: "SHA-256" }, key, 256)
  return [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, "0")).join("")
}
// Item codes: { "BGL": "Bangle", ... } — 2–5 letter prefixes, short names; null keeps the app's starting list
function cleanCats(c: any): Record<string, string> | null {
  if (!c || typeof c !== "object" || Array.isArray(c)) return null
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(c).slice(0, 100)) {
    const key = String(k).toUpperCase()
    if (/^[A-Z]{2,5}$/.test(key) && typeof v === "string" && v.trim()) out[key] = v.trim().slice(0, 40)
  }
  return Object.keys(out).length ? out : null
}
const cleanStr = (v: unknown, n = 120) => (v == null ? "" : String(v).slice(0, n))
const cleanNum = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
function cleanRow(r: any) {
  if (!r || typeof r.key !== "string" || !r.key) return null
  const o: any = {}
  for (const f of STOCK_FIELDS) {
    if (["gw", "nw", "sw", "cw", "dw", "dq", "sa", "saDia", "saClr", "pcs", "sq", "huid", "nlc", "at"].includes(f)) o[f] = cleanNum(r[f])
    else o[f] = cleanStr(r[f])
  }
  o.key = o.key.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40)
  return o.key ? o : null
}
// Permissions an admin can give to a role (admin always has all)
const PERMS = ["pcat", "newArr", "preDay", "rateEdit", "coins", "coinSet", "plists", "stReport", "shopTab", "webLinks", "webApp", "qPrint", "shareStatus", "quotesList", "qsCust", "qsSale", "qsItems", "qsUrd", "qsSr", "qsAdv", "qsSum", "qsClose", "qsWa", "suppliers", "search", "stFilters", "stRanges", "stSelect", "stExport", "shareItems", "shareAllPh", "sharePdf", "shareUser", "shareFv", "shareCost", "stock", "stockdel", "rates", "mkEdit", "mkDisc", "closeSale", "cancelQuote", "reopen", "delQuote", "images", "imgDel", "imgBulk", "stockList", "share", "addDisc", "round", "reports", "fva", "stockEdit", "stockAdd", "stockBulk", "approve", "leads", "textSize", "imgShow", "ratesShown", "charges", "mkHelper", "itemCodes", "pdRows", "pdHidden", "courier", "addrDel", "courierSet", "sync", "roles", "users", "settings"]
const SETTINGS_PERMS = ["webLinks", "suppliers", "imgShow", "ratesShown", "charges", "mkHelper", "itemCodes", "pdRows"]
const DEFAULT_ROLES = [
  { id: "manager", name: "Manager", perms: ["newArr", "rates", "mkEdit", "mkDisc", "closeSale", "cancelQuote", "reopen", "images", "imgDel", "imgBulk", "stockList", "approve", "leads", "share", "pdHidden", "addDisc", "round", "reports", "fva", "stockEdit", "stockAdd", "stockBulk", "suppliers", "quotesList", "qsCust", "qsSale", "qsItems", "qsUrd", "qsSr", "qsAdv", "qsSum", "qsClose", "qsWa", "search", "stFilters", "stRanges", "stSelect", "stExport", "shareItems", "shareAllPh", "sharePdf", "shareUser", "shareFv", "shareCost", "webApp", "qPrint", "shareStatus", "shopTab", "webLinks", "courier", "addrDel"] },
  { id: "staff", name: "Staff", perms: ["rates", "closeSale", "cancelQuote", "share", "fva", "stockList", "quotesList", "qsCust", "qsSale", "qsItems", "qsUrd", "qsSr", "qsAdv", "qsSum", "qsClose", "qsWa", "search", "stFilters", "stRanges", "stSelect", "shareItems", "shareAllPh", "sharePdf", "shareUser", "shareFv", "qPrint", "shareStatus", "shopTab", "courier"] },
]
// A quote as the app keeps it, minus anything large (photos stay on the phone that took them)
function cleanQuote(q: any) {
  if (!q || typeof q !== "object" || typeof q.id !== "string" || !q.id) return null
  const out = JSON.parse(JSON.stringify(q, (k, v) => (k === "photos" || k === "thumbs" ? undefined : v)))
  out.id = cleanStr(out.id, 24)
  const PROV = /^(P-[A-Z0-9]{1,8}-\d{1,6}|[A-Z0-9]{1,3}\/\d{2}\/\d{3,6})$/
  out.no = /^(QT|ON|SW)-\d{1,9}$/.test(out.no || "") || PROV.test(out.no || "") ? out.no : ""
  out.pno = PROV.test(out.pno || "") ? out.pno : ""
  out.byId = cleanStr(out.byId, 40)
  out.updated = cleanNum(out.updated) || Date.now()
  if (JSON.stringify(out).length > 120000) return null
  return out
}
function cleanRates(r: any) {
  const o: Record<string, number> = {}
  for (const k of RATE_KEYS) {
    const v = Number(r?.[k])
    if (Number.isFinite(v) && v > 0 && v < 1e7) o[k] = v
  }
  return o
}

// V1.9.17 courier labels: one shared address book for every phone (key = mobile | PIN | first address line)
const ADDR_FIELDS = ["name", "phone", "phone2", "line1", "line2", "landmark", "pin", "city", "district", "state", "courier"]
const addrPhone = (p: unknown) => { const d = String(p ?? "").replace(/\D/g, ""); return d.length > 10 ? d.slice(-10) : d }
const addrKey = (r: any) => addrPhone(r?.phone) + "|" + String(r?.pin ?? "").replace(/\D/g, "").slice(0, 6) + "|" + String(r?.line1 ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120)
function cleanAddr(r: any) {
  if (!r || typeof r !== "object") return null
  const o: any = {}
  for (const f of ADDR_FIELDS) o[f] = cleanStr(r[f], f === "line1" || f === "line2" || f === "landmark" ? 160 : 60).trim()
  if (!o.name || addrPhone(o.phone).length !== 10 || !/^[1-9]\d{5}$/.test(o.pin) || !o.line1) return null
  o.t = cleanNum(r.t) || Date.now(); o.by = cleanStr(r.by, 40); o.n = Math.max(0, Math.min(99999, cleanNum(r.n) || 0))
  return o
}
const ADDR_MAX = 20000

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) })
  const shopKey = Netlify.env.get("SHOP_KEY")
  if (!shopKey) return json(req, { error: "not_configured" }, 503)
  const op = new URL(req.url).searchParams.get("op") || ""
  const st = getStore({ name: "yamie-price-check", consistency: "strong" })
  // V1.9.32 customer collection links: read-only, no shop key, only the items in that link and only until it expires
  // V1.9.35 the shop's own background picture for the customer page (public, like the logo)
  if (req.method === "GET" && op === "cpbgimg") {
    const sp = new URL(req.url).searchParams, b = sp.get("b") === "grand" ? "grand" : "yamie", sl = sp.get("s") === "m" ? "m" : "d"
    const d = (await st.get(`cpbg/${b}/${sl}`)) as string | null
    const m = d ? /^data:(image\/(?:jpeg|png|webp));base64,(.*)$/s.exec(d) : null
    if (!m) return new Response("no", { status: 404, headers: { "access-control-allow-origin": "*" } })
    return new Response(Buffer.from(m[2], "base64"), { status: 200, headers: { "content-type": m[1], "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" } })
  }
  if (req.method === "GET" && (op === "col" || op === "colimg")) {
    const sp = new URL(req.url).searchParams, id = String(sp.get("id") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 32)
    const c: any = id ? await st.get("col/" + id, { type: "json" }) : null
    if (!c) return json(req, { error: "not_found" }, 404)
    if (c.exp && c.exp < Date.now()) return json(req, { error: "expired", title: c.title || "", exp: c.exp }, 410)
    if (op === "col") {
      const views = (Number(c.views) || 0) + 1; c.views = views; c.seen = Date.now(); await st.setJSON("col/" + id, c)
      // V1.9.33 price mode: both | label | fair | none (the shop can change it while the link is live)
      const pm = c.pm || "both", sl = pm === "both" || pm === "label", sf = pm === "both" || pm === "fair"
      const set: any = (await st.get("settings", { type: "json" })) || {}, cp = cleanCp(set?.cpage?.[c.brand === "grand" ? "grand" : "yamie"])
      const { offers, wp, ...look } = cp
      return json(req, { title: c.title, note: c.note, shop: c.shop, wa: c.wa, by: c.byName, exp: c.exp, at: c.at, priced: c.priced || c.at, pm, brand: c.brand || "yamie", cp: look, items: (c.items || []).map((x: any) => {
        const web: any = pm === "none" || x.so ? {} : cpWeb(cp, x), { m, ...pub } = x
        return { ...pub, p: sl ? x.p : 0, f: sf ? x.f : 0, b: cpBadges(cp, x), ...web }
      }) })
    }
    const k = String(sp.get("k") || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), i = Math.max(1, Math.min(IMG_MAX, Number(sp.get("i")) || 1))
    if (!(c.items || []).some((x: any) => x.k === k)) return new Response("no", { status: 404 })
    let d = (await st.get(imgPath(k, i))) as string | null
    if (!d && k.endsWith(GSUF) && linkRole() === "child") { try { d = (await parentCall("lk_img&k=" + k.slice(0, -GSUF.length) + "&i=" + i, undefined, 15000)).img || null } catch {} }
    const m = d ? /^data:(image\/(?:jpeg|png|webp));base64,(.*)$/s.exec(d) : null
    if (!m) return new Response("no", { status: 404, headers: { "access-control-allow-origin": "*" } })
    return new Response(Buffer.from(m[2], "base64"), { status: 200, headers: { "content-type": m[1], "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } })
  }
  // V1.10.16 the child shop's server (Yamie) reads the picked catalogue of this parent shop (Grand) with the shared link key
  const linkOk = op.startsWith("lk_") && linkRole() === "parent" && (req.headers.get("x-link-key") || "") === linkKey()
  if (op.startsWith("lk_") && !linkOk) return json(req, { error: "bad_link" }, 401)
  if (!linkOk && req.headers.get("x-shop-key") !== shopKey) return json(req, { error: "bad_key" }, 401)
  const meta: Meta = { stock: 0, rates: 0, settings: 0, users: 0, quotes: 0, imgs: 0, count: 0, history: [], ...((await st.get("meta", { type: "json" })) || {}) }
  const saveMeta = () => st.setJSON("meta", meta)

  const users: any[] = ((await st.get("users", { type: "json" })) as any[]) || []
  const legacyOk = async (pin: string) => {
    if (!pin) return false
    const auth: any = await st.get("auth", { type: "json" })
    if (auth?.hash) return (await sha("yamie-pc:" + pin)) === auth.hash
    return pin === (Netlify.env.get("ADMIN_PIN") || "")
  }
  const verifyUser = async (username: string, pin: string) => {
    const un = String(username || "").trim().toLowerCase()
    const u = users.find((x) => x.username === un && x.active !== false)
    if (!u || !u.salt || !u.hash || !pin) return null
    return (await pbkdf(pin, u.salt)) === u.hash ? u : null
  }
  // Roles: admin has every permission; other roles carry a list set by an admin (Admin settings → Roles)
  const roles: any[] = ((await st.get("roles", { type: "json" })) as any[]) || DEFAULT_ROLES
  // v1.7.1: roles that could give making discounts also approve quotes and share leads (once)
  if (!(meta as any).v171) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("mkDisc")) for (const p of ["approve", "leads"]) if (!r.perms.includes(p)) { r.perms.push(p); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v171 = 1; await saveMeta()
  }
  // WhatsApp sharing became a permission: every existing role keeps it once (admins can then remove it)
  if (!(meta as any).v173) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms) && !r.perms.includes("share")) { r.perms.push("share"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v173 = 1; await saveMeta()
  }
  // Hidden details (NLC, FVA…): roles that give making discounts can see them (once)
  if (!(meta as any).v175) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("mkDisc") && !r.perms.includes("pdHidden")) { r.perms.push("pdHidden"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v175 = 1; await saveMeta()
  }
  // Additional (flat) discount became a permission: roles that give making discounts keep it (once)
  if (!(meta as any).v178) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("mkDisc") && !r.perms.includes("addDisc")) { r.perms.push("addDisc"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v178 = 1; await saveMeta()
  }
  // Round final amount down to ₹100 became a permission: roles that give making discounts keep it (once)
  if (!(meta as any).v1763) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("mkDisc") && !r.perms.includes("round")) { r.perms.push("round"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1763 = 1; await saveMeta()
  }
  // Reports: roles that give making discounts (managers) can see them (once)
  // v1.8.6: search and sharing functions became permissions; existing roles keep what they could do (once)
  // v1.8.14: quote page steps and the quotations tab became permissions; every role keeps them (once)
  // v1.8.15: print, status card for every role; the web version only for roles that manage (users / stock edit / reports) (once)
  // v1.8.24: the product details report for every role that can search (once)
  if (!(meta as any).v1824) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms)) {
      if (r.perms.includes("search") && !r.perms.includes("stReport")) { r.perms.push("stReport"); ch = true }
    }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1824 = 1; await saveMeta()
  }
  if (!(meta as any).v1821) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms)) {
      if (!r.perms.includes("shopTab")) { r.perms.push("shopTab"); ch = true }
      if (["users", "stockEdit"].some(p => r.perms.includes(p)) && !r.perms.includes("webLinks")) { r.perms.push("webLinks"); ch = true }
    }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1821 = 1; await saveMeta()
  }
  if (!(meta as any).v1815) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms)) {
      for (const p of ["qPrint", "shareStatus"]) if (!r.perms.includes(p)) { r.perms.push(p); ch = true }
      if (["users", "stockEdit", "reports"].some(p => r.perms.includes(p)) && !r.perms.includes("webApp")) { r.perms.push("webApp"); ch = true }
    }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1815 = 1; await saveMeta()
  }
  if (!(meta as any).v1814) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms)) for (const p of ["quotesList", "qsCust", "qsSale", "qsItems", "qsUrd", "qsSr", "qsAdv", "qsSum", "qsClose", "qsWa"]) if (!r.perms.includes(p)) { r.perms.push(p); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1814 = 1; await saveMeta()
  }
  if (!(meta as any).v1812) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms) && r.perms.includes("stockEdit") && !r.perms.includes("suppliers")) { r.perms.push("suppliers"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1812 = 1; await saveMeta()
  }
  if (!(meta as any).v186) {
    let ch = false
    const add = (r: any, p: string) => { if (!r.perms.includes(p)) { r.perms.push(p); ch = true } }
    for (const r of roles) {
      if (!Array.isArray(r?.perms)) continue
      ;["search", "stFilters", "stRanges"].forEach((p) => add(r, p))
      if (r.perms.includes("share")) ["stSelect", "shareItems", "shareAllPh", "sharePdf", "shareUser", "shareFv"].forEach((p) => add(r, p))
      if (r.perms.includes("pdHidden")) add(r, "shareCost")
      if (r.perms.includes("reports")) add(r, "stExport")
    }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v186 = 1; await saveMeta()
  }
  if (!(meta as any).v1766) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("mkDisc") && !r.perms.includes("reports")) { r.perms.push("reports"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1766 = 1; await saveMeta()
  }
  // Fair Value became a permission: every existing role keeps it once (admins can then remove it)
  if (!(meta as any).v1768) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms) && !r.perms.includes("fva")) { r.perms.push("fva"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1768 = 1; await saveMeta()
  }
  // Stock item edits / new items: roles that give making discounts (managers) can do it (once)
  if (!(meta as any).v1771) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("mkDisc") && !r.perms.includes("stockEdit")) { r.perms.push("stockEdit"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1771 = 1; await saveMeta()
  }
  // Sold register (V1.7.83): fill it once from the sales already closed
  if (!(meta as any).v1783) {
    try {
      const K = (v: any) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      const reg: any = ((await st.get("sold", { type: "json" })) as any) || {}
      const list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      let n = 0
      for (const q of list) if (q?.status === "closed") for (const it of q.items || []) { const k = K(it?.sku); if (k && !reg[k]) { reg[k] = { at: q.closedAt || q.updated || 0, no: q.no || "", inv: q.invoice || "", by: q.closedBy || "" }; n++ } }
      if (n) { await st.setJSON("sold", reg); (meta as any).sold = Date.now() }
    } catch {}
    ;(meta as any).v1783 = 1; await saveMeta()
  }
  // V1.8.2 photo permissions and the stock list in the app: roles that add photos can also delete / bulk upload; every role keeps the stock list (once)
  if (!(meta as any).v182) {
    let ch = false
    for (const r of roles) {
      if (!Array.isArray(r?.perms)) continue
      if (r.perms.includes("images")) for (const k of ["imgDel", "imgBulk"]) if (!r.perms.includes(k)) { r.perms.push(k); ch = true }
      if (!r.perms.includes("stockList")) { r.perms.push("stockList"); ch = true }
    }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v182 = 1; await saveMeta()
  }
  // V1.10.10 new permission "Publish new arrivals": the Manager role gets it (once)
  if (!(meta as any).v11010) {
    let ch = false
    for (const r of roles) if (r?.id === "manager" && Array.isArray(r.perms) && !r.perms.includes("newArr")) { r.perms.push("newArr"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v11010 = 1; await saveMeta()
  }
  // Adding new items became its own permission: roles that edit stock items keep it (once)
  if (!(meta as any).v1772) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("stockEdit") && !r.perms.includes("stockAdd")) { r.perms.push("stockAdd"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1772 = 1; await saveMeta()
  }
  // Bulk update became its own permission: roles that edit stock items keep it (once)
  if (!(meta as any).v1775) {
    let ch = false
    for (const r of roles) if (r?.perms?.includes("stockEdit") && !r.perms.includes("stockBulk")) { r.perms.push("stockBulk"); ch = true }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1775 = 1; await saveMeta()
  }
  // V1.9.17 courier labels: every role can print labels; roles that give making discounts can also delete saved addresses (once)
  if (!(meta as any).v1917) {
    let ch = false
    for (const r of roles) if (Array.isArray(r?.perms)) {
      if (!r.perms.includes("courier")) { r.perms.push("courier"); ch = true }
      if (r.perms.includes("mkDisc") && !r.perms.includes("addrDel")) { r.perms.push("addrDel"); ch = true }
    }
    if (ch && (await st.get("roles"))) { await st.setJSON("roles", roles); meta.users = Date.now() }
    ;(meta as any).v1917 = 1; await saveMeta()
  }
  const roleHas = (role: string, perm: string) => {
    if (role === "admin") return true
    if (perm === "delQuote" || perm === "stock" || perm === "theme" || perm === "footer" || perm === "apprSet" || perm === "special" || perm === "promos" || perm === "rules") return false   // stock data and theme: admins only
    const ps: string[] = roles.find((r) => r.id === role)?.perms || []
    return ps.includes(perm) || (ps.includes("settings") && [...SETTINGS_PERMS, "textSize"].includes(perm)) || (perm === "roles" && ps.includes("users"))
  }
  // Permission check: a logged-in user whose role has the permission, or (before any users exist) the legacy admin PIN
  const permOk = async (perm: string) => {
    const un = req.headers.get("x-user") || "", p = req.headers.get("x-pin") || ""
    if (un) {
      const u = await verifyUser(un, p)
      if (u) return roleHas(u.role, perm)
      if (!users.some((x) => x.role === "admin") && un.toLowerCase() === "admin") return legacyOk(p)
      return false
    }
    if (!users.length) return legacyOk(req.headers.get("x-admin-pin") || "")
    return false
  }
  const adminOk = () => permOk("users")
  // Which permissions the caller has (for settings and users, where each part has its own permission)
  const callerRole = async () => {
    const un = req.headers.get("x-user") || "", p = req.headers.get("x-pin") || ""
    if (un) { const u = await verifyUser(un, p); if (u) return u.role; if (!users.some((x) => x.role === "admin") && un.toLowerCase() === "admin" && (await legacyOk(p))) return "admin"; return "" }
    if (!users.length && (await legacyOk(req.headers.get("x-admin-pin") || ""))) return "admin"
    return ""
  }
  const publicUser = (u: any, withHash: boolean) => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active !== false, seeAll: !!u.seeAll, ...(withHash ? { salt: u.salt, hash: u.hash } : {}) })

  try {
    if (req.method === "GET") {
      if (op.startsWith("lk_")) {
        const pk = await ownPcat(st), stock: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
        const idx: any = (await st.get("imgidx", { type: "json" })) || {}, cnt: any = (await st.get("imgn", { type: "json" })) || {}
        if (op === "lk_cat") {
          const rows = stock.filter((r) => pk[r.key]), oi: any = {}, on: any = {}
          for (const r of rows) { if (idx[r.key]) oi[r.key] = idx[r.key]; if (cnt[r.key]) on[r.key] = cnt[r.key] }
          return json(req, { rows: rows.map((r) => ({ ...r, pAt: pk[r.key].at || 0 })), idx: oi, n: on })
        }
        if (op === "lk_stock") return json(req, { rows: stock.map((r) => ({ key: r.key, barcode: r.barcode, item: r.item, category: r.category, carat: r.carat, gw: r.gw, nw: r.nw, pname: r.pname, label: r.label, sa: r.sa, mk: r.mk, mkType: r.mkType })), img: Object.keys(idx), keys: Object.keys(pk) })
        if (op === "lk_img") {
          const sp = new URL(req.url).searchParams, k = cleanStr(sp.get("k"), 40).toUpperCase().replace(/[^A-Z0-9]/g, ""), i = Math.max(1, Math.min(IMG_MAX, Number(sp.get("i")) || 1))
          return json(req, { img: k && pk[k] ? (await st.get(imgPath(k, i))) || null : null, i })
        }
        return json(req, { error: "bad_op" }, 400)
      }
      if (op === "pcat") {
        const role = linkRole()
        if (role === "parent") { const pk = await ownPcat(st); return json(req, { role, keys: Object.keys(pk), at: (meta as any).pcat || 0 }) }
        if (role === "child") { const pc = await pcache(st); return json(req, { role, keys: pc.rows.map((r: any) => r.key), at: pc.at, v: pc.v, err: pc.err || "" }) }
        return json(req, { role: "" })
      }
      if (op === "pstock") {
        if (linkRole() !== "child") return json(req, { error: "not_linked" }, 400)
        if (!(await permOk("pcat"))) return json(req, { error: "bad_pin" }, 403)
        try { return json(req, await parentCall("lk_stock", undefined, 25000)) } catch (e: any) { return json(req, { error: "parent: " + (e?.message || e) }, 502) }
      }
      const PC = linkRole() === "child" ? await pcache(st) : null, GV = (meta as any).gown || 0
      const stV = Math.max(meta.stock || 0, PC?.v || 0, GV)
      if (op === "meta") return json(req, PC || GV ? { ...meta, stock: stV, imgs: Math.max(meta.imgs || 0, PC?.iv || 0), count: (meta.count || 0) + (PC?.rows.length || 0) + ((meta as any).gownN || 0) } : meta)
      if (op === "stock") {
        // V1.10.17 the shop's own Grand catalogue (product details only, not stock) comes with the stock list
        const own: any[] = GV ? (((await st.get("gown", { type: "json" })) as any[]) || []) : [], ok = new Set(own.map((r) => r.key))
        return json(req, { v: stV, rows: [...(((await st.get("stock", { type: "json" })) as any[]) || []), ...own, ...(PC?.rows || []).filter((r: any) => !ok.has(r.key))], history: meta.history })
      }
      if (op === "rates") return json(req, { v: meta.rates, log: (await st.get("rates", { type: "json" })) || [] })
      // V1.8.31 gold coin prices: Bhima benchmark entries (history) and the admin's margin / disclaimers
      if (op === "coins") return json(req, { v: (meta as any).coins || 0, log: (await st.get("coins", { type: "json" })) || [], set: (await st.get("coinset", { type: "json" })) || null })
      if (op === "settings") return json(req, { v: meta.settings, settings: (await st.get("settings", { type: "json" })) || null })
      // V1.9.46 staff incentive rules: admins only
      if (op === "incent") { if ((await callerRole()) !== "admin") return json(req, { error: "bad_pin" }, 403); return json(req, { rules: (await st.get("incent", { type: "json" })) || null }) }
      if (op === "ilists") return json(req, { lists: (await st.get("ilists", { type: "json" })) || [] })
      // V1.10.10 new arrivals published by management
      if (op === "arrivals") return json(req, { v: (meta as any).arrivals || 0, drops: (await st.get("arrivals", { type: "json" })) || [] })
      if (op === "colget") {   // V1.9.64 one live customer link in full, to edit it
        const c: any = await st.get("col/" + cleanStr(new URL(req.url).searchParams.get("id"), 32), { type: "json" })
        if (!c) return json(req, { error: "not_found" }, 404)   // V1.9.73 expired links can be opened to renew
        return json(req, { col: c })
      }
      if (op === "cols") {   // V1.9.32 the shop's live customer links, with how often each was opened
        const idx: any[] = ((await st.get("cols", { type: "json" })) as any[]) || []
        const live = idx.filter((x) => x.exp > Date.now())
        const out = await Promise.all(live.map(async (x) => { const c: any = await st.get("col/" + x.id, { type: "json" }); return c ? { ...x, views: c.views || 0, seen: c.seen || 0 } : null }))
        const res: any = { cols: out.filter(Boolean).map((x: any) => ({ ...x, pm: x.pm || "both" })) }
        if (new URL(req.url).searchParams.get("all")) {
          // V1.9.73 expired links too (also ones dropped from the index), so they can be renewed or deleted
          const liveIds = new Set(live.map((x) => x.id)), keys = new Set<string>(idx.filter((x) => !liveIds.has(x.id)).map((x) => "col/" + x.id))
          try { const l: any = await st.list({ prefix: "col/" }); for (const b of l.blobs || []) if (/^col\/[a-z0-9]+$/.test(b.key) && !liveIds.has(b.key.slice(4))) keys.add(b.key) } catch (e) {}
          const old = (await Promise.all([...keys].slice(0, 400).map(async (k) => { const c: any = await st.get(k, { type: "json" }); return c && c.exp <= Date.now() ? { id: c.id || k.slice(4), title: c.title, n: (c.items || []).length, byName: c.byName || "", at: c.at, exp: c.exp, views: c.views || 0, pm: c.pm || "both" } : null }))).filter(Boolean)
          res.old = old.sort((a: any, b: any) => b.exp - a.exp)
        }
        return json(req, res)
      }
      // V1.9.22 which rate-publishing links are set up (yes/no only, never the values)
      if (op === "pubcheck") return json(req, { kiosk: !!process.env.KIOSK_RATES_PIN, shopify: !!(process.env.SHOPIFY_STORE_DOMAIN && (process.env.SHOPIFY_ADMIN_TOKEN || (process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET))) })
      if (op === "users") {
        // Staff PIN hashes go to every phone for offline login; admin hashes only to admins
        const isAdm = await adminOk()
        return json(req, { v: meta.users, users: users.map((u) => publicUser(u, isAdm || u.role !== "admin")), roles })
      }
      // Product photos: one small JPEG per label, plus an index of which labels have one
      // V1.8.2 several photos per label: photo 1 is img/K, more are img/K/2, img/K/3 …; "imgn" counts them (labels with 2 or more)
      if (op === "kccat") {
        // V1.11.2 KLARO Catalogue: the photo chosen for each category tile, shared by every phone and computer
        return json(req, { pics: ((await st.get("kccat", { type: "json" })) as any) || {}, cfg: ((await st.get("kccfg", { type: "json" })) as any) || null })
      }
      if (op === "dayrep") {
        // V1.11.27 daily report: one saved report per day (figures, notes, edit history)
        const day = String(new URL(req.url).searchParams.get("day") || "").slice(0, 10)
        if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) return json(req, { day, doc: ((await st.get("dayrep/" + day, { type: "json" })) as any) || null })
        return json(req, { list: ((await st.get("dayreps", { type: "json" })) as any[]) || [] })
      }
      if (op === "kcgrp") {
        // V1.11.23 same-design groups: several labels shown as one product with N pieces
        return json(req, ((await st.get("kcgrp", { type: "json" })) as any) || { on: true, groups: [] })
      }
      if (op === "bkdocs") {
        // V1.10.19 bulk update documents: list without the undo snapshots; one document in full with &id=
        const all: any[] = ((await st.get("bkdocs", { type: "json" })) as any[]) || [], id = new URL(req.url).searchParams.get("id")
        if (id) { const d = all.find((x) => x.id === id); return d ? json(req, { doc: d }) : json(req, { error: "not_found" }, 404) }
        return json(req, { docs: all.map(({ prev, pdPrev, form, pnPrev, pnSet, ...x }) => ({ ...x, keys: undefined, n: (x.keys || []).length })) })
      }
      if (op === "imgidx") return json(req, { v: Math.max(meta.imgs || 0, PC?.iv || 0), ...withP(PC, (await st.get("imgidx", { type: "json" })) || {}, (await st.get("imgn", { type: "json" })) || {}) })
      if (op === "img") {
        const sp = new URL(req.url).searchParams
        const k = cleanStr(sp.get("k"), 40).toUpperCase().replace(/[^A-Z0-9]/g, ""), i = Math.max(1, Math.min(IMG_MAX, Number(sp.get("i")) || 1))
        if (PC && k.endsWith(GSUF) && PC.idx[k]) { try { const j = await parentCall("lk_img&k=" + k.slice(0, -GSUF.length) + "&i=" + i, undefined, 15000); return json(req, { img: j.img || null, i }) } catch { return json(req, { img: null, i }) } }
        return json(req, { img: k ? (await st.get(imgPath(k, i))) || null : null, i })
      }
      if (op === "quotes") return json(req, { v: meta.quotes, quotes: (await st.get("quotes", { type: "json" })) || [] })
      if (op === "addrs") return json(req, { v: (meta as any).addrs || 0, list: (await st.get("addrs", { type: "json" })) || [], set: (await st.get("courierset", { type: "json" })) || null })
      if (op === "leads") return json(req, { v: meta.leads || 0, leads: (await st.get("leads", { type: "json" })) || [] })
      // V1.10.27 once (on any read): a saved design list gets the new Pendants and Pendant & earring sets groups (before Others)
      if (!(meta as any).v11027) {
        const lists: any = ((await st.get("plists", { type: "json" })) as any) || null
        if (lists && Array.isArray(lists.jt)) {
          const add: any[] = [["Pendants", ["Solitaire Pendant", "Halo Pendant", "Cluster Pendant", "Heart Pendant", "Initial Pendant", "Floral Pendant", "Drop Pendant", "Charm Pendant", "Bar Pendant", "Locket", "Religious Pendant", "Kids Pendant"]], ["Pendant & earring sets", ["Solitaire Pendant Set", "Halo Pendant Set", "Cluster Pendant Set", "Heart Pendant Set", "Floral Pendant Set", "Drop Pendant Set", "Bridal Pendant Set", "Kids Pendant Set"]]]
          const have = new Set(lists.jt.map((g: any) => String(g?.[0] || "").toLowerCase())), miss = add.filter((g) => !have.has(g[0].toLowerCase()))
          if (miss.length) { const i = lists.jt.findIndex((g: any) => String(g?.[0] || "").toLowerCase() === "others"); lists.jt.splice(i < 0 ? lists.jt.length : i, 0, ...miss); await st.setJSON("plists", lists); (meta as any).plists = Date.now() }
        }
        ;(meta as any).v11027 = 1; await st.setJSON("meta", meta)
      }
      if (op === "plists") return json(req, { v: (meta as any).plists || 0, lists: ((await st.get("plists", { type: "json" })) as any) || null })
      if (op === "pattrs") return json(req, { v: (meta as any).pattrs || 0, map: ((await st.get("pattrs", { type: "json" })) as any) || {} })
      if (op === "pnames") return json(req, { v: (meta as any).pnames || 0, map: ((await st.get("pnames", { type: "json" })) as any) || {} })
      if (op === "soldlist") {
        // The sold register: labels of completed sales. They never come back into stock or a quote.
        const sold = ((await st.get("sold", { type: "json" })) as any) || {}
        return json(req, { v: (meta as any).sold || 0, sold })
      }
      if (op === "shopcols") {
        // V1.8.21 collections and pages of the Shopify store, for the Shop tab
        try {
          const { gql } = await shopifyApi()
          const links: any[] = []; let site = "", note = ""
          const d: any = await gql("{ shop { primaryDomain { url } } collections(first:250) { nodes { title handle } } }")
          site = String(d?.shop?.primaryDomain?.url || "").replace(/\/$/, "")
          for (const c of d?.collections?.nodes || []) if (c?.handle && site) links.push({ t: cleanStr(c.title, 80), u: site + "/collections/" + c.handle, k: c.handle === "all" ? "catalogue" : "collection" })
          try {
            const p: any = await gql("{ pages(first:100) { nodes { title handle isPublished } } }")
            for (const x of p?.pages?.nodes || []) if (x?.handle && x.isPublished !== false && site) links.push({ t: cleanStr(x.title, 80), u: site + "/pages/" + x.handle, k: "page" })
          } catch (e) { note = "pages need the read_online_store_pages access" }
          return json(req, { ok: true, site, links, note })
        } catch (e: any) { return json(req, { ok: false, msg: String(e?.message || e).slice(0, 200) }) }
      }
      if (op === "shoplinks") {
        // V1.8.0 label no. (product SKU) -> the product page on the Shopify store; cached for an hour
        const cached: any = await st.get("shoplinks", { type: "json" })
        const want = new URL(req.url).searchParams.get("refresh") === "1" && (!cached || Date.now() - (cached.at || 0) > 60e3)
        if (cached && !want && Date.now() - (cached.at || 0) < 3600e3) return json(req, cached)
        try {
          const { gql } = await shopifyApi()
          const map: Record<string, { u: string; t: string }> = {}
          let after: string | null = null, base = ""
          for (let page = 0; page < 100; page++) {
            const d: any = await gql("query($a:String){ shop { primaryDomain { url } } products(first:100, after:$a, query:\"status:active\") { pageInfo { hasNextPage endCursor } nodes { title handle onlineStoreUrl variants(first:5) { nodes { sku } } } } }", { a: after })
            base = base || String(d?.shop?.primaryDomain?.url || "").replace(/\/$/, "")
            for (const p of d?.products?.nodes || []) {
              const u = p.onlineStoreUrl || (base && p.handle ? base + "/products/" + p.handle : "")
              if (!u) continue
              for (const v of p.variants?.nodes || []) { const k = String(v?.sku || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (k) map[k] = { u: cleanStr(u, 300), t: cleanStr(p.title, 120) } }
            }
            if (!d?.products?.pageInfo?.hasNextPage) break
            after = d.products.pageInfo.endCursor
          }
          const out = { at: Date.now(), ok: true, n: Object.keys(map).length, map }
          await st.setJSON("shoplinks", out)
          return json(req, out)
        } catch (e: any) {
          const msg = String(e?.message || e).slice(0, 200)
          const out = cached && cached.ok ? { ...cached, stale: true, msg } : { at: Date.now(), ok: false, msg, map: {} }
          if (!(cached && cached.ok)) await st.setJSON("shoplinks", out)
          return json(req, out)
        }
      }
      if (op === "held") {
        // One label, one open quote: which of these labels are already in another open quote (not closed)
        const K = (v: any) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
        const keys = new Set(String(new URL(req.url).searchParams.get("keys") || "").split(",").map(K).filter(Boolean).slice(0, 50))
        const me = cleanStr(new URL(req.url).searchParams.get("id"), 24)
        const list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
        const held: any[] = []
        const soldReg = ((await st.get("sold", { type: "json" })) as any) || {}
        const sold = [...keys].filter((k) => soldReg[k]).map((k) => ({ key: k, ...soldReg[k] }))
        for (const q of list) {
          if (!q || q.id === me || q.status === "closed" || q.status === "cancelled" || q.void) continue
          for (const it of q.items || []) {
            const k = K(it?.sku)
            if (keys.has(k) && !held.some((h) => h.key === k)) held.push({ key: k, id: q.id, no: q.no || "", cart: q.cart || "", by: q.cartBy || q.by || "", cust: q.cust?.name || "", at: q.updated || 0 })
          }
        }
        return json(req, { held, sold })
      }
      if (op === "inbox") {
        // Small summary for notifications (phones poll this): quotes waiting for approval, approved quotes, leads
        const qs: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
        const ls: any[] = ((await st.get("leads", { type: "json" })) as any[]) || []
        const pending = qs.filter((q) => q?.appr?.state === "pending" && q.status !== "cancelled" && q.status !== "closed").slice(0, 50)
          .map((q) => ({ id: q.id, no: q.no || "", name: cleanStr(q.cust?.name, 40), by: q.appr.reqBy || "", byName: cleanStr(q.appr.reqName, 40), to: cleanStr(q.appr.to, 40), kind: cleanStr(q.appr.kind, 12), at: q.appr.reqAt || q.updated || 0 }))
        const approved = qs.filter((q) => q?.appr?.state === "approved" && q.appr.at > Date.now() - 3 * 864e5).slice(0, 50)
          .map((q) => ({ id: q.id, no: q.no || "", name: cleanStr(q.cust?.name, 40), to: q.appr.reqBy || "", byName: cleanStr(q.appr.by, 40), at: q.appr.at || 0 }))
        const leads = ls.filter((l) => l.state === "new" || (l.task === "update" && l.state === "open")).slice(0, 50).map((l) => ({ id: l.id, to: l.to || "", name: cleanStr(l.name, 40), byName: cleanStr(l.byName, 40), at: l.at || 0, kind: l.kind || "", n: Array.isArray(l.keys) ? l.keys.length : 0, task: l.task || "", state: l.state || "new", note: cleanStr(l.note, 80) }))
        return json(req, { q: meta.quotes, l: meta.leads || 0, u: meta.users || 0, s: meta.settings || 0, st: stV, sd: (meta as any).sold || 0, pn: (meta as any).pnames || 0, pa: (meta as any).pattrs || 0, pl: (meta as any).plists || 0, pending, approved, leads })
      }
      return json(req, { error: "bad_op" }, 400)
    }
    if (req.method !== "POST") return json(req, { error: "method" }, 405)

    let body: any
    try { body = await req.json() } catch { return json(req, { error: "bad_json" }, 400) }
    // Backup & restore of the whole shared database, photos included (admins only)
    if (op.startsWith("bk_")) {
      if ((await callerRole()) !== "admin") return json(req, { error: "bad_pin" }, 403)
      try {
        return json(req, await backupOp(st, op.slice(3), body || {}, {
          done: async () => {
            // restored data is newer than every phone's copy: make them all download it again
            const m: any = ((await st.get("meta", { type: "json" })) as any) || {}
            const t = Date.now()
            for (const k of ["stock", "rates", "settings", "users", "quotes", "imgs", "leads", "sold", "pattrs", "pnames"]) m[k] = t
            for (const k of Object.keys(m)) if (typeof m[k] === "number" && k !== "count") m[k] = t
            m.restoredAt = t
            await st.setJSON("meta", m)
          },
        }))
      } catch (e: any) { return json(req, { error: e?.message || "backup_failed" }, e?.status || 500) }
    }
    // V1.11.11 automatic nightly backups (admins only)
    if (op.startsWith("ab_")) {
      if ((await callerRole()) !== "admin") return json(req, { error: "bad_pin" }, 403)
      try { return json(req, await autoOp(st, getStore({ name: "yamie-price-check-autobk", consistency: "strong" }), op.slice(3), body || {})) }
      catch (e: any) { return json(req, { error: e?.message || "autobk_failed" }, 400) }
    }
    if (op === "login") {
      const u = await verifyUser(body?.username, String(body?.pin || ""))
      if (u) return json(req, { ok: true, user: publicUser(u, true) })
      const noAdmins = !users.some((x) => x.role === "admin")
      if (noAdmins && String(body?.username || "").trim().toLowerCase() === "admin" && (await legacyOk(String(body?.pin || "")))) return json(req, { ok: true, legacy: true })
      return json(req, { ok: false })
    }

    if (op === "rate") {
      // Day's rates: only a user whose role has "Set day's rates" (V1.8.7; before, anyone with the shop key could)
      if (!(await permOk("rates"))) return json(req, { error: "bad_pin" }, 403)
      const rates = cleanRates(body?.entry?.rates)
      if (!rates["22k"] || !rates["18k"] || !rates["14k"] || !rates["9k"]) return json(req, { error: "bad_rates" }, 400)
      const entry = { id: cleanStr(body.entry.id, 20) || Math.random().toString(36).slice(2, 9), at: cleanNum(body.entry.at) || Date.now(), day: cleanStr(body.entry.day, 10), by: cleanStr(body.entry.by, 40), rates }
      const log: any[] = ((await st.get("rates", { type: "json" })) as any[]) || []
      const next = [entry, ...log.filter((e) => e.id !== entry.id)].sort((a, b) => b.at - a.at).slice(0, 500)
      await st.setJSON("rates", next)
      meta.rates = Date.now(); await saveMeta()
      return json(req, { v: meta.rates })
    }

    // V1.9.84 a closed sale takes its labels out of stock on the server (whoever closed it) and puts them on the sold register
    const applySold = async (keysIn: string[], info: any) => {
      const keys = new Set(keysIn.map((k) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean))
      if (!keys.size) return 0
      const reg: Record<string, any> = ((await st.get("sold", { type: "json" })) as any) || {}
      let regCh = false
      for (const k of keys) if (!reg[k]) { reg[k] = { at: Number(info?.at) || Date.now(), no: cleanStr(info?.no, 30), inv: cleanStr(info?.inv, 40), by: cleanStr(info?.by, 40), staff: cleanStr(info?.staff, 40), cust: cleanStr(info?.cust, 60) }; regCh = true }
      if (regCh) { await st.setJSON("sold", reg); (meta as any).sold = Date.now() }
      const cur: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
      const left = cur.filter((r) => !keys.has(String(r?.key || "").toUpperCase())), removed = cur.length - left.length
      if (removed) {
        await st.setJSON("stock", left)
        meta.stock = Date.now(); meta.count = left.length
        meta.history = [{ at: meta.stock, file: cleanStr(info?.note, 80) || "Sold", rows: removed, added: 0, updated: 0, removed, skipped: 0, mode: "sold" }, ...(meta.history || [])].slice(0, 100)
      }
      if (regCh || removed) await saveMeta()
      return removed
    }
    const quoteKeys = (q: any) => (Array.isArray(q?.items) ? q.items : []).map((it: any) => it?.stockKey || it?.sku).filter(Boolean)
    const soldInfoOf = (q: any) => ({ at: q.closedAt || q.updated, no: q.no || "", inv: q.invoice || "", by: q.closedBy || q.by || "", staff: q.staff || "", cust: q.cust?.name || "", note: `Sold · ${q.no || ""}${q.invoice ? " · invoice " + q.invoice : ""}` })
    const isClosedSale = (q: any) => q && q.status === "closed" && !q.void && q.status !== "cancelled"
    if (op === "soldfix") {
      // every closed sale's labels leave stock (catch-up for sales closed before V1.9.84 or when a phone could not send it)
      const list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      let removed = 0
      for (const q of list.filter(isClosedSale)) removed += await applySold(quoteKeys(q), soldInfoOf(q))
      return json(req, { removed, v: meta.stock, sv: (meta as any).sold })
    }

    if (op === "quote") {
      // Quotes: shared by all phones with the shop key. Numbers (QT-000001…) are given here so they never clash.
      const q = cleanQuote(body?.quote)
      if (!q) return json(req, { error: "bad_quote" }, 400)
      const list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      const prev = list.find((x) => x.id === q.id)
      if (prev && (prev.updated || 0) > (q.updated || 0)) return json(req, { v: meta.quotes, quote: prev, conflict: true })
      // A phone that has not seen the approval yet must not undo it (stale "pending" copy)
      if (prev?.appr?.state === "approved" && q.appr?.state === "pending" && (q.appr.reqAt || 0) <= (prev.appr.reqAt || 0))
        return json(req, { v: meta.quotes, quote: prev, conflict: true })
      // Numbers are given here so they never clash:
      //  - a quotation number per staff member when the quote is first saved: first 3 letters of the name / year / number
      //    e.g. RAV/26/274 (Ravi's 274th quote of 2026; the count starts again each year)
      //  - the common series number (QT-000001…) once the sale is closed
      if (prev?.no) q.no = prev.no
      if (prev?.pno) q.pno = prev.pno
      if (!q.no) {
        const us: any[] = ((await st.get("users", { type: "json" })) as any[]) || []
        const u = us.find((x) => x.id === q.byId) || us.find((x) => x.name === q.by)
        const nm = String(u?.name || q.by || u?.username || "USR").toUpperCase().replace(/[^A-Z]/g, "")
        const code = (nm || String(u?.username || "USR").toUpperCase().replace(/[^A-Z0-9]/g, "") || "USR").slice(0, 3)
        const yy = String(new Date(Date.now() + 5.5 * 3600e3).getUTCFullYear()).slice(-2)   // India time
        const sk = "qseq-" + (u?.id || code).replace(/[^\w-]/g, "") + "-" + yy
        const n = (Number(((await st.get(sk, { type: "json" })) as any)?.n) || 0) + 1
        await st.setJSON(sk, { n })
        q.no = q.pno = code + "/" + yy + "/" + String(n).padStart(3, "0")
      }
      // The final number is given when a manager/admin approves the quote, or when the sale is closed.
      // Separate series by sale type: online enquiries ON-000001…, store walk-ins SW-000001… (older QT- numbers stay).
      // V1.9.41 cart: the ACME invoice number may be used on one sale only (closed sales are locked)
      const invKey = (v: any) => String(v || "").toUpperCase().replace(/\s+/g, "")
      if (q.status === "closed" && q.invoice && q.flow === "cart") {
        const dup = list.find((x) => x.id !== q.id && x.status !== "cancelled" && invKey(x.invoice) === invKey(q.invoice))
        if (dup) return json(req, { error: "dup_invoice", no: dup.no || "", v: meta.quotes }, 409)
      }
      // V1.9.87 only an admin may reopen a closed sale to edit it
      if (prev?.flow === "cart" && prev.status === "closed" && prev.sales === "closed" && q.status === "open" && (q.reopenedAt || 0) > (prev.closedAt || 0) && (await callerRole()) !== "admin")
        return json(req, { v: meta.quotes, quote: prev, conflict: true, error: "admin_only" })
      if (prev?.flow === "cart" && prev.status === "closed" && prev.sales === "closed" && !(q.status === "open" && (q.reopenedAt || 0) > (prev.closedAt || 0)) && !(prev.editing && !q.editing && q.status === "closed" && (await callerRole()) === "admin")) {
        // a closed cart sale only changes through reopening or the daily audit
        if (JSON.stringify({ ...q, updated: 0, audit: 0, pushed: 0 }) !== JSON.stringify({ ...prev, updated: 0, audit: 0, pushed: 0 })) return json(req, { v: meta.quotes, quote: prev, conflict: true })
      }
      // V1.9.41 a cart gets its finalised quotation number when the customer confirms it
      if ((q.status === "closed" || q.appr?.state === "approved" || (q.flow === "cart" && q.sales === "awaiting")) && !/^(QT|ON|SW)-/.test(q.no)) {
        const online = q.channel === "online", sk = online ? "quoteseq-online" : "quoteseq-store"
        const seq = (Number(((await st.get(sk, { type: "json" })) as any)?.n) || 0) + 1
        await st.setJSON(sk, { n: seq })
        q.pno = q.pno || q.no
        q.no = (online ? "ON-" : "SW-") + String(seq).padStart(6, "0")
      }
      // V1.9.75 one label, one open cart: a label already in another open cart / quote is not added here (the first one keeps it)
      const taken: any[] = []
      if (q.status === "open" && !q.void && Array.isArray(q.items)) {
        const K = (v: any) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
        const had = new Set((prev?.items || []).map((it: any) => K(it?.sku)))
        const owner = new Map<string, any>()
        for (const x of list) {
          if (!x || x.id === q.id || x.status === "closed" || x.status === "cancelled" || x.void) continue
          for (const it of x.items || []) { const k = K(it?.sku); if (k && !owner.has(k)) owner.set(k, x) }
        }
        q.items = q.items.filter((it: any) => {
          const k = K(it?.sku), o = k && !had.has(k) ? owner.get(k) : null
          if (o) { taken.push({ key: k, id: o.id, no: o.no || "", cart: o.cart || "", by: o.cartBy || o.by || "" }); return false }
          return true
        })
      }
      const next = [q, ...list.filter((x) => x.id !== q.id)].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 600)
      await st.setJSON("quotes", next)
      meta.quotes = Date.now(); await saveMeta()
      let soldOut = 0
      if (isClosedSale(q)) { try { soldOut = await applySold(quoteKeys(q), soldInfoOf(q)) } catch (e) {} }
      const resp: any = { v: meta.quotes, quote: q }
      if (taken.length) resp.taken = taken
      if (isClosedSale(q)) { resp.stockV = meta.stock; resp.sv = (meta as any).sold; resp.soldOut = soldOut }
      return json(req, resp)
    }

    if (op === "colnew" || op === "colrevoke" || op === "colset" || op === "coledit" || op === "colprice") {
      // V1.9.32 make / stop a customer collection link (items are a snapshot of what the staff chose to show)
      const idx: any[] = ((await st.get("cols", { type: "json" })) as any[]) || []
      const PM = ["both", "label", "fair", "none"], pmOf = (v: any) => (PM.includes(v) ? v : "both")
      if (op === "colset") {
        const id = cleanStr(body?.id, 32), c: any = await st.get("col/" + id, { type: "json" })
        if (!c) return json(req, { error: "not_found" }, 404)
        c.pm = pmOf(body?.pm); await st.setJSON("col/" + id, c)
        const next = idx.map((x) => (x.id === id ? { ...x, pm: c.pm } : x)); await st.setJSON("cols", next)
        return json(req, { ok: 1, pm: c.pm })
      }
      if (op === "colprice") {
        // V1.9.72 today's prices for a live link, worked out on a phone at the current gold rates (rk = those rates)
        const id = cleanStr(body?.id, 32), c: any = await st.get("col/" + id, { type: "json" })
        if (!c || c.exp < Date.now()) return json(req, { error: "not_found" }, 404)
        const P = new Map<string, any>(); (Array.isArray(body?.items) ? body.items : []).slice(0, 300).forEach((x: any) => { const k = cleanStr(x?.k, 40).toUpperCase().replace(/[^A-Z0-9]/g, ""); if (k) P.set(k, x) })
        const gone = new Set((Array.isArray(body?.gone) ? body.gone : []).map((k: any) => cleanStr(k, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")))
        c.items = (c.items || []).map((x: any) => { const n = P.get(x.k); if (gone.has(x.k)) return { ...x, so: 1 }; if (!n) return x
          const { so, ...rest } = x; return { ...rest, p: cleanNum(n.p) || 0, f: x.f > 0 || cleanNum(n.f) > 0 ? cleanNum(n.f) || 0 : 0, m: cleanNum(n.m) || 0 } })
        c.priced = Date.now(); c.rk = cleanStr(body?.rk, 300)
        await st.setJSON("col/" + id, c)
        const next = idx.map((x) => (x.id === id ? { ...x, priced: c.priced, rk: c.rk } : x)); await st.setJSON("cols", next)
        return json(req, { ok: 1, priced: c.priced })
      }
      if (op === "coledit") {
        // V1.9.64 edit a live link: title, note, validity, remove designs, add designs (same item shape as colnew)
        const id = cleanStr(body?.id, 32), c: any = await st.get("col/" + id, { type: "json" })
        if (!c) return json(req, { error: "not_found" }, 404)
        if (typeof body?.title === "string") c.title = cleanStr(body.title, 80) || c.title
        if (typeof body?.note === "string") c.note = cleanStr(body.note, 400)
        if (body?.days) c.exp = Date.now() + Math.max(1, Math.min(90, cleanNum(body.days) || 7)) * 864e5
        if (typeof body?.pm === "string" && PM.includes(body.pm)) c.pm = body.pm   // V1.9.70 price visibility from Edit link
        const rm = new Set((Array.isArray(body?.remove) ? body.remove : []).map((k: any) => cleanStr(k, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")))
        let items: any[] = (c.items || []).filter((x: any) => !rm.has(x.k))
        const add = (Array.isArray(body?.add) ? body.add : []).slice(0, 300).map((x: any) => ({
          k: cleanStr(x?.k, 40).toUpperCase().replace(/[^A-Z0-9]/g, ""), t: cleanStr(x?.t, 80), c: cleanStr(x?.c, 40), n: Math.max(0, Math.min(IMG_MAX, cleanNum(x?.n) || 0)),
          p: cleanNum(x?.p) || 0, f: cleanNum(x?.f) || 0, pu: cleanStr(x?.pu, 20), it: cleanStr(x?.it, 60), g: cleanStr(x?.g, 40), m: cleanNum(x?.m) || 0,
          l: (Array.isArray(x?.l) ? x.l : []).slice(0, 16).map((r: any) => [cleanStr(r?.[0], 30), cleanStr(r?.[1], 80)]).filter((r: any) => r[0] && r[1]) })).filter((x: any) => x.k)
        const have = new Set(items.map((x: any) => x.k)); add.forEach((x: any) => { if (!have.has(x.k)) { items.push(x); have.add(x.k) } })
        items = items.slice(0, 300)
        if (!items.length) return json(req, { error: "no_items" }, 400)
        c.items = items; c.edited = Date.now()
        await st.setJSON("col/" + id, c)
        const row = { id, title: c.title, pm: c.pm || "both", n: items.length, by: c.by || "", byName: c.byName || "", at: c.at, exp: c.exp, su: c.su || "" }
        const next = idx.some((x) => x.id === id) ? idx.map((x) => (x.id === id ? { ...x, ...row, priced: x.priced, rk: x.rk } : x)) : [row, ...idx].slice(0, 300); await st.setJSON("cols", next)
        return json(req, { ok: 1, col: c, cols: next })
      }
      if (op === "colrevoke") {   // V1.9.73 ids: delete several (e.g. all expired links)
        const ids = new Set((Array.isArray(body?.ids) ? body.ids.slice(0, 400) : [body?.id]).map((x: any) => cleanStr(x, 32)).filter(Boolean))
        for (const id of ids) {
          // V1.11.10 also remove the yamie.in redirect of a deleted link (best effort)
          try { const old: any = await st.get("col/" + id, { type: "json" }); if (old?.rid) { const { gql } = await shopifyApi(); await Promise.race([gql(`mutation($id:ID!){urlRedirectDelete(id:$id){deletedUrlRedirectId}}`, { id: old.rid }), new Promise((r) => setTimeout(r, 4000))]) } } catch (e) {}
          await st.delete("col/" + id)
        }
        const next = idx.filter((x) => !ids.has(x.id)); await st.setJSON("cols", next); return json(req, { cols: next, n: ids.size }) }
      const c = body?.col || {}
      const id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("")
      const items = (Array.isArray(c.items) ? c.items : []).slice(0, 300).map((x: any) => ({
        k: cleanStr(x?.k, 40).toUpperCase().replace(/[^A-Z0-9]/g, ""), t: cleanStr(x?.t, 80), c: cleanStr(x?.c, 40), n: Math.max(0, Math.min(IMG_MAX, cleanNum(x?.n) || 0)),
        p: cleanNum(x?.p) || 0, f: cleanNum(x?.f) || 0, pu: cleanStr(x?.pu, 20), it: cleanStr(x?.it, 60), g: cleanStr(x?.g, 40), m: cleanNum(x?.m) || 0,
        l: (Array.isArray(x?.l) ? x.l : []).slice(0, 16).map((r: any) => [cleanStr(r?.[0], 30), cleanStr(r?.[1], 80)]).filter((r: any) => r[0] && r[1]) })).filter((x: any) => x.k)
      if (!items.length) return json(req, { error: "no_items" }, 400)
      const days = Math.max(1, Math.min(90, cleanNum(c.days) || 7))
      const col = { id, title: cleanStr(c.title, 80) || "Our collection", note: cleanStr(c.note, 400), shop: cleanStr(c.shop, 60), wa: cleanStr(c.wa, 20).replace(/[^\d+]/g, ""), by: cleanStr(c.by, 40), byName: cleanStr(c.byName, 60), at: Date.now(), exp: Date.now() + days * 864e5, items, views: 0, pm: pmOf(c.pm), brand: c.brand === "grand" ? "grand" : "yamie" }
      // V1.11.10 Yamie links also open from the shop's own website address (yamie.in/c/<id>) through a Shopify redirect
      if (col.brand === "yamie" && process.env.SHOPIFY_STORE_DOMAIN) {
        try {
          const origin = new URL(req.url).origin
          const run = (async () => {
            const { gql } = await shopifyApi()
            const d: any = await gql(`mutation($r:UrlRedirectInput!){urlRedirectCreate(urlRedirect:$r){urlRedirect{id} userErrors{message}}}`, { r: { path: "/c/" + id, target: origin + "/c/" + id } })
            const rr = d?.urlRedirectCreate
            if (rr?.urlRedirect?.id) {
              const sh: any = await gql(`{shop{primaryDomain{url}}}`)
              const base = String(sh?.shop?.primaryDomain?.url || "").replace(/\/+$/, "")
              if (base) { (col as any).su = base + "/c/" + id; (col as any).rid = rr.urlRedirect.id }
            }
          })()
          await Promise.race([run, new Promise((r) => setTimeout(r, 7000))])
        } catch (e) { /* the normal link still works */ }
      }
      await st.setJSON("col/" + id, col)
      const next = [{ id, title: col.title, pm: col.pm, n: items.length, by: col.by, byName: col.byName, at: col.at, exp: col.exp, su: (col as any).su || "" }, ...idx.filter((x) => x.exp > Date.now())].slice(0, 300)
      await st.setJSON("cols", next)
      return json(req, { id, exp: col.exp, su: (col as any).su || "", cols: next })
    }
    if (op === "ilists") {
      // V1.9.31 saved item lists (label numbers) shared by the shop: {list} adds / renames, {del} removes
      const all: any[] = ((await st.get("ilists", { type: "json" })) as any[]) || []
      let next = all
      if (body?.del) next = all.filter((x) => x.id !== cleanStr(body.del, 24))
      else if (body?.list && typeof body.list.id === "string") {
        const L = body.list, it = { id: cleanStr(L.id, 24), name: cleanStr(L.name, 60) || "List", keys: Array.isArray(L.keys) ? [...new Set(L.keys.slice(0, 500).map((k: any) => cleanStr(k, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean))] : [], by: cleanStr(L.by, 40), byName: cleanStr(L.byName, 60), at: cleanNum(L.at) || Date.now(), updated: Date.now() }
        if (!it.id || !it.keys.length) return json(req, { error: "bad_list" }, 400)
        next = [it, ...all.filter((x) => x.id !== it.id)].slice(0, 300)
      }
      await st.setJSON("ilists", next)
      return json(req, { lists: next })
    }
    if (op === "lead") {
      // WhatsApp leads given to a staff member (open to phones with the shop key, like quotes)
      const l = body?.lead
      if (!l || typeof l.id !== "string" || !l.id) return json(req, { error: "bad_lead" }, 400)
      const lead = {
        id: cleanStr(l.id, 24), name: cleanStr(l.name, 60), phone: cleanStr(l.phone, 20), note: cleanStr(l.note, 1000),
        to: cleanStr(l.to, 40), toName: cleanStr(l.toName, 60), by: cleanStr(l.by, 40), byName: cleanStr(l.byName, 60),
        at: cleanNum(l.at) || Date.now(), state: ["new", "open", "done"].includes(l.state) ? l.state : "new", quoteId: cleanStr(l.quoteId, 24), updated: Date.now(),
        // V1.7.88 items picked in Search and sent to a user
        kind: l.kind === "items" ? "items" : "", keys: Array.isArray(l.keys) ? l.keys.slice(0, 500).map((k: any) => cleanStr(k, 40)).filter(Boolean) : [],
        // V1.9.31 "please update these items" requests, and the "done" reply back to the sender
        task: ["update", "done"].includes(l.task) ? l.task : "", list: cleanStr(l.list, 24), reply: cleanStr(l.reply, 24),
      }
      const list: any[] = ((await st.get("leads", { type: "json" })) as any[]) || []
      const next = [lead, ...list.filter((x) => x.id !== lead.id)].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 500)
      await st.setJSON("leads", next)
      meta.leads = Date.now(); await saveMeta()
      return json(req, { v: meta.leads, lead })
    }

    if (op === "addr") {
      // V1.9.17 courier addresses: saved by any phone with the shop key (like quotes); merged by key, newest wins
      const incoming = (Array.isArray(body?.items) ? body.items : [body?.item]).slice(0, 5000).map(cleanAddr).filter(Boolean) as any[]
      if (!incoming.length) return json(req, { error: "bad_addr" }, 400)
      for (let attempt = 0; attempt < 6; attempt++) {
        const e = await st.getWithMetadata("addrs", { type: "json" })
        const list: any[] = (e?.data as any[]) || []
        const map = new Map(list.map((r) => [addrKey(r), r]))
        for (const r of incoming) { const k = addrKey(r), old = map.get(k); if (!old || (r.t || 0) >= (old.t || 0)) map.set(k, { ...old, ...r, n: Math.max(r.n || 0, old?.n || 0) }) }
        const next = [...map.values()].sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, ADDR_MAX)
        const res = e ? await st.setJSON("addrs", next, { onlyIfMatch: e.etag }) : await st.setJSON("addrs", next, { onlyIfNew: true })
        if (res.modified) { (meta as any).addrs = Date.now(); await saveMeta(); return json(req, { v: (meta as any).addrs, n: next.length }) }
        await new Promise((r) => setTimeout(r, 120 + Math.random() * 250))
      }
      return json(req, { error: "busy" }, 409)
    }

    if (op === "lk_set") {
      const out = await setPcat(st, meta, body)
      return json(req, { keys: out })
    }
    if (op === "lk_sold") {
      const keys = new Set((Array.isArray(body?.keys) ? body.keys : []).slice(0, 200).map((k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean))
      if (!keys.size) return json(req, { error: "no_keys" }, 400)
      return json(req, await sellKeys(st, meta, keys as Set<string>, { no: body?.no, inv: body?.inv, by: body?.by, note: "Sold at " + cleanStr(body?.shop || "partner shop", 30) + (body?.inv ? " · " + cleanStr(body.inv, 40) : "") }))
    }
    if (op === "gown") {
      // V1.10.17 Grand products kept in this shop's app: details, pricing and photos for customers (not stock)
      if (!(await permOk("pcat"))) return json(req, { error: "bad_pin" }, 403)
      let list: any[] = ((await st.get("gown", { type: "json" })) as any[]) || []
      const ck = (k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      if (Array.isArray(body?.del)) { const d = new Set(body.del.map(ck)); list = list.filter((r) => !d.has(r.key)) }
      // V1.10.18 Excel upload: many products at once (add / update, or replace the whole list)
      if (Array.isArray(body?.rows)) {
        const now = Date.now(), by = cleanStr(body?.by, 40), map = new Map<string, any>(body?.mode === "replace" ? [] : list.map((r) => [r.key, r]))
        let added = 0, updated = 0
        const own2 = await nameOwners(st, ((await st.get("pnames", { type: "json" })) as any) || {}), nameDup: string[] = []
        for (const x of body.rows.slice(0, 3000)) {
          if (!x || typeof x !== "object") continue
          const base = ck(x.key).replace(new RegExp(GSUF + "$"), "").slice(0, 38); if (!base) continue
          const key = base + GSUF, was = map.get(key) || list.find((r) => r.key === key), o: any = cleanRow({ ...x, key })
          if (!o) continue
          Object.assign(o, { key, barcode: base + "-" + GSUF, label: base, pg: 1, own: 1, at: was?.at || now, pAt: was?.pAt || now, by: was?.by || by })
          // no repeat names: a taken name is left off (the product still uploads)
          if (o.pname) { const low = String(o.pname).toLowerCase(), ow = own2.get(low); if (ow && ow !== key) { nameDup.push(base + ": " + o.pname); o.pname = "" } else own2.set(low, key) }
          if (map.has(key)) updated++; else added++
          map.set(key, o)
        }
        list = [...map.values()].slice(0, 3000)
        await st.setJSON("gown", list)
        ;(meta as any).gown = Date.now(); (meta as any).gownN = list.length; await saveMeta()
        return json(req, { v: (meta as any).gown, n: list.length, added, updated, nameDup })
      }
      if (body?.row && typeof body.row === "object") {
        const base = ck(body.row.key).replace(new RegExp(GSUF + "$"), "").slice(0, 38)
        if (!base) return json(req, { error: "bad_row" }, 400)
        const o: any = cleanRow({ ...body.row, key: base + GSUF })
        const key = base + GSUF, old = ck(body?.old), was = list.find((r) => r.key === (old || key))
        if (!old && list.some((r) => r.key === key)) return json(req, { error: "exists" }, 409)
        if (o.pname) { const ow = (await nameOwners(st, ((await st.get("pnames", { type: "json" })) as any) || {})).get(String(o.pname).toLowerCase()); if (ow && ow !== key && ow !== old) return json(req, { error: "name_taken", by: ow }, 409) }
        Object.assign(o, { key, barcode: base + "-" + GSUF, label: base, pg: 1, own: 1, at: was?.at || Date.now(), pAt: was?.pAt || Date.now(), by: cleanStr(was?.by || body?.by, 40) })
        list = list.filter((r) => r.key !== key && r.key !== old)
        if (list.length >= 3000) return json(req, { error: "too_many" }, 400)
        list.push(o)
      }
      await st.setJSON("gown", list)
      ;(meta as any).gown = Date.now(); (meta as any).gownN = list.length; await saveMeta()
      return json(req, { v: (meta as any).gown, n: list.length })
    }
    if (op === "pcat") {
      if (!(await permOk("pcat"))) return json(req, { error: "bad_pin" }, 403)
      const role = linkRole(), by = cleanStr(body?.by, 40)
      if (role === "parent") { const keys = await setPcat(st, meta, { add: body?.add, del: body?.del, by }); return json(req, { role, keys }) }
      if (role === "child") {
        const strip = (a: any) => (Array.isArray(a) ? a : []).map((k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean)   // the parent's own label nos. (phones strip the "G")
        try { await parentCall("lk_set", { add: strip(body?.add), del: strip(body?.del), by: by ? by + " (child shop)" : "child shop" }, 25000) } catch (e: any) { return json(req, { error: "parent: " + (e?.message || e) }, 502) }
        const pc = await pcache(st, true)
        return json(req, { role, keys: pc.rows.map((r: any) => r.key), v: pc.v, iv: pc.iv })
      }
      return json(req, { error: "not_linked" }, 400)
    }
    const OP_PERM: Record<string, string> = { arrivals: "newArr", audit: "audit", staffset: "audit", addrdel: "addrDel", courierset: "courierSet", imgmany: "images", plists: "plists", coins: "coins", coindel: "coinSet", coinset: "coinSet", unsell: "stock", release: "approve", img: "images", quotedel: "delQuote", stock: "stock", stockdel: "stockdel", ratelog: "rates", pubrates: "rates", stockrow: "stockEdit", stocksold: "closeSale", pname: "images", pattr: "images", bkdoc: "stockBulk", bkdocdel: "stockBulk", kccat: "images", kcgrp: "images", dayrep: "reports" }
    const role = await callerRole()
    if (op === "settings") { if (!role || ![...SETTINGS_PERMS, "theme", "footer", "apprSet", "promos", "rules"].some((p) => roleHas(role, p))) return json(req, { error: "bad_pin" }, 403) }
    else if (op === "incent") { if (role !== "admin") return json(req, { error: "bad_pin" }, 403) }
    else if (op === "cpbg") { if (!role || !["theme", "users", "footer"].some((p) => roleHas(role, p))) return json(req, { error: "bad_pin" }, 403) }
    else if (op === "users") { if (!role || !(roleHas(role, "users") || roleHas(role, "roles"))) return json(req, { error: "bad_pin" }, 403) }
    else if (op === "pattr") { if (!(await permOk("images")) && !(await permOk("stockEdit")) && !(await permOk("stockAdd")) && !(await permOk("stockBulk"))) return json(req, { error: "bad_pin" }, 403) }
    else if (op === "pname" || op === "ainame") { if (!(await permOk("images")) && !(await permOk("stockEdit")) && !(await permOk("stockAdd")) && !(await permOk("stockBulk"))) return json(req, { error: "bad_pin" }, 403) }
    else if (op === "stockrow") { if (!(await permOk("stockEdit")) && !(await permOk("stockAdd")) && !(await permOk("stockBulk"))) return json(req, { error: "bad_pin" }, 403) }
    else if (!(await permOk(OP_PERM[op] || "users"))) return json(req, { error: "bad_pin" }, 403)

    if (op === "kccat" && body?.cfg) {
      // V1.11.4 catalogue tile layout: columns, tile shape, order, hidden and size of each category
      const c = body.cfg || {}, ids = (a: any) => (Array.isArray(a) ? a : []).map((x: any) => String(x)).filter((x: string) => /^[a-z0-9]{2,20}$/.test(x)).slice(0, 40)
      const size: any = {}; Object.entries(c.size || {}).forEach(([k, v]) => { if (/^[a-z0-9]{2,20}$/.test(k) && ["n", "w", "l", "t"].includes(String(v))) size[k] = String(v) })
      const pos: any = {}; Object.entries(c.pos || {}).forEach(([k, v]: [string, any]) => { if (/^[a-z0-9]{2,20}$/.test(k) && v && typeof v === "object") { const n = (x: any, lo: number, hi: number, d: number) => { const f = Number(x); return isFinite(f) ? Math.min(hi, Math.max(lo, Math.round(f * 100) / 100)) : d }; pos[k] = { x: n(v.x, 12.5, 87.5, 50), y: n(v.y, 12.5, 87.5, 50), z: n(v.z, 1, 4, 1) } } })
      const cfg = { cols: [2, 3, 4, 5, 6].includes(Number(c.cols)) ? Number(c.cols) : 4, shape: ["43", "11", "169", "34", "32"].includes(String(c.shape)) ? String(c.shape) : "43", order: ids(c.order), hide: ids(c.hide), size, pos, count: c.count !== false, gap: [8, 14, 22, 30].includes(Number(c.gap)) ? Number(c.gap) : 22,
        // V1.11.20 Collections section and Popular jewellery section
        coll: { on: c.coll?.on !== false, order: (Array.isArray(c.coll?.order) ? c.coll.order : []).map((x: any) => cleanStr(x, 60)).filter(Boolean).slice(0, 60), hide: (Array.isArray(c.coll?.hide) ? c.coll.hide : []).map((x: any) => cleanStr(x, 60)).filter(Boolean).slice(0, 60), title: cleanStr(c.coll?.title, 60) },
        pop: { on: c.pop?.on !== false, auto: c.pop?.auto !== false, keys: (Array.isArray(c.pop?.keys) ? c.pop.keys : []).map((x: any) => cleanStr(x, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean).slice(0, 60), n: [4, 8, 12, 16].includes(Number(c.pop?.n)) ? Number(c.pop.n) : 8, title: cleanStr(c.pop?.title, 60) },
        at: Date.now() }
      await st.setJSON("kccfg", cfg)
      return json(req, { ok: true, cfg })
    }
    if (op === "dayrep") {
      const day = String(body?.day || "").slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return json(req, { error: "bad_day" }, 400)
      const old: any = (await st.get("dayrep/" + day, { type: "json" })) || null
      const vals: Record<string, any> = {}
      for (const [k, v] of Object.entries(body?.vals || {}).slice(0, 80)) { const kk = cleanStr(k, 24); if (!kk) continue; vals[kk] = typeof v === "number" ? (isFinite(v) ? Math.round(v * 1000) / 1000 : 0) : cleanStr(v, 1200) }
      // V1.11.28 the day's sale lines (corrections and extra sales kept in the report, the sale records are not touched)
      const sales = (Array.isArray(body?.sales) ? body.sales : []).slice(0, 300).map((x: any) => ({ id: cleanStr(x?.id, 40), t: Number(x?.t) || 0, no: cleanStr(x?.no, 40), inv: cleanStr(x?.inv, 40), cust: cleanStr(x?.cust, 80), items: cleanStr(x?.items, 300), nw: Number(x?.nw) || 0, amt: Number(x?.amt) || 0, pay: cleanStr(x?.pay, 20), staff: cleanStr(x?.staff, 40), note: cleanStr(x?.note, 200), man: x?.man ? 1 : 0, x: x?.x ? 1 : 0 })).filter((x: any) => x.id)
      const by = cleanStr(body?.by, 40) || cleanStr(req.headers.get("x-user"), 40), now = Date.now()
      const changed = Object.keys({ ...(old?.vals || {}), ...vals }).filter((k) => String(old?.vals?.[k] ?? "") !== String(vals[k] ?? ""))
      const sKey = (a: any[]) => JSON.stringify((a || []).map((x) => [x.id, x.inv, x.cust, x.nw, x.amt, x.pay, x.staff, x.note, x.x]))
      if (old && sKey(old.sales) !== sKey(sales)) changed.push("sales")
      const hist = [old ? { at: now, by, n: changed.length, keys: changed.slice(0, 30), before: Object.fromEntries(changed.slice(0, 30).map((k) => [k, old?.vals?.[k] ?? ""])) } : { at: now, by, n: 0, created: 1 }, ...(old?.hist || [])].slice(0, 40)
      const doc = { day, vals, sales, auto: body?.auto && typeof body.auto === "object" ? Object.fromEntries(Object.entries(body.auto).slice(0, 40).map(([k, v]) => [cleanStr(k, 24), Number(v) || 0])) : (old?.auto || {}), at: now, by, first: old?.first || { at: now, by }, hist }
      await st.setJSON("dayrep/" + day, doc)
      const list: any[] = ((await st.get("dayreps", { type: "json" })) as any[]) || []
      const row = { day, at: now, by, sales: Number(vals.salesV) || 0, n: Number(vals.salesN) || 0, gw: Number(vals.goldW) || 0, dia: Number(vals.diaV) || 0, urd: Number(vals.urdV) || 0, coll: ["cash", "card", "upi", "bank"].reduce((a, k) => a + (Number(vals[k]) || 0), 0), foot: Number(vals.foot) || 0 }
      await st.setJSON("dayreps", [row, ...list.filter((x) => x.day !== day)].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 400))
      return json(req, { day, doc })
    }
    if (op === "kcgrp") {
      const seen = new Set<string>(), groups: any[] = []
      for (const g of Array.isArray(body?.groups) ? body.groups : []) {
        const keys = (Array.isArray(g?.k) ? g.k : []).map((x: any) => cleanStr(x, 40)).filter((k: string) => k && !seen.has(k)).slice(0, 60)
        if (keys.length < 2) continue
        keys.forEach((k: string) => seen.add(k))
        groups.push({ id: cleanStr(g?.id, 20) || Math.random().toString(36).slice(2, 10), n: cleanStr(g?.n, 80), k: keys, at: Number(g?.at) || Date.now() })
        if (groups.length >= 3000) break
      }
      const doc = { on: body?.on !== false, groups, at: Date.now(), by: cleanStr(req.headers.get("x-user"), 40) }
      await st.setJSON("kcgrp", doc)
      return json(req, doc)
    }
    if (op === "kccat") {
      const cat = String(body?.cat || ""), img = body?.img
      if (!/^[a-z0-9]{2,20}$/.test(cat)) return json(req, { error: "bad_cat" }, 400)
      if (img != null && !(typeof img === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(img) && img.length < 900000)) return json(req, { error: "bad_img" }, 400)
      const pics: any = ((await st.get("kccat", { type: "json" })) as any) || {}
      if (img) pics[cat] = img; else delete pics[cat]
      await st.setJSON("kccat", pics)
      return json(req, { ok: true, cats: Object.keys(pics) })
    }
    if (op === "bkdoc" || op === "bkdocdel") {
      // V1.10.19 bulk update documents with numbers (BU-0001…), edits and delete (the phone sets the items back first)
      let all: any[] = ((await st.get("bkdocs", { type: "json" })) as any[]) || []
      const me = cleanStr(body?.by || req.headers.get("x-user"), 40), now = Date.now()
      if (op === "bkdocdel") {
        const d = all.find((x) => x.id === String(body?.id || ""))
        if (!d) return json(req, { error: "not_found" }, 404)
        d.del = { at: now, by: me, restored: Number(body?.restored) || 0, skipped: Number(body?.skipped) || 0 }
        await st.setJSON("bkdocs", all)
        return json(req, { ok: true, no: d.no })
      }
      const x = body?.doc
      if (!x || typeof x !== "object" || !Array.isArray(x.keys)) return json(req, { error: "bad_doc" }, 400)
      const clean = (o: any, max: number) => { const t = JSON.stringify(o ?? null); return t.length > max ? null : JSON.parse(t) }
      const keys = x.keys.slice(0, 5000).map((k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean)
      let d = x.id ? all.find((y) => y.id === String(x.id)) : null
      if (x.id && !d) return json(req, { error: "not_found" }, 404)
      if (d?.del) return json(req, { error: "deleted" }, 409)
      if (!d) {
        const m: any = meta; m.bkNo = (m.bkNo || 0) + 1; await saveMeta()
        d = { id: "bk" + now.toString(36) + Math.random().toString(36).slice(2, 6), no: "BU-" + String(m.bkNo).padStart(4, "0"), at: now, by: me, rev: 1, edits: [] }
        all.unshift(d)
      } else { d.rev = (d.rev || 1) + 1; d.edits = [{ at: now, by: me, what: cleanStr(x.what, 300), n: keys.length }, ...(d.edits || [])].slice(0, 30) }
      if (!x.draft && d.draft) d.applied = now
      Object.assign(d, { draft: !!x.draft, up: now, keys, labels: clean((x.labels || []).slice(0, 5000), 200000) || [], what: cleanStr(x.what, 600), ch: clean(x.ch || {}, 20000) || {}, pd: clean(x.pd || null, 20000), ph: cleanStr(x.ph, 120), miss: clean((x.miss || []).slice(0, 200), 10000) || [],
        prev: clean(x.prev || {}, 1500000) || {}, pdPrev: clean(x.pdPrev || {}, 1500000) || {}, form: clean(x.form || {}, 30000) || {},
        pnPrev: clean(x.pnPrev || null, 500000), pnSet: clean(x.pnSet || null, 500000) })
      // keep the newest 400 documents
      all = all.slice(0, 400)
      await st.setJSON("bkdocs", all)
      return json(req, { id: d.id, no: d.no, rev: d.rev })
    }
    if (op === "arrivals") {
      // V1.10.10 new arrivals: management publishes a list of labels with a title and a note; {drop} adds / edits, {del} removes
      const all: any[] = ((await st.get("arrivals", { type: "json" })) as any[]) || []
      const me = (req.headers.get("x-user") || "").slice(0, 40)
      let next = all
      if (body?.del) next = all.filter((x) => x.id !== cleanStr(body.del, 24))
      else if (body?.drop && typeof body.drop.id === "string") {
        const D = body.drop, old = all.find((x) => x.id === cleanStr(D.id, 24))
        const keys = Array.isArray(D.keys) ? [...new Set(D.keys.slice(0, 600).map((k: any) => cleanStr(k, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean))] : []
        const it = { id: cleanStr(D.id, 24), title: cleanStr(D.title, 70) || "New arrivals", note: cleanStr(D.note, 300), keys, at: old ? old.at : Date.now(), ed: old ? Date.now() : 0, by: old ? old.by : cleanStr(D.by, 40) || me, pin: !!D.pin }
        if (!it.id || !it.keys.length) return json(req, { error: "bad_drop" }, 400)
        next = [it, ...all.filter((x) => x.id !== it.id)].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at).slice(0, 40)
      } else return json(req, { error: "bad_request" }, 400)
      await st.setJSON("arrivals", next); (meta as any).arrivals = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).arrivals, drops: next })
    }

    if (op === "incent") {
      // V1.9.46 how staff incentives are worked out: per kind (diamond, gold, online) a basis, a rate and a level it is paid above
      const K: Record<string, string[]> = { dia: ["cents", "pct", "pc"], gold: ["karat", "pct", "pg", "pc"], onl: ["pct", "sale"] }
      const n = (v: any) => { const x = Number(v); return Number.isFinite(x) && x >= 0 && x < 1e9 ? Math.round(x * 1000) / 1000 : 0 }
      const r: any = {}
      for (const c of Object.keys(K)) {
        const x = body?.rules?.[c] || {}
        r[c] = { k: K[c].includes(x.k) ? x.k : K[c][0], r: n(x.r), t: n(x.t) }
        if (c === "dia") Object.assign(r[c], { b: n(x.b), u: n(x.u), p: n(x.p), by: x.by === "invoice" ? "invoice" : "piece" })
        if (c === "gold") r[c].kr = Object.fromEntries(Object.entries(x.kr && typeof x.kr === "object" ? x.kr : {}).filter(([k]) => /^[\w-]{1,20}$/.test(k)).slice(0, 20).map(([k, v]: [string, any]) => [k, { k: v?.k === "pg" ? "pg" : "pct", r: n(v?.r) }]))
      }
      r.g = { disc: Math.min(100, n(body?.rules?.g?.disc)), exMgr: body?.rules?.g?.exMgr !== false }
      const un = (req.headers.get("x-user") || "").toLowerCase(), au = users.find((u) => String(u.username || "").toLowerCase() === un)
      r.by = au?.name || au?.username || un || "admin"; r.at = Date.now()
      await st.setJSON("incent", r)
      return json(req, { rules: r })
    }

    if (op === "staffset") {
      // V1.9.56 a manager / admin corrects who made a sale (staff sales report, incentives); every change is kept
      const id = cleanStr(body?.id, 24), staff = cleanStr(body?.staff, 40).trim(), list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      const q = list.find((x) => x.id === id)
      if (!q) return json(req, { error: "not_found" }, 404)
      if (!staff) return json(req, { error: "need_staff" }, 400)
      const un = (req.headers.get("x-user") || "").toLowerCase(), au = users.find((u) => String(u.username || "").toLowerCase() === un)
      const entry = { from: q.staff || q.cartBy || q.by || "", to: staff, by: au?.name || au?.username || un || "admin", at: Date.now() }
      q.staff = staff; q.staffAt = entry.at; q.staffHist = [...(Array.isArray(q.staffHist) ? q.staffHist : []), entry].slice(-20)
      q.updated = Date.now()
      await st.setJSON("quotes", list.sort((a, b) => (b.updated || 0) - (a.updated || 0)))
      meta.quotes = Date.now(); await saveMeta()
      return json(req, { v: meta.quotes, quote: q })
    }

    if (op === "audit") {
      // V1.9.42 end-of-day audit of a closed cart sale: only the audit part of the quote changes; every decision is kept
      const id = cleanStr(body?.id, 24), list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      const q = list.find((x) => x.id === id)
      if (!q || q.status !== "closed") return json(req, { error: "not_closed" }, 400)
      const state = ["verified", "discrepancy", "deferred", "pending"].includes(body?.state) ? body.state : ""
      const remarks = cleanStr(body?.remarks, 300).trim(), inv = cleanNum(body?.invAmt)
      if (!state) return json(req, { error: "bad_state" }, 400)
      if ((state === "discrepancy" || state === "deferred") && !remarks) return json(req, { error: "need_remarks" }, 400)
      const un = (req.headers.get("x-user") || "").toLowerCase(), au = users.find((u) => String(u.username || "").toLowerCase() === un)
      const entry = { state, by: au?.name || au?.username || un || "admin", byId: au?.id || "", at: Date.now(), remarks, invAmt: Number.isFinite(inv) && inv > 0 ? inv : 0 }
      q.audit = { ...(q.audit || {}), ...entry, hist: [...((q.audit && Array.isArray(q.audit.hist)) ? q.audit.hist : []), entry].slice(-40) }
      q.updated = Date.now()
      await st.setJSON("quotes", list.sort((a, b) => (b.updated || 0) - (a.updated || 0)))
      meta.quotes = Date.now(); await saveMeta()
      return json(req, { v: meta.quotes, quote: q })
    }

    if (op === "img") {
      // act: add (next free slot) · set (replace photo i) · del (remove photo i, later ones move up) · main (photo i becomes photo 1) · none = old apps (set photo 1, or remove all)
      const k = cleanStr(body?.key, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")
      const img = typeof body?.img === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(body.img) && body.img.length < 400000 ? body.img : null
      if (!k) return json(req, { error: "bad_key" }, 400)
      if (k.endsWith(GSUF) && linkRole() === "child" && (await pcache(st)).idx[k] !== undefined) return json(req, { error: "parent_item" }, 400)
      const act = ["add", "set", "del", "main"].includes(body?.act) ? body.act : img ? "set" : "clear"
      if ((act === "del" || act === "clear" || (act === "set" && !!(await st.get(imgPath(k, Number(body?.i) || 1))))) && !(await permOk("imgDel"))) return json(req, { error: "bad_pin" }, 403)
      const idx: any = (await st.get("imgidx", { type: "json" })) || {}, cnt: any = (await st.get("imgn", { type: "json" })) || {}
      let n = idx[k] ? Math.max(1, Number(cnt[k]) || 1) : 0
      const i = Math.max(1, Math.min(n + (act === "add" ? 1 : 0) || 1, Number(body?.i) || 1))
      if (act === "add" || act === "set") {
        if (!img) return json(req, { error: "bad_img" }, 400)
        const slot = act === "add" ? n + 1 : i
        if (slot > IMG_MAX) return json(req, { error: "too_many", max: IMG_MAX }, 400)
        await st.set(imgPath(k, slot), img); n = Math.max(n, slot)
      } else if (act === "del" && n) {
        for (let j = i; j < n; j++) { const nx = await st.get(imgPath(k, j + 1)); if (nx) await st.set(imgPath(k, j), nx) }
        await st.delete(imgPath(k, n)); n--
      } else if (act === "main" && i > 1 && i <= n) {
        const a = await st.get(imgPath(k, 1)), b = await st.get(imgPath(k, i))
        if (a && b) { await st.set(imgPath(k, 1), b); await st.set(imgPath(k, i), a) }
      } else if (act === "clear") {
        for (let j = 1; j <= Math.max(n, 1); j++) await st.delete(imgPath(k, j)); n = 0
      }
      if (n) { idx[k] = Date.now(); if (n > 1) cnt[k] = n; else delete cnt[k] } else { delete idx[k]; delete cnt[k] }
      await st.setJSON("imgidx", idx); await st.setJSON("imgn", cnt)
      meta.imgs = Date.now(); await saveMeta()
      return json(req, { v: meta.imgs, ...withP(linkRole() === "child" ? await pcache(st) : null, idx, cnt), count: n })
    }

    if (op === "imgmany") {
      // V1.9.13 one photo, or all photos of another label, onto many labels (e.g. chains of the same model)
      const K = (v: any) => cleanStr(v, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")
      const from = K(body?.from), mode = body?.mode === "replace" ? "replace" : "add"
      const keys = [...new Set((Array.isArray(body?.keys) ? body.keys : []).map(K).filter((k: string) => k && k !== from))].slice(0, 300) as string[]
      if (!keys.length) return json(req, { error: "no_keys" }, 400)
      if (mode === "replace" && !(await permOk("imgDel"))) return json(req, { error: "bad_pin" }, 403)
      const idx: any = (await st.get("imgidx", { type: "json" })) || {}, cnt: any = (await st.get("imgn", { type: "json" })) || {}
      const src: string[] = []
      const okImg = (x: any) => typeof x === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(x) && x.length < 400000
      // V1.9.21 several uploaded photos at once (bulk update), up to IMG_MAX
      if (Array.isArray(body?.imgs)) for (const x of body.imgs.slice(0, IMG_MAX)) { if (okImg(x)) src.push(x) }
      if (!src.length && okImg(body?.img)) src.push(body.img)
      else if (!src.length && from) { const n = idx[from] ? Math.max(1, Number(cnt[from]) || 1) : 0; for (let j = 1; j <= n; j++) { const x = await st.get(imgPath(from, j)); if (x) src.push(x as string) } }
      if (!src.length) return json(req, { error: "no_photo" }, 400)
      let done = 0, full = 0
      for (const k of keys) {
        let n = idx[k] ? Math.max(1, Number(cnt[k]) || 1) : 0
        if (mode === "replace") { for (let j = 1; j <= n; j++) await st.delete(imgPath(k, j)); n = 0 }
        for (const im of src) { if (n >= IMG_MAX) { full++; break } n++; await st.set(imgPath(k, n), im) }
        if (n) { idx[k] = Date.now(); if (n > 1) cnt[k] = n; else delete cnt[k] } else { delete idx[k]; delete cnt[k] }
        done++
      }
      await st.setJSON("imgidx", idx); await st.setJSON("imgn", cnt)
      meta.imgs = Date.now(); await saveMeta()
      return json(req, { v: meta.imgs, ...withP(linkRole() === "child" ? await pcache(st) : null, idx, cnt), done, full, photos: src.length })
    }

    const soldReg = async () => (((await st.get("sold", { type: "json" })) as any) || {}) as Record<string, any>
    if (op === "salerestore") {
      // V1.9.87 Admin edited a closed sale and took labels out of it: they go back into stock and off the sold register
      if ((await callerRole()) !== "admin") return json(req, { error: "admin_only" }, 403)
      const K = (v: any) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      const rows: any[] = (Array.isArray(body?.rows) ? body.rows : []).slice(0, 200).filter((r: any) => r && K(r.key))
      if (!rows.length) return json(req, { restored: 0 })
      const reg = await soldReg(); let regCh = false
      for (const r of rows) if (reg[K(r.key)]) { delete reg[K(r.key)]; regCh = true }
      if (regCh) { await st.setJSON("sold", reg); (meta as any).sold = Date.now() }
      const cur: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
      const have = new Set(cur.map((r) => K(r?.key))); let added = 0
      for (const r of rows) { const k = K(r.key); if (have.has(k)) continue; const row = { ...r, key: k }; delete (row as any).sold; cur.push(row); have.add(k); added++ }
      if (added) {
        await st.setJSON("stock", cur); meta.stock = Date.now(); meta.count = cur.length
        meta.history = [{ at: meta.stock, file: cleanStr(body?.note, 80) || "Sale edited · labels back in stock", rows: added, added, updated: 0, removed: 0, skipped: 0, mode: "restore" }, ...(meta.history || [])].slice(0, 100)
      }
      if (regCh || added) await saveMeta()
      return json(req, { restored: added, unsold: regCh, v: meta.stock, sv: (meta as any).sold })
    }

    if (op === "unsell") {
      // Admin: take a label off the sold register (sale cancelled or returned)
      const K = (v: any) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      const key = K(body?.key), reg = await soldReg()
      if (!key || !reg[key]) return json(req, { error: "not_sold" }, 404)
      delete reg[key]; await st.setJSON("sold", reg); (meta as any).sold = Date.now(); await saveMeta()
      return json(req, { sv: (meta as any).sold })
    }

    if (op === "release") {
      // A manager / admin takes a label out of another open quote (an abandoned quote holding it)
      const K = (v: any) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      const key = K(body?.key), from = cleanStr(body?.from, 24)
      const list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      const q = list.find((x) => x.id === from)
      if (!key || !q) return json(req, { error: "not_found" }, 404)
      const before = (q.items || []).length
      q.items = (q.items || []).filter((it: any) => K(it?.sku) !== key)
      if (q.items.length === before) return json(req, { error: "not_held" }, 409)
      q.updated = Date.now()
      q.released = [...(Array.isArray(q.released) ? q.released : []), { key, by: cleanStr(body?.by, 60), at: q.updated }].slice(-20)
      await st.setJSON("quotes", [q, ...list.filter((x) => x.id !== q.id)])
      meta.quotes = Date.now(); await saveMeta()
      return json(req, { v: meta.quotes, quote: q })
    }

    if (op === "addrdel") {
      const keys = new Set((Array.isArray(body?.keys) ? body.keys : [body?.key]).map((k: any) => cleanStr(k, 200)).filter(Boolean))
      for (let attempt = 0; attempt < 6; attempt++) {
        const e = await st.getWithMetadata("addrs", { type: "json" })
        if (!e) return json(req, { v: (meta as any).addrs || 0 })
        const next = ((e.data as any[]) || []).filter((r) => !keys.has(addrKey(r)))
        const res = await st.setJSON("addrs", next, { onlyIfMatch: e.etag })
        if (res.modified) { (meta as any).addrs = Date.now(); await saveMeta(); return json(req, { v: (meta as any).addrs, n: next.length }) }
        await new Promise((r) => setTimeout(r, 120 + Math.random() * 250))
      }
      return json(req, { error: "busy" }, 409)
    }
    if (op === "courierset") {
      // Sender ("From") block on the courier label and the India Post customer ID
      const s = body?.set || {}
      const set = { name: cleanStr(s.name, 80), lines: (Array.isArray(s.lines) ? s.lines : []).slice(0, 4).map((x: any) => cleanStr(x, 120)).filter(Boolean), phone: cleanStr(s.phone, 40), email: cleanStr(s.email, 80), gstin: cleanStr(s.gstin, 20).toUpperCase(), ipCust: cleanStr(s.ipCust, 30), at: Date.now() }
      await st.setJSON("courierset", set)
      ;(meta as any).addrs = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).addrs, set })
    }
    if (op === "quotedel") {
      const id = cleanStr(body?.id, 24)
      const list: any[] = ((await st.get("quotes", { type: "json" })) as any[]) || []
      await st.setJSON("quotes", list.filter((x) => x.id !== id))
      meta.quotes = Date.now(); await saveMeta()
      return json(req, { v: meta.quotes })
    }

    if (op === "stock") {
      const mode = body?.mode === "replace" ? "replace" : "add"
      // sold labels are never loaded again from a stock sheet
      const reg = await soldReg()
      const all0 = (Array.isArray(body?.rows) ? body.rows : []).filter((r: any) => !r?.pg).map(cleanRow).filter(Boolean)
      const rows = all0.filter((r: any) => !reg[r.key]), soldOut = all0.length - rows.length
      if (!rows.length) return json(req, { error: "no_rows" }, 400)
      const map = new Map<string, any>()
      if (mode === "add") for (const r of ((await st.get("stock", { type: "json" })) as any[]) || []) map.set(r.key, r)
      let added = 0, updated = 0
      for (const r of rows) { if (map.has(r.key)) updated++; else { added++; if (mode === "add") r.__new = 1 } map.set(r.key, r) }
      if (mode === "replace") for (const r of rows) r.__new = 1
      const newKeys: string[] = [], updKeys: string[] = []
      for (const r of rows) { if (rows.length <= 1500) (r.__new ? newKeys : updKeys).push(r.key); delete r.__new }
      const all = [...map.values()]
      await st.setJSON("stock", all)
      meta.stock = Date.now(); meta.count = all.length
      // V1.10.0 remember which labels an upload brought (new / updated) so it can be opened, updated or removed later
      const hist: any = { at: meta.stock, file: cleanStr(body.file, 80), rows: rows.length, added, updated, skipped: cleanNum(body.skipped) || 0, sold: soldOut, mode }
      if (rows.length <= 1500) { hist.nk = newKeys; hist.uk = updKeys }
      meta.history = [hist, ...(meta.history || []).map((h: any, i: number) => i < 30 ? h : (({ nk, uk, ...o }) => o)(h))].slice(0, 100)
      await saveMeta()
      // a child shop's phone rebuilds its list from this upload: one step back makes it download the partner items again
      return json(req, { v: linkRole() === "child" || (meta as any).gown ? meta.stock - 1 : meta.stock, count: all.length, added, updated, sold: soldOut, history: meta.history })
    }

    if (op === "stockrow" && Array.isArray(body?.rows)) {
      // Bulk update: label details changed on many existing items at once (never adds items)
      if (!(await permOk("stockBulk"))) return json(req, { error: "bad_pin", need: "stockBulk" }, 403)
      const rows = body.rows.slice(0, 1000).filter((r: any) => !r?.pg).map(cleanRow).filter(Boolean)
      const cur: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
      const idx = new Map(cur.map((x, i) => [x.key, i]))
      let updated = 0
      const reg = await soldReg()
      for (const r of rows) { const i = idx.get(r.key); if (i != null && !reg[r.key]) { cur[i] = r; updated++ } }
      if (!updated) return json(req, { error: "no_rows" }, 400)
      await st.setJSON("stock", cur)
      meta.stock = Date.now(); meta.count = cur.length
      meta.history = [{ at: meta.stock, file: "Bulk update · " + cleanStr(body?.what, 60) + (body?.by ? " · " + cleanStr(body.by, 40) : ""), rows: updated, added: 0, updated, skipped: rows.length - updated, mode: "edit" }, ...(meta.history || [])].slice(0, 100)
      await saveMeta()
      return json(req, { v: meta.stock, count: cur.length, updated, history: meta.history })
    }

    if (op === "pattr") {
      // V1.8.4 per-item design (jewellery type) and up to 5 stone colours, kept apart from the stock sheet
      const map: any = ((await st.get("pattrs", { type: "json" })) as any) || {}
      let n = 0
      for (const [k0, v] of Object.entries(body?.map && typeof body.map === "object" ? body.map : {}).slice(0, 5000)) {
        const k = cleanStr(k0, 40).toUpperCase().replace(/[^A-Z0-9]/g, ""); if (!k) continue
        const o: any = v && typeof v === "object" ? v : {}
        const jt = cleanStr(o.jt, 60).replace(/\s+/g, " ").trim()
        const sc = Array.isArray(o.sc) ? [...new Set(o.sc.map((x: any) => cleanStr(x, 30).trim()).filter(Boolean))].slice(0, 5) : []
        const mc = cleanStr(o.mc, 40).replace(/\s+/g, " ").trim()
        const stt = Array.isArray(o.st) ? [...new Set(o.st.map((x: any) => cleanStr(x, 30).replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 8) : []
        const sk = cleanStr(o.sk, 24).replace(/\s+/g, "").trim()   // V1.8.24 shank width x thickness, e.g. 1.34x1.18
        const lst = (v: any, n: number) => Array.isArray(v) ? [...new Set(v.map((x: any) => cleanStr(x, 30).replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, n) : []
        const sh = lst(o.sh, 4), ss = lst(o.ss, 6)
        const cl = lst(Array.isArray(o.cl) ? o.cl : o.cl ? [o.cl] : [], 5)   // V1.9.15 collections (several per product; was one name)   // V1.9.2 design shape (Infinity, Heart…) and stone shape (Round, Pear…)
        // V1.9.28 extra properties set in Settings (Size, …): {id: value}
        const x: Record<string, string> = {}; if (o.x && typeof o.x === "object" && !Array.isArray(o.x)) for (const [i, t] of Object.entries(o.x).slice(0, 12)) { const id = String(i).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12), val = cleanStr(t, 40).replace(/\s+/g, " ").trim(); if (id && val) x[id] = val }
        const hasX = Object.keys(x).length > 0
        if (jt || sc.length || mc || stt.length || sk || sh.length || ss.length || cl.length || hasX) map[k] = { ...(hasX ? { x } : {}), ...(cl.length ? { cl } : {}), ...(jt ? { jt } : {}), ...(sc.length ? { sc } : {}), ...(mc ? { mc } : {}), ...(stt.length ? { st: stt } : {}), ...(sk ? { sk } : {}), ...(sh.length ? { sh } : {}), ...(ss.length ? { ss } : {}) }; else delete map[k]
        n++
      }
      await st.setJSON("pattrs", map)
      ;(meta as any).pattrs = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).pattrs, n, map })
    }
    if (op === "pname") {
      // V1.8.3 product names (e.g. "Pink Solo Ring"), kept apart from the stock sheet so a new upload never wipes them
      const map: any = ((await st.get("pnames", { type: "json" })) as any) || {}
      const src: Record<string, any> = body?.map && typeof body.map === "object" ? body.map : { [String(body?.key || "")]: body?.name }
      // V1.10.22 no two products share a name: a name already on another label (Yamie, Grand page, sold ones too) is refused
      const owner = await nameOwners(st, map), taken: any[] = []
      let n = 0
      for (const [k0, v] of Object.entries(src).slice(0, 5000)) {
        const k = cleanStr(k0, 40).toUpperCase().replace(/[^A-Z0-9]/g, ""); if (!k) continue
        const name = cleanStr(v, 80).replace(/\s+/g, " ").trim(), low = name.toLowerCase()
        if (name && map[k]?.toLowerCase() !== low) { const o = owner.get(low); if (o && o !== k) { taken.push({ key: k, name, by: o }); continue } owner.set(low, k) }
        if (name) map[k] = name; else delete map[k]
        n++
      }
      if (n) { await st.setJSON("pnames", map); (meta as any).pnames = Date.now(); await saveMeta() }
      return json(req, { v: (meta as any).pnames, n, map, taken }, taken.length && !n ? 409 : 200)
    }
    if (op === "ainame") {
      // V1.10.22 AI name suggestions from a product photo (Claude Haiku). Key: ANTHROPIC_API_KEY in Netlify only.
      const key = (Netlify.env.get("ANTHROPIC_API_KEY") || "").trim()
      if (!key) return json(req, { error: "no_ai_key" }, 400)
      const img = String(body?.img || ""), m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(img)
      if (!m || m[2].length > 4_000_000) return json(req, { error: "bad_image" }, 400)
      const owner = await nameOwners(st, ((await st.get("pnames", { type: "json" })) as any) || {})
      const lk = cleanStr(body?.key, 40).toUpperCase().replace(/[^A-Z0-9]/g, "")
      const near = (Array.isArray(body?.near) ? body.near : []).slice(0, 150).map((x: any) => cleanStr(x, 80)).filter(Boolean)
      const designs = (Array.isArray(body?.designs) ? body.designs : []).slice(0, 120).map((x: any) => cleanStr(x, 60)).filter(Boolean)
      // V1.11.19 the item group decides the stone words: only Diamond Jewellery may say "Diamond"; Tanih / CVD says "Lab-grown Diamond"; MM - GOLD PART is platinum
      const itemRaw = cleanStr(body?.item, 60), itl = itemRaw.toLowerCase()
      const grp = /diamond jewell?e?ry/.test(itl) ? "dia" : /tanih|\bcvd\b|lab ?-?grown/.test(itl) ? "lab" : /^mm\b|gold ?part|platinum/.test(itl) ? "pt" : "gold"
      const grpRule = grp === "dia" ? "This piece is from the DIAMOND JEWELLERY group: you may use the word \"Diamond\" for its stones."
        : grp === "lab" ? "This piece is from the LAB-GROWN DIAMOND JEWELLERY group: call its stones \"Lab-grown Diamond\" (never just \"Diamond\")."
        : grp === "pt" ? "This piece is PLATINUM jewellery: every name must contain the word \"Platinum\". Never call it gold. Never use the word \"Diamond\"."
        : "This piece is NOT from the diamond jewellery group: NEVER use the word \"Diamond\"."
      // V1.11.22 white stones are AAA cubic zirconia: a chosen word for them, and words never to use (Settings › AI naming)
      const czWord = cleanStr(body?.cz, 30) || "Zircon"
      const ban = [...new Set(["crystal", "glass", "fake", "imitation", "artificial", ...(Array.isArray(body?.ban) ? body.ban : []).map((x: any) => cleanStr(x, 30).toLowerCase()).filter(Boolean)])].slice(0, 40)
      const banRe = ban.length ? new RegExp("\\b(" + ban.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")s?\\b", "i") : null
      const czRule = `White or coloured stones that are not real diamonds are AAA-quality cubic zirconia: when you name the stone, use "${czWord}" (or a word for its sparkle or colour such as Brilliant, Radiant, Gleam, Ruby Red, Emerald Green). Never write "CZ", "Cubic Zirconia", "Crystal", "Glass", "Fake" or "Imitation".` + (ban.length ? `\nWords you must NEVER use in a name: ${ban.join(", ")}.` : "")
      const fixName = (x: string) => {
        let n = x.replace(/\s+/g, " ").trim()
        if (banRe && banRe.test(n)) return ""
        if (/\bcz\b|cubic zircon/i.test(n)) n = n.replace(/\bcubic zirconi?a?s?\b|\bcz\b/gi, czWord).replace(/\s+/g, " ").trim()
        if (grp === "lab") { if (/diamond/i.test(n) && !/lab/i.test(n)) n = n.replace(/\bdiamonds?\b/i, "Lab-grown Diamond") }
        else if (grp !== "dia") { if (/diamond/i.test(n)) return "" }
        if (grp === "pt" && !/platinum/i.test(n)) n = "Platinum " + n
        return n
      }
      const facts = ["Item: " + (grp === "pt" ? "Platinum jewellery" : grp === "lab" ? "Lab-grown diamond jewellery (" + itemRaw + ")" : itemRaw), "Purity: " + cleanStr(body?.purity, 20), body?.stones ? "Stones on the tag: " + cleanStr(body.stones, 120) : "", body?.collection ? "Collection: " + cleanStr(body.collection, 60) : ""].filter((x) => x && !/: $/.test(x)).join("\n")
      const free = (x: string) => { const o = owner.get(x.toLowerCase()); return !o || o === lk }
      const ask = async (avoid: string[]) => {
        const prompt = `You name jewellery products for Yamie Fine Jewellery, Kerala, India. Look at the photo of ONE piece.\n${facts}\n\nDesign list for this item — "design" MUST be copied exactly from this list (the closest one; "" only if nothing is close):\n${designs.join(" | ") || "(none)"}\n\n${grpRule}\n${czRule}\nNaming rule: [Motif] [Stone or colour] [Design or item], 2 to 4 words (5 if needed for "Lab-grown Diamond" or "Platinum"), Title Case, elegant and simple. No purity, karat, weight, price, brand or numbers. Each name must be new.\nNames already used (do not use, do not just change the plural): ${[...near, ...avoid].slice(0, 200).join(" | ") || "(none)"}\n\nReply with JSON only: {"design":"","motif":"","stones":"","colour":"","names":["","","","",""]} — 5 different names, best first.`
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000)
        try {
          const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: ac.signal, headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
            body: JSON.stringify({ model: Netlify.env.get("AI_NAME_MODEL") || "claude-haiku-5-5", max_tokens: 1200, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } }, { type: "text", text: prompt }] }] }) })
          const j: any = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(j?.error?.message || "ai_" + r.status)
          // V1.10.23 read the reply however it comes: fenced JSON, other key names, or a plain list of lines
          const txt = (j.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text || "").join("\n").replace(/```(?:json)?/gi, "")
          let o: any = {}
          const mm = /\{[\s\S]*\}/.exec(txt)
          if (mm) { try { o = JSON.parse(mm[0]) } catch { try { o = JSON.parse(mm[0].replace(/,\s*([}\]])/g, "$1")) } catch {} } }
          let names: any = o.names || o.name_options || o.suggestions || o.productNames || o.product_names
          if (typeof names === "string") names = names.split(/\s*[|,\n]\s*/)
          if (!Array.isArray(names) || !names.length) names = [...txt.matchAll(/"([A-Z][A-Za-z' -]{3,40})"/g)].map((x) => x[1]).filter((x) => !/^(design|motif|stones|colour|names)$/i.test(x))
          names = (Array.isArray(names) ? names : []).map((x: any) => (typeof x === "string" ? x : x?.name || "")).filter(Boolean)
          return { ...o, names, _raw: txt.slice(0, 300), _stop: j.stop_reason || "" }
        } finally { clearTimeout(t) }
      }
      try {
        let out: any = await ask([]), seen = new Set<string>(), names: string[] = [], dropped: string[] = []
        const take = (a: any) => { for (const x0 of Array.isArray(a) ? a : []) { const x = fixName(cleanStr(x0, 60)).slice(0, 60).trim(); if (!x || seen.has(x.toLowerCase())) continue; seen.add(x.toLowerCase()); if (free(x)) names.push(x); else dropped.push(x) } }
        take(out.names)
        // taken names never reach the phone: ask once more for new words
        if (names.length < 3) { const o2: any = await ask(dropped.concat(names)); take(o2.names); out = { ...o2, ...Object.fromEntries(Object.entries(out).filter(([, v]) => v)) } }
        return json(req, { design: cleanStr(out.design, 60), motif: cleanStr(out.motif, 40), stones: cleanStr(out.stones, 80), colour: cleanStr(out.colour, 40), names: names.slice(0, 3), dropped, raw: names.length ? "" : cleanStr(out._raw, 300), stop: out._stop || "" })
      } catch (e: any) { return json(req, { error: "ai: " + String(e?.message || e).slice(0, 120) }, 502) }
    }
    if (op === "stockrow") {
      // A manager corrects one item or adds a new one; every phone gets it at its next check
      if (body?.row?.pg) return json(req, { error: "parent_item" }, 400)
      const r = cleanRow(body?.row)
      { const reg = await soldReg(); if (r && reg[r.key]) return json(req, { error: "sold", sold: { key: r.key, ...reg[r.key] } }, 409) }
      if (!r) return json(req, { error: "bad_row" }, 400)
      const cur: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
      const i = cur.findIndex((x) => x.key === r.key)
      const isNew = i < 0
      if (!(await permOk(isNew ? "stockAdd" : "stockEdit"))) return json(req, { error: "bad_pin", need: isNew ? "stockAdd" : "stockEdit" }, 403)
      if (isNew) cur.push(r); else cur[i] = r
      await st.setJSON("stock", cur)
      meta.stock = Date.now(); meta.count = cur.length
      meta.history = [{ at: meta.stock, file: (isNew ? "New item " : "Edited ") + r.barcode + (body?.by ? " · " + cleanStr(body.by, 40) : ""), rows: 1, added: isNew ? 1 : 0, updated: isNew ? 0 : 1, skipped: 0, mode: "edit" }, ...(meta.history || [])].slice(0, 100)
      await saveMeta()
      return json(req, { v: meta.stock, count: cur.length, row: r, isNew, history: meta.history })
    }

    if (op === "stocksold") {
      // Tags of a completed sale leave the stock list (whoever closes the sale)
      const keys = new Set((Array.isArray(body?.keys) ? body.keys : []).slice(0, 200).map((k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean)) as Set<string>
      if (!keys.size) return json(req, { error: "no_keys" }, 400)
      const out: any = await sellKeys(st, meta, keys, { no: body?.no, inv: body?.inv, by: body?.by, note: body?.note })
      // V1.10.16 partner items (Grand stock shown in Yamie) are marked sold in the parent shop too
      if (linkRole() === "child") {
        const pc = await pcache(st), have = new Set(pc.rows.map((r: any) => r.key)), gk = [...keys].filter((k) => k.endsWith(GSUF) && have.has(k))
        if (gk.length) out.parent = await sellAtParent(st, gk, { no: cleanStr(body?.no, 30), inv: cleanStr(body?.inv, 40), by: cleanStr(body?.by, 40) })
      }
      return json(req, out)
    }

    if (op === "stockdel") {
      // Remove sold tags (admin)
      const keys = new Set((Array.isArray(body?.keys) ? body.keys : []).slice(0, 20000).map((k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean))
      if (!keys.size) return json(req, { error: "no_keys" }, 400)
      const cur: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
      const left = cur.filter((r) => !keys.has(r.key))
      const removed = cur.length - left.length
      await st.setJSON("stock", left)
      meta.stock = Date.now(); meta.count = left.length
      meta.history = [{ at: meta.stock, file: cleanStr(body.note, 80) || "Sold tags removed", rows: removed, added: 0, updated: 0, removed, skipped: 0, mode: "sold" }, ...(meta.history || [])].slice(0, 100)
      await saveMeta()
      return json(req, { v: meta.stock, count: left.length, removed, history: meta.history })
    }

    if (op === "pubrates") {
      // Publish the day's rates: the Grand Jewellers kiosk and the Yamie Shopify store (rate metafields)
      const rin = body?.rates || {}, pick = (v: any) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : null }
      const rates: Record<string, number> = {}
      for (const [k, src] of [["r22", "22k"], ["r18", "18k"], ["r14", "14k"], ["r9", "9k"], ["platinum", "platinum"], ["silver", "silver"]]) { const v = pick(rin[src]); if (v) rates[k] = v }
      if (!rates.r22) return json(req, { error: "no_rates" }, 400)
      const out: any = {}
      if (body?.kiosk) {
        const pin = process.env.KIOSK_RATES_PIN, url = process.env.KIOSK_URL || "https://grandjewellers.com"
        if (!pin) out.kiosk = { ok: false, msg: "Not set up: add KIOSK_RATES_PIN in Netlify" }
        else try {
          // the kiosk replaces its whole list: keep its own rate for anything not set today (e.g. silver)
          let keep: Record<string, number> = {}
          try { const g: any = await (await fetch(url + "/api/kiosk-rates")).json(); for (const k of ["r22", "r18", "r14", "r9", "silver", "platinum"]) if (typeof g?.[k] === "number" && g[k] > 0) keep[k] = g[k] } catch (e) { }
          const r = await fetch(url + "/api/kiosk-rates", { method: "POST", headers: { "content-type": "application/json", "x-admin-pin": pin }, body: JSON.stringify({ pin, ...keep, ...rates }) })
          out.kiosk = r.ok ? { ok: true, msg: "Kiosk updated" } : { ok: false, msg: r.status === 401 ? "Kiosk PIN is wrong" : "Kiosk said " + r.status }
        } catch (e) { out.kiosk = { ok: false, msg: "Kiosk not reachable" } }
      }
      if (body?.shopify) {
        const dom = (process.env.SHOPIFY_STORE_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "")
        try {
          if (!dom) throw new Error("Not set up: add SHOPIFY_STORE_DOMAIN in Netlify")
          const { gql } = await shopifyApi()
          const shopId = (await gql("{ shop { id } }"))?.shop?.id
          const keys: Record<string, string> = { r22: "gold_rate_22k", r18: "gold_rate_18k", r14: "gold_rate_14k", r9: "gold_rate_9k", platinum: "gold_rate_platinum", silver: "gold_rate_silver" }
          const metafields = Object.entries(rates).map(([k, v]) => ({ ownerId: shopId, namespace: "custom", key: keys[k], type: "single_line_text_field", value: String(v) }))
          const d = await gql("mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{ message } } }", { m: metafields })
          const ue = d?.metafieldsSet?.userErrors || []
          out.shopify = ue.length ? { ok: false, msg: ue[0].message } : { ok: true, msg: "Shopify rates updated" }
        } catch (e: any) { out.shopify = { ok: false, msg: String(e?.message || e) } }
      }
      return json(req, out)
    }

    if (op === "coins") {
      const e = body?.entry || {}
      const W = [1, 2, 4, 8]
      const p: Record<string, number> = {}, o: Record<string, number> = {}
      for (const w of W) { const a = cleanNum(e?.p?.[w]); if (a > 0) p[w] = a; const b = cleanNum(e?.o?.[w]); if (b > 0) o[w] = b }
      if (!Object.keys(p).length) return json(req, { error: "bad_coins" }, 400)
      const entry = { id: cleanStr(e.id, 20) || Math.random().toString(36).slice(2, 9), at: cleanNum(e.at) || Date.now(), by: cleanStr(e.by, 40),
        br: cleanNum(e.br), r22: cleanNum(e.r22), margin: cleanNum(e.margin), round: cleanNum(e.round), mode: cleanStr(e.mode, 4), gst: cleanNum(e.gst), p, o }
      const log: any[] = ((await st.get("coins", { type: "json" })) as any[]) || []
      const next = [entry, ...log.filter((x) => x.id !== entry.id)].sort((a, b) => b.at - a.at).slice(0, 1000)
      await st.setJSON("coins", next)
      ;(meta as any).coins = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).coins, entry })
    }

    if (op === "coindel") {
      const id = cleanStr(body?.id, 20)
      const log: any[] = ((await st.get("coins", { type: "json" })) as any[]) || []
      await st.setJSON("coins", log.filter((x) => x.id !== id))
      ;(meta as any).coins = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).coins })
    }

    if (op === "plists") {
      // V1.9.5 the choice lists for product properties, edited in Settings: collection, design (grouped), shape, stone shape, stone type, stone colour, metal colour
      const L: any = body?.lists && typeof body.lists === "object" ? body.lists : {}
      const str = (x: any, n = 40) => cleanStr(x, n).replace(/\s+/g, " ").trim()
      const uniq = (a: any[], f: (x: any) => string) => { const seen = new Set<string>(); return a.filter((x) => { const k = f(x).toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true }) }
      const names = (a: any) => uniq((Array.isArray(a) ? a : []).map((x: any) => str(x)), (x) => x).slice(0, 200)
      const col = (c: any) => { const v = String(c || "").trim(); return /^#[0-9a-f]{3,8}$/i.test(v) || /^(linear|conic|radial)-gradient\([#0-9a-z ,.%()-]{1,300}\)$/i.test(v) ? v : "#bbbbbb" }
      const swatch = (a: any) => uniq((Array.isArray(a) ? a : []).map((x: any) => [str(Array.isArray(x) ? x[0] : x), col(Array.isArray(x) ? x[1] : "")]), (x) => x[0]).slice(0, 60)
      const out: any = { by: cleanStr(body?.by, 40), at: Date.now() }
      for (const k of ["cl", "sh", "ss", "st"]) if (k in L) out[k] = names(L[k])
      for (const k of ["sc", "mc"]) if (k in L) out[k] = swatch(L[k])
      if ("ui" in L && L.ui && typeof L.ui === "object") {   // V1.9.8 bulk update filters / fields (order + hidden) and the top bar
        const keys = (a: any) => [...new Set((Array.isArray(a) ? a : []).map((x: any) => String(x || "")).filter((x: string) => /^[A-Za-z]{1,20}$/.test(x)))].slice(0, 80)
        out.ui = { bkF: keys(L.ui.bkF), bkFoff: keys(L.ui.bkFoff), bkC: keys(L.ui.bkC), bkCoff: keys(L.ui.bkCoff), sf: keys(L.ui.sf), sfOff: keys(L.ui.sfOff), top: L.ui.top === "hide" ? "hide" : "show" }
      }
      // V1.9.28 extra product properties: [{id, n, o:[choices]}]
      if ("xp" in L) out.xp = (Array.isArray(L.xp) ? L.xp : []).map((p: any) => ({ id: String(p?.id || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12), n: str(p?.n, 30), o: names(p?.o).slice(0, 200), g: (() => { const o: Record<string, string[]> = {}; if (p?.g && typeof p.g === "object" && !Array.isArray(p.g)) for (const [k, v] of Object.entries(p.g).slice(0, 30)) { const kk = str(k, 40), vv = names(v).slice(0, 200); if (kk && vv.length) o[kk] = vv } return o })(), gl: (() => { const o: Record<string, string> = {}; if (p?.gl && typeof p.gl === "object" && !Array.isArray(p.gl)) for (const [k, v] of Object.entries(p.gl).slice(0, 30)) { const kk = str(k, 40), vv = str(v, 20); if (kk && vv) o[kk] = vv } return o })() })).filter((p: any) => p.id && p.n).filter((p: any, i: number, a: any[]) => a.findIndex((q: any) => q.id === p.id) === i).slice(0, 10)
      // V1.9.23 design group -> item names it is used for
      if ("jtl" in L && L.jtl && typeof L.jtl === "object" && !Array.isArray(L.jtl)) { const o: Record<string, string[]> = {}; for (const [g, v] of Object.entries(L.jtl).slice(0, 30)) { const k = str(g, 40); if (k) o[k] = names(v).slice(0, 100) } out.jtl = o }
      if ("jt" in L) out.jt = uniq((Array.isArray(L.jt) ? L.jt : []).map((g: any) => [str(Array.isArray(g) ? g[0] : "", 40), names(Array.isArray(g) ? g[1] : [])]), (g) => g[0]).filter((g: any) => g[0]).slice(0, 30)
      const prev: any = (await st.get("plists", { type: "json" })) || {}
      const next = { ...prev, ...out }
      await st.setJSON("plists", next)
      ;(meta as any).plists = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).plists, lists: next })
    }
    if (op === "coinset") {
      const c = body?.set || {}
      const set = { margin: Math.max(-50, Math.min(100, cleanNum(c.margin))), round: [1, 5, 10, 50, 100].includes(cleanNum(c.round)) ? cleanNum(c.round) : 50, mode: c.mode === "near" ? "near" : "up",
        disc: (Array.isArray(c.disc) ? c.disc : []).map((x: any) => cleanStr(x, 160)).filter(Boolean).slice(0, 10), by: cleanStr(c.by, 40), at: Date.now() }
      await st.setJSON("coinset", set)
      ;(meta as any).coins = Date.now(); await saveMeta()
      return json(req, { v: (meta as any).coins, set })
    }

    if (op === "ratelog") {
      // One-time seeding of rate history from a phone (admin)
      const log = (Array.isArray(body?.log) ? body.log : []).map((e: any) => ({ id: cleanStr(e?.id, 20), at: cleanNum(e?.at) || 0, day: cleanStr(e?.day, 10), rates: cleanRates(e?.rates) })).filter((e: any) => e.id && e.at && e.rates["22k"])
      const cur: any[] = ((await st.get("rates", { type: "json" })) as any[]) || []
      const byId = new Map(cur.map((e) => [e.id, e]))
      for (const e of log) byId.set(e.id, e)
      const next = [...byId.values()].sort((a, b) => b.at - a.at).slice(0, 500)
      await st.setJSON("rates", next)
      meta.rates = Date.now(); await saveMeta()
      return json(req, { v: meta.rates })
    }

    if (op === "cpbg") {
      const b = body?.brand === "grand" ? "grand" : "yamie", sl = body?.slot === "m" ? "m" : "d", d = String(body?.img || "")
      if (!d) { await st.delete(`cpbg/${b}/${sl}`); return json(req, { ok: 1 }) }
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(d) || d.length > 2_800_000) return json(req, { error: "bad_image" }, 400)
      await st.set(`cpbg/${b}/${sl}`, d)
      return json(req, { ok: 1, v: Date.now() })
    }
    if (op === "settings") {
      const s = body?.settings || {}
      const out = {
        gst: Number.isFinite(Number(s.gst)) ? Number(s.gst) : 3,
        huid: Number.isFinite(Number(s.huid)) ? Number(s.huid) : 80,
        mkView: ((v: any) => ({ mbd: v?.mbd !== false, mad: v?.mad !== false, stone: v?.stone === true, dia: v?.dia !== false, item: v?.item !== false, desc: v?.desc !== false, intro: cleanStr(v?.intro, 600) }))(s?.mkView),
        mkTable: {
          cz: (Array.isArray(s?.mkTable?.cz) ? s.mkTable.cz : []).slice(0, 200).map((x: any) => ({ purity: cleanStr(x?.purity, 12), slab: cleanStr(x?.slab, 40), mbd: cleanStr(x?.mbd, 20), mad: cleanStr(x?.mad, 20), rate: cleanStr(x?.rate, 20), cat: cleanStr(x?.cat, 40), desc: cleanStr(x?.desc, 160) })),
          dia: (Array.isArray(s?.mkTable?.dia) ? s.mkTable.dia : []).slice(0, 200).map((x: any) => ({ purity: cleanStr(x?.purity, 12), slab: cleanStr(x?.slab, 40), mbd: cleanStr(x?.mbd, 20), mad: cleanStr(x?.mad, 20), rate: cleanStr(x?.rate, 20), cat: cleanStr(x?.cat, 40), desc: cleanStr(x?.desc, 160) })),
        },
        // V1.11.25 diamond ₹ per carat by the weight of one stone, natural and lab-grown (CZ converter)
        diaCard: s?.diaCard && typeof s.diaCard === "object" ? Object.fromEntries(["natural", "lab"].map((k) => [k, (Array.isArray(s.diaCard[k]) ? s.diaCard[k] : []).slice(0, 60).map((x: any) => ({ upto: Number(x?.upto) > 0 ? Number(x.upto) : "", rate: Math.max(0, Number(x?.rate) || 0) })).filter((x: any) => x.rate > 0)])) : null,
        cats: cleanCats(s?.cats),
        mkEdit: s?.mkEdit === "all" ? "all" : "admin",
        showImg: s?.showImg !== false,
        ui: ["iosBrand", "iosTrue", "android"].includes(s?.ui) ? s.ui : "iosBrand",
        accent: ["brand", "blue", "maroon", "gold", "emerald", "navy", "rose", "wine", "ruby", "coral", "copper", "bronze", "olive", "forest", "teal", "ocean", "sapphire", "indigo", "violet", "plum", "magenta", "slate", "charcoal"].includes(s?.accent) ? s.accent : "brand",
        // V1.8.21 Shop tab links (website, catalogues, collections, pages)
        webLinks: Array.isArray(s?.webLinks) ? s.webLinks.slice(0, 300).map((x: any) => ({ id: cleanStr(x?.id, 40) || "l" + Math.random().toString(36).slice(2, 9), t: cleanStr(x?.t, 80), u: /^https?:\/\//i.test(String(x?.u || "")) ? cleanStr(x.u, 500) : "", k: ["site", "catalogue", "collection", "page", "product", "offer", "other"].includes(x?.k) ? x.k : "other", n: cleanStr(x?.n, 120) })).filter((x: any) => x.u) : null,
        // V1.8.20 the shop's picture card: which details, in which order (admin)
        shCard: s?.shCard && typeof s.shCard === "object" ? { f: (Array.isArray(s.shCard.f) ? s.shCard.f : []).filter((x: any) => typeof x === "string" && /^\w{1,20}$/.test(x)).slice(0, 40), order: (Array.isArray(s.shCard.order) ? s.shCard.order : []).filter((x: any) => typeof x === "string" && /^\w{1,20}$/.test(x)).slice(0, 40), at: Number(s.shCard.at) || Date.now() } : null,
        rpCard: s?.rpCard && typeof s.rpCard === "object" ? { f: (Array.isArray(s.rpCard.f) ? s.rpCard.f : []).filter((x: any) => typeof x === "string" && /^\w{1,20}$/.test(x)).slice(0, 40), order: (Array.isArray(s.rpCard.order) ? s.rpCard.order : []).filter((x: any) => typeof x === "string" && /^\w{1,20}$/.test(x)).slice(0, 40), ph: ["lg", "md", "sm"].includes(String(s.rpCard.ph)) ? String(s.rpCard.ph) : "md", at: Number(s.rpCard.at) || Date.now() } : null,
        tabHide: Object.fromEntries(Object.entries(s?.tabHide && typeof s.tabHide === "object" ? s.tabHide : {}).slice(0, 20).filter(([k]) => /^[\w-]{1,40}$/.test(k)).map(([k, v]) => [k, (Array.isArray(v) ? v : []).filter((x: any) => ["tabDash", "tabScan", "tabFind", "tabQuote", "tabQuotes", "tabOrders", "tabRep", "tabShop", "tabRates", "tabCoins", "tabCourier", "tabSet"].includes(x) && !(k === "admin" && x === "tabSet"))])),
        footHide: Object.fromEntries(Object.entries(s?.footHide && typeof s.footHide === "object" ? s.footHide : {}).slice(0, 20).filter(([k]) => /^[\w-]{1,40}$/.test(k)).map(([k, v]) => [k, (Array.isArray(v) ? v : []).filter((x: any) => ["tabDash", "tabScan", "tabFind", "tabQuote", "tabQuotes", "tabOrders", "tabRep", "tabShop", "tabRates", "tabCoins", "tabCourier", "tabSet"].includes(x))])),
        apprOn: s?.apprOn !== false,
        // V1.9.41 which quote system the shop uses: the cart (default) or the original step-by-step quote
        qMode: s?.qMode === "steps" ? "steps" : "cart",
        linkAuto: s?.linkAuto !== false,
        preDayMax: [1, 2, 3, 7, 15, 31, 90, 365].includes(Number(s?.preDayMax)) ? Number(s.preDayMax) : 7,   // V1.11.31 how many days back staff with the permission may date a sale
        quoteView: s?.quoteView === "all" ? "all" : "own",
        finalAsk: s?.finalAsk !== false,   // V1.9.86 closing a sale asks for the final amount offered (admin switch)   // V1.9.83 Checkout: staff see all quotations, or only their own
        auditOn: s?.auditOn !== false,   // V1.9.81 Daily audit on / off (admin)   // V1.9.72 re-price customer links when the day's rates change
        // V1.9.45 cart: confirm without a customer number; default customer name
        cartNoPh: s?.cartNoPh === true, cartDefName: cleanStr(s?.cartDefName ?? "Gold Sales", 40).trim() || "Gold Sales",
        // V1.9.35 customer web link page look, per shop
        cpage: Object.fromEntries(["yamie", "grand"].map((b) => [b, cleanCp(s?.cpage?.[b])])),
        // V1.9.34 each shop's own address for customer web links
        look: Object.fromEntries(["yamie", "grand"].map((b) => { const v = String(s?.look?.[b] || ""); return [b, /^https:\/\/[a-z0-9.-]{3,80}$/i.test(v) ? v.toLowerCase() : ""] })),
        // Special promotions (admin): applied to every quote while running
        // Pricing rules (admin): making / wastage / labour, fair value and diamond rate by purity, weight, type, supplier, NLC…
        priceRules: (Array.isArray(s?.priceRules) ? s.priceRules : []).slice(0, 80).map((r: any) => ({
          id: cleanStr(r?.id, 24), name: cleanStr(r?.name, 60), on: r?.on !== false, mode: r?.mode === "fill" ? "fill" : "over",
          pur: (Array.isArray(r?.pur) ? r.pur : []).filter((x: any) => ["24k", "22k", "18k", "14k", "9k", "platinum", "silver"].includes(x)),
          wMin: cleanNum(r?.wMin), wMax: cleanNum(r?.wMax), nlcMin: cleanNum(r?.nlcMin), nlcMax: cleanNum(r?.nlcMax),
          cats: (Array.isArray(r?.cats) ? r.cats : []).filter((x: any) => typeof x === "string" && /^[A-Z]{2,4}$/.test(x)).slice(0, 40),
          names: (Array.isArray(r?.names) ? r.names : []).map((x: any) => cleanStr(x, 80).toLowerCase()).filter(Boolean).slice(0, 60),
          subs: (Array.isArray(r?.subs) ? r.subs : []).map((x: any) => cleanStr(x, 80).toLowerCase()).filter(Boolean).slice(0, 60),
          imp: ["", "yes", "no"].includes(r?.imp) ? r.imp : "",
          mkt: ["", "pct", "pergram", "fixed", "none"].includes(r?.mkt) ? r.mkt : "", sup: cleanStr(r?.sup, 40), pre: cleanStr(r?.pre, 12),
          dia: ["", "yes", "no"].includes(r?.dia) ? r.dia : "",
          mkType: ["", "pct", "pergram", "fixed"].includes(r?.mkType) ? r.mkType : "", mkVal: cleanNum(r?.mkVal),
          fvaType: ["", "pct", "fixed"].includes(r?.fvaType) ? r.fvaType : "", fvaVal: cleanNum(r?.fvaVal), diaRate: cleanNum(r?.diaRate),
        })).filter((r: any) => r.id && r.name),
        // V1.9.94 special fair value systems (e.g. Featherlite 9K): % of the gold rate + Rs per gram + Rs per piece, for a purity / weight range / item names
        fvaSys: Array.isArray(s?.fvaSys) ? s.fvaSys.slice(0, 30).map((x: any) => ({
          id: cleanStr(x?.id, 24), name: cleanStr(x?.name, 40).replace(/\s+/g, " ").trim(), on: x?.on !== false, auto: x?.auto !== false,
          pur: (Array.isArray(x?.pur) ? x.pur : []).filter((v: any) => ["24k", "22k", "18k", "14k", "9k", "platinum", "silver"].includes(v)),
          wBy: x?.wBy === "nw" ? "nw" : "gw", wMin: cleanNum(x?.wMin), wMax: cleanNum(x?.wMax),
          names: (Array.isArray(x?.names) ? x.names : []).map((v: any) => cleanStr(v, 60).toLowerCase().trim()).filter(Boolean).slice(0, 30),
          basis: x?.basis === "wt" ? "wt" : x?.basis === "gram" ? "gram" : "",   // V1.9.97 % of 1 gram rate per piece, or % of gold value
          rnd: [0, 10, 50, 100].includes(+x?.rnd) ? +x.rnd : 0,   // round the making down to
          jw: (Array.isArray(x?.jw) ? x.jw : []).filter((v: any) => ["gold", "diamond", "lab", "platinum"].includes(v)),   // V1.9.96 gold / diamond / lab-grown jewellery
          exNames: (Array.isArray(x?.exNames) ? x.exNames : []).map((v: any) => cleanStr(v, 60).toLowerCase().trim()).filter(Boolean).slice(0, 30),   // V1.9.95 except these item names / types
          pct: Math.max(0, cleanNum(x?.pct) || 0), pg: Math.max(0, cleanNum(x?.pg) || 0), pc: Math.max(0, cleanNum(x?.pc) || 0),
        })).filter((x: any) => x.id && x.name) : null,
        // V1.10.3 Price Check colours and savings emoji
        pcTheme: s?.pcTheme && typeof s.pcTheme === "object" ? Object.fromEntries(Object.entries(s.pcTheme).slice(0, 20).map(([k, v]: any) => [cleanStr(k, 12), k === "sparkle" ? v !== false : k === "kl" ? (v === 1 ? 1 : "") : k === "emoji" ? cleanStr(v, 12) : /S$/.test(k) ? (["solid", "soft"].includes(v) ? v : "") : /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : ""]).filter(([k, v]: any) => k && v !== "")) : null,
        promos: (Array.isArray(s?.promos) ? s.promos : []).slice(0, 20).map((x: any) => ({
          id: cleanStr(x?.id, 24), name: cleanStr(x?.name, 60), msg: cleanStr(x?.msg, 300), on: x?.on !== false,
          from: /^\d{4}-\d{2}-\d{2}$/.test(x?.from || "") ? x.from : "", to: /^\d{4}-\d{2}-\d{2}$/.test(x?.to || "") ? x.to : "",
          basis: ["all", "value", "weight", "diamond"].includes(x?.basis) ? x.basis : "all", min: Math.max(0, cleanNum(x?.min) || 0),
          kind: ["mkPct", "diaPct", "goldPg", "flat", "valPct"].includes(x?.kind) ? x.kind : "mkPct", val: Math.max(0, cleanNum(x?.val) || 0),
          sale: ["any", "store", "online"].includes(x?.sale) ? x.sale : "any",
        })).filter((x: any) => x.id && x.name),
        // Making conventions per item type and purity (making, fair value, note) and the label check after a scan
        mkConv: (Array.isArray(s?.mkConv) ? s.mkConv : []).slice(0, 400).map((x: any) => ({
          code: /^[A-Z]{2,4}$/.test(x?.code || "") ? x.code : "", pur: ["", "24k", "22k", "18k", "14k", "9k", "platinum", "silver"].includes(x?.pur) ? x.pur : "",
          name: cleanStr(x?.name, 80), sub: cleanStr(x?.sub, 80), sup: cleanStr(x?.sup, 40),
          mk: cleanStr(x?.mk, 20), fva: cleanStr(x?.fva, 20), note: cleanStr(x?.note, 120),
        })).filter((x: any) => x.mk || x.fva || x.note),
        // V1.8.12 supplier list
        suppliers: (() => { const seen = new Set(); return (Array.isArray(s?.suppliers) ? s.suppliers : []).slice(0, 1000).map((x: any) => ({ name: cleanStr(x?.name, 40).replace(/\s+/g, " ").trim(), full: cleanStr(x?.full, 80), phone: cleanStr(x?.phone, 20), note: cleanStr(x?.note, 120) })).filter((x: any) => { const k = x.name.toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true }) })(),
        chkOn: s?.chkOn !== false,
        pdHide: (Array.isArray(s?.pdHide) ? s.pdHide : []).filter((x: any) => typeof x === "string" && /^[a-zA-Z]{1,16}$/.test(x)).slice(0, 30),
        showRates: Array.isArray(s?.showRates) ? s.showRates.filter((x: any) => ["22k", "18k", "14k", "9k", "platinum", "silver"].includes(x)) : null,
      }
      // Keep the parts this user may not change
      const prev: any = (await st.get("settings", { type: "json" })) || {}
      if (!s?.diaCard && prev.diaCard) (out as any).diaCard = prev.diaCard   // a phone on an older version does not know the diamond rates
      const keep = (perm: string, keys: string[]) => { if (!roleHas(role, perm)) keys.forEach((k) => { if (k in prev) (out as any)[k] = prev[k] }) }
      keep("charges", ["gst", "huid"]); keep("mkHelper", ["mkTable", "mkConv", "chkOn", "mkView", "diaCard"]); keep("suppliers", ["suppliers"]); keep("itemCodes", ["cats"]); keep("ratesShown", ["showRates"]); keep("imgShow", ["showImg", "mkEdit"]); keep("theme", ["ui", "accent", "shCard", "rpCard", "pcTheme"]); keep("webLinks", ["webLinks", "linkAuto"]); keep("pdRows", ["pdHide"]); keep("footer", ["tabHide", "footHide"]); keep("apprSet", ["apprOn"]); keep("promos", ["promos"]); keep("rules", ["priceRules", "fvaSys"])
      if (role !== "admin") { if ("auditOn" in prev) (out as any).auditOn = prev.auditOn; else delete (out as any).auditOn }
      if (role !== "admin") { if ("quoteView" in prev) (out as any).quoteView = prev.quoteView; else delete (out as any).quoteView }
      if (role !== "admin") { if ("finalAsk" in prev) (out as any).finalAsk = prev.finalAsk; else delete (out as any).finalAsk }
      await st.setJSON("settings", out)
      meta.settings = Date.now(); await saveMeta()
      return json(req, { v: meta.settings })
    }

    if (op === "users") {
      let nextRoles = roles
      if (Array.isArray(body?.roles) && roleHas(role, "roles")) {
        const seen = new Set<string>()
        nextRoles = body.roles.slice(0, 30).map((r: any) => ({
          id: cleanStr(r?.id, 24).toLowerCase().replace(/[^a-z0-9_-]/g, ""),
          name: cleanStr(r?.name, 30),
          perms: (Array.isArray(r?.perms) ? r.perms : []).filter((x: any) => PERMS.includes(x)),
        })).filter((r: any) => r.id && r.id !== "admin" && r.name && !seen.has(r.id) && seen.add(r.id))
      }
      const roleIds = new Set(["admin", ...nextRoles.map((r: any) => r.id)])
      const list = (Array.isArray(body?.users) ? body.users : []).slice(0, 200).map((u: any) => {
        const prev = users.find((x) => x.id === u?.id)
        return {
          id: cleanStr(u?.id, 24),
          name: cleanStr(u?.name, 40),
          username: cleanStr(u?.username, 30).trim().toLowerCase().replace(/[^a-z0-9._-]/g, ""),
          role: roleIds.has(u?.role) ? u.role : roleIds.has("staff") ? "staff" : [...roleIds][1] || "admin",
          active: u?.active !== false,
          // "See all quotes" is set by an admin only
          seeAll: role === "admin" ? !!u?.seeAll : !!prev?.seeAll,
          // keep the stored PIN if this phone did not send one (admin hashes are not sent to staff phones)
          salt: /^[0-9a-f]{32}$/.test(u?.salt || "") ? u.salt : prev?.salt,
          hash: /^[0-9a-f]{64}$/.test(u?.hash || "") ? u.hash : prev?.hash,
        }
      }).filter((u: any) => u.id && u.username && u.salt && u.hash)
      const names = new Set(list.map((u: any) => u.username))
      if (names.size !== list.length) return json(req, { error: "duplicate_username" }, 400)
      if (!list.some((u: any) => u.role === "admin" && u.active)) return json(req, { error: "need_admin" }, 400)
      if (roleHas(role, "users")) await st.setJSON("users", list)
      if (Array.isArray(body?.roles) && roleHas(role, "roles")) await st.setJSON("roles", nextRoles)
      meta.users = Date.now(); await saveMeta()
      return json(req, { v: meta.users })
    }

    return json(req, { error: "bad_op" }, 400)
  } catch (e) {
    console.error("sync error", op, e)
    return json(req, { error: "server" }, 500)
  }
}

export const config: Config = { path: "/api/sync", method: ["GET", "POST", "OPTIONS"] }

// Shopify Admin API for the store in SHOPIFY_STORE_DOMAIN (token, or client id + secret). Secrets stay in Netlify.
async function shopifyApi() {
  const dom = (process.env.SHOPIFY_STORE_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  if (!dom) throw new Error("Not set up: add SHOPIFY_STORE_DOMAIN in Netlify")
  let token = process.env.SHOPIFY_ADMIN_TOKEN || ""
  if (!token) {
    const id = process.env.SHOPIFY_CLIENT_ID, sec = process.env.SHOPIFY_CLIENT_SECRET
    if (!id || !sec) throw new Error("Not set up: add SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET in Netlify")
    const tr = await fetch(`https://${dom}/admin/oauth/access_token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: sec }).toString() })   // V1.9.22 form body, as in Shopify's client-credentials guide
    const tj: any = await tr.json().catch(() => ({}))
    if (!tr.ok || !tj.access_token) throw new Error("Shopify login failed (" + tr.status + ")")
    token = tj.access_token
  }
  const gql = async (query: string, variables?: any) => {
    const r = await fetch(`https://${dom}/admin/api/2025-01/graphql.json`, { method: "POST", headers: { "content-type": "application/json", "x-shopify-access-token": token }, body: JSON.stringify({ query, variables }) })
    const j: any = await r.json().catch(() => ({}))
    if (!r.ok || j.errors) throw new Error("Shopify error " + r.status + (j?.errors ? ": " + JSON.stringify(j.errors).slice(0, 160) : ""))
    return j.data
  }
  return { gql, dom }
}
const IMG_MAX = 6

// V1.10.22 every product name in this shop (pnames map, stock sheet names, own Grand products), lower case → label
async function nameOwners(st: any, map: any) {
  const o = new Map<string, string>()
  for (const [k, v] of Object.entries(map || {})) if (v) o.set(String(v).toLowerCase(), k)
  const stock: any[] = ((await st.get("stock", { type: "json" })) as any[]) || [], own: any[] = ((await st.get("gown", { type: "json" })) as any[]) || []
  for (const r of [...stock, ...own]) { const v = String(r?.pname || "").trim().toLowerCase(); if (v && !o.has(v) && !(map && map[r.key])) o.set(v, r.key) }
  return o
}
// ===== V1.10.16 partner shops =====
// A parent shop (Grand) picks some of its stock to show in a child shop's app (Yamie). Both sites need the same
// SHOP_LINK_KEY env (12+ characters); the child also needs PARENT_SHOP_URL (the parent's Price Check web address).
// Partner items reach the child's phones as stock rows with key + "G", label no. + "-G" and pg: 1; photos are read from the parent.
const GSUF = "G"
const linkKey = () => (Netlify.env.get("SHOP_LINK_KEY") || "").trim()
const parentUrl = () => (Netlify.env.get("PARENT_SHOP_URL") || "").trim().replace(/\/+$/, "")
const linkRole = () => (linkKey().length >= 12 ? (parentUrl() ? "child" : "parent") : "")
async function parentCall(op: string, body?: any, ms = 20000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms)
  try {
    const r = await fetch(parentUrl() + "/api/sync?op=" + op, { method: body ? "POST" : "GET", headers: { "x-link-key": linkKey(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: ac.signal })
    const j: any = await r.json().catch(() => ({}))
    if (!r.ok) throw Object.assign(new Error(j?.error || "http_" + r.status), { status: r.status })
    return j
  } finally { clearTimeout(t) }
}
async function ownPcat(st: any): Promise<Record<string, any>> { return ((await st.get("pcat", { type: "json" })) as any) || {} }
async function setPcat(st: any, meta: any, body: any) {
  const pk = await ownPcat(st), by = cleanStr(body?.by, 60), now = Date.now()
  const clean = (a: any) => (Array.isArray(a) ? a : []).slice(0, 3000).map((k: any) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean)
  for (const k of clean(body?.del)) delete pk[k]
  for (const k of clean(body?.add)) if (!pk[k] && Object.keys(pk).length < 3000) pk[k] = { at: now, by }
  await st.setJSON("pcat", pk); meta.pcat = now; await st.setJSON("meta", meta)
  return Object.keys(pk)
}
function withP(pc: any, idx: any, n: any) {
  if (!pc) return { idx, n }
  return { idx: { ...idx, ...pc.idx }, n: { ...n, ...pc.n } }
}
// The child's copy of the parent's picked items, refreshed at most every 90 s. Versions change only when the content does.
async function pcache(st: any, force = false): Promise<any> {
  const c: any = ((await st.get("pcache", { type: "json" })) as any) || { at: 0, v: 0, iv: 0, rows: [], idx: {}, n: {}, h: "", ih: "", q: [] }
  c.rows ||= []; c.idx ||= {}; c.n ||= {}; c.q ||= []
  if (linkRole() !== "child") return { ...c, rows: [], idx: {}, n: {} }
  if (!force && Date.now() - c.at < 90_000) return c
  try {
    // sales waiting to reach the parent go first
    if (c.q.length) { const left: any[] = []; for (const s of c.q) { try { await parentCall("lk_sold", s, 15000) } catch { left.push(s) } } c.q = left }
    const j = await parentCall("lk_cat", undefined, force ? 25000 : 10000)
    const hide = new Set(c.q.flatMap((s: any) => (s.keys || []).map((k: string) => k + GSUF)))
    const rows = (Array.isArray(j.rows) ? j.rows : []).map((r: any) => ({ ...r, key: r.key + GSUF, barcode: (r.barcode || r.key) + "-" + GSUF, label: r.label || r.key, pg: 1 })).filter((r: any) => !hide.has(r.key))
    const idx: any = {}, n: any = {}
    for (const k of Object.keys(j.idx || {})) idx[k + GSUF] = j.idx[k]
    for (const k of Object.keys(j.n || {})) n[k + GSUF] = j.n[k]
    const h = await sha(JSON.stringify(rows)), ih = await sha(JSON.stringify([idx, n])), now = Date.now()
    const out = { at: now, v: h === c.h ? c.v || now : now, iv: ih === c.ih ? c.iv || now : now, rows, idx, n, h, ih, q: c.q, err: "" }
    await st.setJSON("pcache", out)
    return out
  } catch (e: any) {
    c.at = Date.now() - 60_000; c.err = String(e?.message || e).slice(0, 120)
    try { await st.setJSON("pcache", c) } catch {}
    return c
  }
}
async function sellAtParent(st: any, gk: string[], info: any) {
  const keys = gk.map((k) => k.slice(0, -GSUF.length)), s = { keys, ...info, shop: "Yamie" }
  const c: any = await pcache(st)
  let ok = false, err = ""
  try { await parentCall("lk_sold", s, 15000); ok = true } catch (e: any) { err = String(e?.message || e); c.q = [...(c.q || []), s].slice(-200) }
  // gone from every phone of this shop straight away
  const drop = new Set(gk); c.rows = (c.rows || []).filter((r: any) => !drop.has(r.key)); c.v = Date.now(); c.h = ""
  await st.setJSON("pcache", c)
  return { ok, n: keys.length, err }
}
async function sellKeys(st: any, meta: any, keys: Set<string>, info: any) {
  // every label of the sale goes on the sold register (even one missing from the stock list)
  const reg: any = ((await st.get("sold", { type: "json" })) as any) || {}, now = Date.now()
  for (const k of keys) if (!reg[k]) reg[k] = { at: now, no: cleanStr(info?.no, 30), inv: cleanStr(info?.inv, 40), by: cleanStr(info?.by, 40) }
  await st.setJSON("sold", reg); meta.sold = now
  const cur: any[] = ((await st.get("stock", { type: "json" })) as any[]) || []
  const left = cur.filter((r) => !keys.has(r.key)), removed = cur.length - left.length
  if (removed) {
    await st.setJSON("stock", left)
    meta.stock = Date.now(); meta.count = left.length
    meta.history = [{ at: meta.stock, file: cleanStr(info?.note, 80) || "Sold", rows: removed, added: 0, updated: 0, removed, skipped: 0, mode: "sold" }, ...(meta.history || [])].slice(0, 100)
  }
  await st.setJSON("meta", meta)
  return { v: meta.stock, count: left.length, removed, sv: meta.sold, history: meta.history }
}
const imgPath = (k: string, i: number) => (i <= 1 ? "img/" + k : "img/" + k + "/" + i)

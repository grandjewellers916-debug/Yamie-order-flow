# One-time patch that turned Repair Desk V1.8 (web/index.html of branch repair-track, commit 52df83b)
# into the Repairs section of Yamie Orders & Repairs (web/repairs/index.html). Kept as a record of what changed.
# Later changes are made directly in web/repairs/index.html.
import sys
f = sys.argv[1] if len(sys.argv) > 1 else 'web/repairs/index.html'
s = open(f).read()
def rep(a, b, n=1):
    global s
    c = s.count(a)
    assert c == n, (a[:80], c)
    s = s.replace(a, b)
rep('<title>Yamie Repair Desk</title><link rel="manifest" href="manifest.webmanifest">', '<title>Repairs · Yamie Orders &amp; Repairs</title>')
rep('<meta name="theme-color" content="#78213f">', '<meta name="theme-color" content="#702438">')
rep('const NATIVE = window.YamieNative || null;',
    'const EMB = (() => { try { return window.parent !== window && window.parent.YOR ? window.parent.YOR : null; } catch (e) { return null; } })();\n'
    'const NATIVE = EMB ? EMB.native("r") : (window.YamieNative || null);')
rep('API_DEFAULT = "https://yamie-repair-desk.netlify.app";', 'API_DEFAULT = "https://yamie-orders-repairs.netlify.app";')
rep('!localStorage.getItem("yrd_api");\nlet API = SAME_ORIGIN ? "" : localStorage.getItem("yrd_api") || API_DEFAULT;',
    '!localStorage.getItem("yor_api");\nlet API = (SAME_ORIGIN ? "" : localStorage.getItem("yor_api") || API_DEFAULT) + "/api/r";')
rep('const r = await fetch(API + "/api/" + path, {', 'const r = await fetch(API + "/" + path, {')
rep('return API + "/api/img/" + v.slice(4)', 'return API + "/img/" + v.slice(4)')
rep('async function showLock() {\n  me = null;\n  token = null;\n  store("yrd_token", null);\n',
    'async function showLock() {\n  me = null;\n  token = null;\n  store("yrd_token", null);\n  if (EMB) {\n    closeSheet();\n    EMB.lock("");\n    return;\n  }\n')
rep('function startSession() {\n  $("lockScreen").style.display = "none";',
    'function startSession() {\n  if (EMB) EMB.ready("r", {});\n  $("lockScreen").style.display = "none";')
rep('function bumpIdle() {\n  clearTimeout(idleT);', 'function bumpIdle() {\n  if (EMB) return EMB.act();\n  clearTimeout(idleT);')
rep('function updateBell() {\n  if (!me) return;\n  let n = alerts().length;', 'function updateBell() {\n  if (!me) return;\n  let n = alerts().length;\n  if (EMB) EMB.count("r", n);')
rep('<small>Auto-locks after 20 minutes idle</small>', '<small>Auto-locks after a time without use</small>')
rep('<small>REPAIR DESK</small></div></div><div class="topR">',
    '<small>REPAIRS</small></div></div><div class="topR"><button class="secSw" id="secSw" onclick="EMB && EMB.show(\'orders\')" title="Switch to Orders" hidden>\U0001F4CB Orders<em id="secSwN" hidden></em></button>')
rep('.iconBtn{background:#faf3f6;border:0;border-radius:11px;color:var(--wine);font-weight:800;padding:10px 12px;font-size:12px}',
    '.iconBtn{background:#faf3f6;border:0;border-radius:11px;color:var(--wine);font-weight:800;padding:10px 12px;font-size:12px}\n'
    '.secSw{background:linear-gradient(135deg,#491525,#702438 55%,#A65369);color:#fff;border:0;border-radius:11px;font-weight:800;padding:10px 11px;font-size:12px;position:relative;white-space:nowrap}\n'
    '.secSw em{position:absolute;top:-4px;right:-4px;background:#C99583;color:#491525;font-style:normal;font-size:9.5px;border-radius:9px;padding:1px 5px}[hidden]{display:none!important}')
rep('const deskMQ = window.matchMedia(',
    'if (EMB) $("secSw").hidden = false;\nwindow.YOR_otherCount = function(n) {\n  const e = $("secSwN");\n  if (e) {\n    e.hidden = !n;\n    e.textContent = n;\n  }\n};\nconst deskMQ = window.matchMedia(')
rep('<small>REPAIR DESK</small></div><div class="card">', '<small>ORDERS &amp; REPAIRS</small></div><div class="card">')
rep('Yamie Repair Desk \\xB7 version ${APP_VERSION}', 'Yamie Orders &amp; Repairs ${EMB ? EMB.version : ""} \\xB7 Repairs ${APP_VERSION}')
rep('app: "Yamie Repair Desk", appId: "repair-desk", fileBase: "yamie-repair-desk"', 'app: "Yamie Orders & Repairs \u2014 Repairs", appId: "repair-desk", fileBase: "yamie-repairs"')
rep('not Repair Desk.`', 'not Repairs (Repair Desk).`')
rep('api("changes?since=" + (lastPull || 0) + "&cfgv="', 'api("changes?since=" + (lastPull || Date.now()) + "&cfgv="')
rep('      if (!lastPull) return pullAll(true).then(startSession);', '      if (!lastPull || (d2.resetAt || "") !== resetAt) return pullAll(true).then(startSession);')
# --- Home dashboard (shell) ---
rep('  if (EMB) EMB.count("r", n);', '  if (EMB) {\n    EMB.count("r", n);\n    shellSummary();\n  }')
rep('<button class="secSw" id="secSw" onclick="EMB && EMB.show(\'orders\')" title="Switch to Orders" hidden>\U0001F4CB Orders<em id="secSwN" hidden></em></button>',
    '<button class="secSw" id="secSw" onclick="EMB && EMB.show(\'home\')" title="Home: orders and repairs" hidden>⌂ Home<em id="secSwN" hidden></em></button>')
rep('window.YOR_otherCount = function(n) {', '''function shellSummary() {
  if (!EMB || !me) return;
  const al = alerts();
  const GL = { issue: "Issue repairs to smith", inform: "Inform customers (back from smith)", delay: "Check delays with smiths", delayinf: "Tell customers about delays", smith: "Follow up overdue smiths", pickup: "Call customers to collect" };
  EMB.summary("r", {
    canNew: can("intake"), canMoney: can("reports"),
    recs: jobs.map((j) => ({ id: j.id, ys: j.issue && j.issue.no || "", cust: j.name || "", phone: j.phone || "", item: [j.item, j.purity].filter(Boolean).join(" "), st: STATUS[j.status] ? STATUS[j.status][0] : j.status, status: j.status,
      due: j.issue && j.issue.due || "", smith: j.issue && j.issue.smith || "", created: j.created || "", closedAt: j.status === "closed" ? hTlast(j, "closed") || "" : "", paid: j.closedInfo ? +j.closedInfo.paid || 0 : 0, informed: j.informedAt || "", late: isOverdue(j), price: j.status === "closed" ? 0 : finalPrice(j) || 0 })),
    tasks: al.map((a) => ({ id: a.j.id, text: a.title, c: a.type === "pickup" || a.type === "inform" ? "w" : "r", g: "r-" + a.type, gl: GL[a.type] || a.title, sub: `${a.j.id} \\xB7 ${a.j.name} \\xB7 ${a.j.item} \\xB7 ${a.msg}` })),
    taskN: al.length
  });
}
window.YOR_go = function(a) {
  if (!me || !a) return;
  if ($("sheetBg").classList.contains("on")) closeSheet();
  if (a.id) return openJob(a.id);
  if (a.new) return newRepair();
  if (a.sub) return sub(a.sub);
  if (a.view === "reports") return go("vReports");
  if (a.view === "more") return go("vMore");
  if (a.filter) {
    filter = a.filter;
    return go("vJobs");
  }
  go("vHome");
};
window.YOR_otherCount = function(n) {''')
# --- Care Desk shell on a computer: full-width web workspace (top bar + tab row instead of the left sidebar) ---
rep('const deskMQ = window.matchMedia("(min-width:1024px) and (pointer:fine)");',
    'const deskMQ = window.matchMedia(EMB ? "(min-width:680px)" : "(min-width:1024px)");\nif (EMB) document.body.classList.add("emb");')
rep('.field label.agree{display:flex;', '''body.emb{--wine:#8f1d2c;--deep:#5a1424;--blush:#fbf1ee;--bg:#fdf8f6;--line:#efe2e2}
body.desk.emb{background:#fdf8f6}
body.desk.emb .app{padding:0;background:#fdf8f6}
body.desk.emb #shell{display:flex!important;flex-direction:column;min-height:100vh}
body.desk.emb #shell>.top{order:0;position:sticky;top:0;left:auto;bottom:auto;width:auto;height:78px;flex-direction:row;align-items:center;justify-content:space-between;padding:0 32px;border-right:0;border-bottom:1px solid var(--line);background:rgba(253,246,244,.96);backdrop-filter:blur(10px)}
body.desk.emb #shell>.nav{order:1;position:sticky;top:78px;left:auto;width:auto;flex-direction:row;align-items:center;gap:6px;padding:10px 32px;background:#fffaf8;border-bottom:1px solid var(--line);z-index:5}
body.desk.emb #shell>main{order:2}
body.desk.emb .nav button{padding:9px 16px;font-size:14px}
body.desk.emb .nav button.active{background:#f6e3de}
body.desk.emb .nav .fab{order:9;margin:0 0 0 auto;padding:10px 22px;border-radius:14px;background:linear-gradient(135deg,#8f1d2c,#6a1422)}
body.desk.emb .topR{border-top:0;padding:0;gap:8px}
body.desk.emb #secSw,body.desk.emb .top .lgMark{display:none}
body.desk.emb .top .lgWord{display:none}
body.desk.emb .top small{font:700 30px 'Cormorant Garamond',Georgia,serif;color:#3d0f1a;letter-spacing:0;margin:0}
body.desk.emb .top small::before{content:"Repairs"}body.desk.emb .top small{font-size:0}body.desk.emb .top small::before{font-size:30px}
body.desk.emb .main{padding:24px 32px 40px;max-width:none}
body.desk.emb main.split #vDetail{top:150px;max-height:calc(100vh - 170px)}
body.desk.emb .sticky{left:0}
body.desk.emb .toast{left:50%}
body.desk.emb #vNew,body.desk.emb #vSub,body.desk.emb #vMore,body.desk.emb #vAlerts{max-width:900px}
.field label.agree{display:flex;''')
rep(' <button data-v="vHome" onclick="go(\'vHome\')"><i>⌂</i>Home</button>', ' <button data-v="vHome" onclick="go(\'vHome\')"><i>⌂</i><span class="hl">Home</span></button>')
rep('if (EMB) $("secSw").hidden = false;', 'if (EMB) $("secSw").hidden = false;\nif (EMB) document.querySelectorAll(".nav .hl").forEach((e) => e.textContent = "Overview");')
# --- Service Desk icons (2 Dec): shared icon files instead of embedded ones ---
import re as _re
s, _n = _re.subn(r'<link rel="icon" href="data:[^"]*"><link rel="apple-touch-icon" href="data:[^"]*">', '<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">', s)
assert _n == 1, _n

# --- 8 Dec: edit final charges at pickup (Deliver & close) ---
rep("""<p class="sub">Show the customer the return weight and work done.</p>${wdiffHtml(j.weight, j.back.newWeight)}
 <div class="two" style="margin-top:12px"><div class="field"><label>Amount paid (\\u20B9)</label><input type="number" id="clPaid" value="${finalPrice(j)}" inputmode="numeric"></div>""",
"""<p class="sub">Show the customer the return weight and work done.</p>${wdiffHtml(j.weight, j.back.newWeight)}
 <div class="price" style="margin-top:12px"><span>Smith charges</span><b>${rupee(smithTotal(j))}</b><span>Shop margin</span><b>${rupee(finalPrice(j) - smithTotal(j))}</b><span class="tot">Customer price</span><b class="tot">${rupee(finalPrice(j))}</b></div>
 <div class="two" style="margin-top:12px"><div class="field"><label>Final charges (\\u20B9)</label><input type="number" id="clFinal" value="${finalPrice(j)}" min="0" inputmode="numeric" oninput="clFinalChg()"></div><div class="field" id="clWhyF" style="display:none"><label>Reason for change</label><input id="clWhy" placeholder="e.g. discount, regular customer"></div></div>
 <div class="two"><div class="field"><label>Amount paid (\\u20B9)</label><input type="number" id="clPaid" value="${finalPrice(j)}" inputmode="numeric" oninput="this.dataset.touched=1"></div>""")
rep("""function doClose() {
  const j = J();
  markInformed(j, "In person");""",
"""function clFinalChg() {
  const j = J(), v = $("clFinal").value, p = $("clPaid");
  $("clWhyF").style.display = v !== "" && +v !== finalPrice(j) ? "" : "none";
  if (!p.dataset.touched) p.value = v;
}
function doClose() {
  const j = J();
  const fv = $("clFinal") ? $("clFinal").value : "";
  if (fv !== "" && +fv >= 0 && +fv !== finalPrice(j)) {
    const why = $("clWhy").value.trim();
    if (!why) return toast("Enter the reason for changing the final charges");
    const was = finalPrice(j);
    j.back.price = +fv;
    j.history.push({ s: j.status, t: new Date().toISOString(), n: `Final charges ${rupee(was)} \\u2192 ${rupee(+fv)} at pickup \\xB7 ${why}`, by: me.name });
  }
  markInformed(j, "In person");""")

# --- 8 Dec: edit repair details ---
rep("""\\u2399 Receipt</button>${can("inform") && j.status !== "ready" && j.status !== "closed" ? `<button class="btn secondary" onclick="msgSheet('${j.status === "received" ? "received" : j.status === "workshop" ? "workshop" : "status"}')">\\u2197 WhatsApp</button>` : "<span></span>"}</div>""",
"""\\u2399 Receipt</button>${can("inform") && j.status !== "ready" && j.status !== "closed" ? `<button class="btn secondary" onclick="msgSheet('${j.status === "received" ? "received" : j.status === "workshop" ? "workshop" : "status"}')">\\u2197 WhatsApp</button>` : "<span></span>"}</div>${canEditJob(j) ? `<button class="btn secondary full" style="margin-top:9px" onclick="editJobSheet()">\\u270E Edit repair details</button>` : ""}""")
rep("""async function deleteJob() {""", """function canEditJob(j) {
  return j.status === "closed" ? can("price") : can("intake");
}
function editJobSheet() {
  const j = J();
  if (!j || !canEditJob(j)) return toast("No permission to edit this repair");
  const opt = (id, v) => { const src = $(id); let h = src ? src.innerHTML : ""; const box = document.createElement("select"); box.innerHTML = h; if (v && ![...box.options].some((o) => (o.value || o.text) === v)) box.insertAdjacentHTML("beforeend", `<option>${esc(v)}</option>`); [...box.options].forEach((o) => { if ((o.value || o.text) === v) o.setAttribute("selected", ""); else o.removeAttribute("selected"); }); return box.innerHTML; };
  const have = {}; (j.services || []).forEach((s) => { const i = SVC().findIndex((x) => x.name === svcName(s)); if (i > -1) have[i] = s.q || 1; });
  const extraSvc = (j.services || []).filter((s) => SVC().findIndex((x) => x.name === svcName(s)) < 0);
  const svcRows = SVC().map((s, i) => (s.active === false && have[i] == null) ? "" : `<label class="service"><input type="checkbox" data-esvc="${i}" onchange="edCalc()" ${have[i] != null ? "checked" : ""}><div class="serviceText"><strong>${esc(s.name)}</strong><small>${esc([s.note, s.unit === "piece" ? "per piece" : ""].filter(Boolean).join(" \\xB7 "))}</small></div>${s.unit === "piece" || (have[i] || 1) > 1 ? `<input class="qty" type="number" min="1" value="${have[i] || 1}" id="eq${i}" oninput="edCalc()" title="Pieces">` : ""}<span class="amt">${s.min ? rupee(s.min) + (s.unit === "piece" ? "/pc" : "") : "By estimate"}</span></label>`).join("")
    + extraSvc.map((s, k) => `<label class="service"><input type="checkbox" data-exsvc="${k}" onchange="edCalc()" checked><div class="serviceText"><strong>${esc(svcName(s))}</strong><small>no longer in the repair list${(s.q || 1) > 1 ? " \\xB7 \\xD7" + s.q : ""}</small></div><span class="amt">${rupee(+s.min || 0)}</span></label>`).join("");
  openSheet(`<p class="kicker">${esc(j.id)} \\xB7 ${esc((STATUS[j.status] || [j.status])[0])}</p><h2 class="h1">Edit repair details</h2>
 <div class="two"><div class="field"><label>Customer name</label><input id="edName" value="${esc(j.name)}"></div><div class="field"><label>WhatsApp number</label><input id="edPhone" inputmode="tel" value="${esc(j.phone)}"></div></div>
 <div class="two"><div class="field"><label>Alternate number</label><input id="edAlt" inputmode="tel" value="${esc(j.alternate || "")}"></div><div class="field"><label>Ownership</label><select id="edSource">${["Yamie jewellery", "Other jeweller"].concat(j.source && !["Yamie jewellery", "Other jeweller"].includes(j.source) ? [j.source] : []).map((x) => `<option ${x === j.source ? "selected" : ""} value="${esc(x)}">${x === "Yamie jewellery" ? "Our jewellery" : esc(x)}</option>`).join("")}</select></div></div>
 <div class="two"><div class="field"><label>Item</label><select id="edItem">${opt("item", j.item)}</select></div><div class="field"><label>Purity</label><select id="edPurity">${opt("purity", j.purity)}</select></div></div>
 <div class="two"><div class="field"><label>Gross weight (g)</label><input id="edWeight" type="number" step="0.001" min="0" inputmode="decimal" value="${j.weight}"></div><div class="field"><label>No. of pieces</label><input id="edPieces" type="number" min="1" inputmode="numeric" value="${j.pieces || 1}"></div></div>
 <div class="field"><label>Condition</label><select id="edCond">${opt("condition", j.condition)}</select></div>
 <div class="field"><label>Condition notes</label><input id="edNotes" value="${esc(j.conditionNotes || "")}"></div>
 <p class="kicker" style="margin:16px 0 0">Repairs</p><div style="margin-bottom:12px">${svcRows}</div>
 <div class="two"><div class="field"><label>Additional estimate (\\u20B9)</label><input id="edExtra" type="number" min="0" inputmode="numeric" value="${+j.extra || 0}" oninput="edCalc()"></div><div class="field"><label>Approximate charge</label><div class="h1" style="font-size:22px;margin:6px 0 0" id="edEst">${rupee(j.estimate)}</div></div></div>
 <div class="field"><label>Work instructions</label><textarea id="edInstr" rows="2">${esc(j.instructions || "")}</textarea></div>
 <div class="field"><label>Reason for edit <i class="required">*</i></label><input id="edWhy" placeholder="e.g. wrong number, added stone fixing"></div>
 <button class="btn primary full" onclick="saveJobEdit()">\\u2713 Save changes</button>`);
  edCalc();
}
function edServices() {
  const j = J(), ex = (j.services || []).filter((s) => SVC().findIndex((x) => x.name === svcName(s)) < 0);
  return [...document.querySelectorAll("[data-esvc]:checked")].map((e) => { const i = +e.dataset.esvc, sv = SVC()[i] || {}; return { i, q: $("eq" + i) ? Math.max(1, +$("eq" + i).value || 1) : 1, name: sv.name, min: +sv.min || 0 }; })
    .concat([...document.querySelectorAll("[data-exsvc]:checked")].map((e) => ex[+e.dataset.exsvc]));
}
function edCalc() {
  const e = $("edEst"); if (e) e.textContent = rupee(calc({ services: edServices(), extra: $("edExtra").value }));
}
function saveJobEdit() {
  const j = J();
  if (!j || !canEditJob(j)) return;
  const n = { name: $("edName").value.trim(), phone: $("edPhone").value.trim(), alternate: $("edAlt").value.trim(), source: $("edSource").value, item: $("edItem").value, purity: $("edPurity").value, weight: +$("edWeight").value, pieces: +$("edPieces").value || 1, condition: $("edCond").value, conditionNotes: $("edNotes").value.trim(), extra: +$("edExtra").value || 0, instructions: $("edInstr").value.trim(), services: edServices() };
  if (!n.name) return toast("Enter customer name");
  if (cleanPhone(n.phone).length < 10) return toast("Enter a valid WhatsApp number");
  if (!(n.weight > 0)) return toast("Enter gross weight");
  if (!n.services.length) return toast("Choose at least one repair");
  n.estimate = calc(n);
  const L = { name: "Name", phone: "WhatsApp", alternate: "Alternate", source: "Ownership", item: "Item", purity: "Purity", weight: "Gross weight", pieces: "Pieces", condition: "Condition", conditionNotes: "Notes", extra: "Additional estimate", instructions: "Instructions", estimate: "Approx. charge" };
  const ch = Object.keys(L).filter((k) => String(j[k] == null ? "" : j[k]) !== String(n[k] == null ? "" : n[k])).map((k) => `${L[k]}: ${k === "estimate" || k === "extra" ? rupee(j[k] || 0) : k === "weight" ? g3(j[k]) : j[k] || "\\u2014"} \\u2192 ${k === "estimate" || k === "extra" ? rupee(n[k]) : k === "weight" ? g3(n[k]) : n[k] || "\\u2014"}`);
  if (svcText(j) !== svcText(n)) ch.push(`Repairs: ${svcText(j)} \\u2192 ${svcText(n)}`);
  if (!ch.length) return toast("No changes");
  const why = $("edWhy").value.trim();
  if (!why) return toast("Enter the reason for the edit");
  Object.assign(j, n);
  j.history.push({ s: j.status, t: new Date().toISOString(), n: `Edited \\xB7 ${why} \\xB7 ${ch.join("; ")}`, by: me.name });
  persist();
  closeSheet();
  renderDetail();
  toast("Repair updated");
}
async function deleteJob() {""")
# --- Tablet edition v1 (7 Dec): touch workspace CSS block, kept in tools/repairs-tablet.css ---
import os as _os
_tab = open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'repairs-tablet.css')).read()
rep('</style></head><body><div class="app" id="app">', _tab + '</style></head><body><div class="app" id="app">')
open(f, 'w').write(s)
print('patched', f)

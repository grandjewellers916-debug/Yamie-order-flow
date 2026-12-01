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
  const c = (k) => jobs.filter((j) => j.status === k).length, t = today(), al = alerts();
  const closedToday = jobs.filter((j) => j.status === "closed" && ymd(hTlast(j, "closed")) === t);
  EMB.summary("r", {
    canNew: can("intake"), canMoney: can("reports"),
    counts: { received: c("received"), workshop: c("workshop"), smithLate: jobs.filter(isOverdue).length, back: c("back"), ready: c("ready"), notInformed: jobs.filter((j) => (j.status === "ready" || j.status === "back") && !j.informedAt).length, open: jobs.filter((j) => j.status !== "closed").length },
    today: { received: jobs.filter((j) => ymd(j.created) === t).length, delivered: closedToday.length, collected: can("reports") ? closedToday.reduce((s, j) => s + (j.closedInfo ? +j.closedInfo.paid || 0 : 0), 0) : null },
    tasks: al.slice(0, 12).map((a) => ({ id: a.j.id, text: a.title, c: a.type === "pickup" || a.type === "inform" ? "w" : "r", sub: `${a.j.id} \\xB7 ${a.j.name} \\xB7 ${a.j.item} \\xB7 ${a.msg}` })),
    taskN: al.length
  });
}
window.YOR_go = function(a) {
  if (!me || !a) return;
  if (a.id) return openJob(a.id);
  if (a.new) return newRepair();
  if (a.filter) {
    filter = a.filter;
    return go("vJobs");
  }
  go("vHome");
};
window.YOR_otherCount = function(n) {''')
open(f, 'w').write(s)
print('patched', f)

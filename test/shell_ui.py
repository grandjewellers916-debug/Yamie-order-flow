# Shell walkthrough: one login, both sections, switching, shared lock, merged phone reminders.
# Fresh server: PORT=8789 node test/server.mjs ; then python3 test/shell_ui.py  (screenshots in /tmp/shots/shell-*)
import json, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8789/'
SHOT = '/tmp/shots/'; os.makedirs(SHOT, exist_ok=True)
errors = []
FAKE_NATIVE = """
localStorage.setItem('yor_api','http://localhost:8789');
if (window.top === window) {
  window.__rem = null; window.__calls = [];
  window.YamieNative = { version: () => '1.0.1', setReminders: (j) => { window.__rem = JSON.parse(j); },
    callNumber: (n) => window.__calls.push(n), openUrl: (u) => window.__calls.push(u) };
}
"""
def shot(pg, n): pg.screenshot(path=SHOT + 'shell-' + n + '.png')
def fr(pg, name): return pg.frame_locator('#f-' + name)
def pad(pg, name, digits):
    pg.fill('#siWho', name); pg.fill('#siPin', digits)
    pg.evaluate("(()=>{const b=document.getElementById('siGo');if(b&&b.offsetParent&&!b.disabled)b.click()})()")
    pg.wait_for_timeout(1800)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 412, 'height': 880}, has_touch=True, is_mobile=True)
    ctx.add_init_script(FAKE_NATIVE)
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append(f'console {m.type}: {m.text}') if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    pg.on('dialog', lambda d: d.accept())
    pg.goto(BASE); pg.wait_for_timeout(1000)
    shot(pg, '01-lock')
    pad(pg, 'Admin', '1986')
    pg.fill('#fsName', 'Praveen'); pg.fill('#fsPin', '4321'); pg.click('#lock .go'); pg.wait_for_timeout(3000)
    print('lock hidden:', pg.is_hidden('#lock'))
    pg.wait_for_timeout(1500)
    print('home shown first:', pg.is_visible('#page .greet'), '| kpis:', pg.locator('#page .kpi').count(), '| quick tiles:', pg.locator('#page .qgrid.mob .qt').count())
    shot(pg, '01b-home')
    pg.click('#bnav button:has-text("Orders")'); pg.wait_for_timeout(600)
    o = fr(pg, 'orders')
    print('orders logged in:', o.locator('#meBtn').inner_text(), '| switch shown:', o.locator('#secSw').is_visible())
    shot(pg, '02-orders')
    o.locator('#secSw').click(); pg.wait_for_timeout(500)
    print('Home button returns home:', pg.is_visible('#page .greet'))
    pg.click('#bnav button:has-text("Repairs")'); pg.wait_for_timeout(800)
    r = fr(pg, 'repairs')
    print('repairs visible:', pg.evaluate("document.getElementById('f-repairs').classList.contains('on')"), '| repairs me:', r.locator('#meBtn').inner_text())
    shot(pg, '03-repairs')
    # a repair received in Repairs (through its own API call, as the screen would)
    w = pg.frames[2] if pg.frames[2].url.endswith('/repairs/') else pg.frames[1]
    rep = [f for f in pg.frames if '/repairs/' in f.url][0]
    ordf = [f for f in pg.frames if '/orders/' in f.url][0]
    res = rep.evaluate("api('job',{create:true,job:{name:'Annie',phone:'9847000000',item:'Chain',purity:'18K',weight:1.33,status:'received',created:new Date(Date.now()-5*864e5).toISOString(),history:[{s:'received',t:new Date(Date.now()-5*864e5).toISOString(),by:'Praveen'}],photos:{},services:[]}}).then(d=>d.job.id).catch(e=>'ERR '+e.message)")
    print('repair created:', res)
    rep.evaluate("pullAll ? pullAll() : 0") if rep.evaluate("typeof pullAll") == 'function' else rep.evaluate("syncNow()")
    pg.wait_for_timeout(2500)
    rep.evaluate("updateBell(); syncNative()"); pg.wait_for_timeout(500)
    print('Home button shows total count:', r.locator('#secSwN').inner_text() if r.locator('#secSwN').is_visible() else 'hidden')
    pg.evaluate("YOR.show('home')"); pg.wait_for_timeout(600)
    print('home: active repairs kpi =', pg.locator('#page .kpi').nth(1).locator('b').inner_text(), '| task lines:', pg.locator('#page .mtodo .tk').count())
    shot(pg, '03b-home-with-repair')
    pg.locator('#page .mtodo .tk').first.click(); pg.wait_for_timeout(500)
    print('task line opens alerts page:', pg.inner_text('#page .pt h1'), '| rows:', pg.locator('#page .li').count())
    pg.locator('#page .li').first.click(); pg.wait_for_timeout(800)
    print('alert row opens the repair:', 'Annie' in r.locator('#vDetail').inner_text())
    pg.evaluate("nav('customers')"); pg.wait_for_timeout(400)
    print('customers page rows:', pg.locator('#page .li').count()); shot(pg, '03c-customers')
    pg.evaluate("nav('search','annie')"); pg.wait_for_timeout(300)
    print('search annie:', pg.locator('#page .li').count())
    for p in ['ready','approvals','followups','payments','calendar','vendors','reports','settings','more','due','overdue','active']:
        pg.evaluate(f"nav('{p}')"); pg.wait_for_timeout(150)
    print('all pages render:', pg.inner_text('#page .pt h1'))
    pg.evaluate("nav('home')")
    rem = pg.evaluate('window.__rem') or []
    print('phone reminders:', [x['key'] for x in rem][:4], '| jobs:', [x['job'] for x in rem][:2])
    # notification tap → opens that repair in Repairs
    pg.evaluate("YOR.show('repairs')"); pg.wait_for_timeout(300)
    r.locator('#secSw').click(); pg.wait_for_timeout(400)
    print('repairs Home button:', pg.is_visible('#page .greet'))
    if rem:
        pg.evaluate(f"onNativeOpen('{rem[0]['job']}')"); pg.wait_for_timeout(1200)
        print('notification opened repairs:', pg.evaluate("document.getElementById('f-repairs').classList.contains('on')"), '| detail:', 'Annie' in r.locator('#vDetail').inner_text())
        shot(pg, '04-from-notification')
    # back button: closes sections' screens, then from Repairs goes to Orders
    for i in range(4): pg.evaluate('onNativeBack()'); pg.wait_for_timeout(300)
    print('after back presses, home shown:', pg.is_visible('#page .greet'), '| back on home exits:', pg.evaluate('onNativeBack()') == False)
    # Price Check link /new?o=
    # lock from Repairs (Lock / switch user) locks both
    pg.evaluate("YOR.show('repairs')"); pg.wait_for_timeout(300)
    rep.evaluate('showLock()'); pg.wait_for_timeout(800)
    print('locked from repairs:', pg.is_visible('#lock'), '| tokens cleared:', pg.evaluate("[localStorage.yod_token, localStorage.yrd_token, localStorage.yor_token].join()"))
    shot(pg, '05-locked')
    pad(pg, 'Praveen', '4321'); pg.wait_for_timeout(2500)
    print('re-login keeps the last section (repairs):', pg.evaluate("document.getElementById('f-repairs').classList.contains('on')"), '| orders me:', fr(pg, 'orders').locator('#meBtn').inner_text())
    # an expired/invalid token: sections ask the shell to lock
    pg.evaluate("['yod_token','yrd_token','yor_token'].forEach(k=>localStorage.setItem(k,JSON.stringify('bad.token')))")
    pg.reload(); pg.wait_for_timeout(3500)
    print('bad token → lock screen:', pg.is_visible('#lock'))
    pad(pg, 'Praveen', '4321'); pg.wait_for_timeout(2000)
    # Orders "Open Repair Desk" button switches section
    ordf = [f for f in pg.frames if '/orders/' in f.url][0]
    pg.evaluate("YOR.show('orders')"); ordf.evaluate("openLink('repairUrl')"); pg.wait_for_timeout(300)
    print('Orders link to Repairs switches:', pg.evaluate("document.getElementById('f-repairs').classList.contains('on')"))
    # /new?o= from Price Check opens Orders with that enquiry
    oid = ordf.evaluate("api('order',{create:true,order:{cust:{name:'Meera',phone:'9000000001'},items:[]}}).then(d=>d.order.id)")
    pg.goto(BASE + 'new?o=' + oid); pg.wait_for_timeout(4000)
    o = fr(pg, 'orders')
    print('/new link opens Orders:', pg.evaluate("document.getElementById('f-orders').classList.contains('on')"), '| enquiry open:', 'Meera' in o.locator('#vDetail').inner_text())
    shot(pg, '06-new-link')
    # desktop
    pg.set_viewport_size({'width': 1440, 'height': 860}); pg.evaluate("YOR.show('home')"); pg.wait_for_timeout(800); shot(pg, '07-desk-home'); pg.evaluate("openIn('orders',{filter:'all'})"); pg.wait_for_timeout(800); shot(pg, '07b-desk-orders')
    pg.evaluate("showLock('')"); pg.wait_for_timeout(500); shot(pg, '09-desk-signin')
    pg.set_viewport_size({'width': 412, 'height': 880}); pg.wait_for_timeout(300); shot(pg, '10-signin')
    pg.evaluate("YOR.show('repairs')"); pg.wait_for_timeout(600); shot(pg, '08-desk-repairs')
    b.close()
print('errors:', errors or 'none')

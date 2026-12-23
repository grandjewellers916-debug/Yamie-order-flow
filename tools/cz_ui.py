# CZ → diamond converter in Price Check, up to the order in Service Desk.
# Needs: node tools/cz_server.mjs (web + /api/sync on :8790; SHOP_KEY=testkey ADMIN_PIN=1986; repos side by side, npm install done in orders-repairs) and the orders-repairs test server on :8789 with PC_SHOP_KEY=testkey PC_URL=http://localhost:8790.
import os, sys, json, urllib.request
from playwright.sync_api import sync_playwright
SHOT = '/tmp/shots/cz-pc/'; os.makedirs(SHOT, exist_ok=True); errs = []; n = [0, 0]
def ok(c, m): n[0 if c else 1] += 1; print('ok  ' if c else 'FAIL', m)
STOCK = """[{key:'FRG1042',barcode:'FRG1042',item:'Ring',category:'Ring',carat:'18K',gw:3.376,nw:3.2,sw:0.176,sq:12,stoneName:'CZ',mk:20,mkType:'pct',sa:440},{key:'DIA77',barcode:'DIA77',item:'Diamond ring',category:'Diamond',carat:'18K',gw:3.3,nw:3.2,dw:0.5,dq:12,sa:50000,mk:20,mkType:'pct'}].forEach(indexRec)"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h, t in ((412, 900, True), (820, 1180, True), (1366, 860, False)):
        c = b.new_context(viewport={'width': w, 'height': h}, has_touch=t, is_mobile=t); pg = c.new_page(); ev = lambda x, pg=pg: pg.evaluate('(c) => window.__ev(c)', x)
        pg.on('pageerror', lambda e: errs.append(f'{w}: {e}')); pg.on('dialog', lambda d: d.accept())
        pg.goto('http://localhost:8790/'); pg.wait_for_timeout(1500)
        pg.locator('#userPick button').first.click(); pg.fill('#loginPin', '1986'); pg.press('#loginPin', 'Enter'); pg.wait_for_timeout(1200)
        ev("sync.key='testkey';BRAND.orderDesk='http://localhost:9';BRAND.serviceDesk='http://localhost:8789'"); ev(STOCK)
        # rate card, shared through the database
        if w == 412:
            ev("settings.diaCard={natural:[{upto:0.07,rate:60000}],lab:[{upto:0.07,rate:18000},{upto:'',rate:25000}]};pushSettingsNow()"); pg.wait_for_timeout(900)
            q = urllib.request.Request('http://localhost:8790/api/sync?op=settings', headers={'x-shop-key': 'testkey'}); st = json.load(urllib.request.urlopen(q))['settings']; ok(st['diaCard']['lab'][1]['rate'] == 25000, 'rate card saved to the shared database')
            ev("openSettings('setDiaCard')"); pg.wait_for_timeout(500); ok(pg.locator('#diaCardBox input').count() == 6, 'rate card editor in Settings'); pg.screenshot(path=SHOT + 'settings.png')
        else: ev("settings.diaCard={natural:[{upto:0.07,rate:60000}],lab:[{upto:0.07,rate:18000},{upto:'',rate:25000}]}")
        # tools
        ev("setView('dash')" if w < 900 else "setView('home')"); pg.wait_for_timeout(300)
        if w < 900: ok(pg.locator('#dhGrid [data-t="cz"]').count() == 1, f'{w}: Home tile')
        else: ok(pg.is_visible('#tabCz'), f'{w}: side bar entry'); 
        ev("openCz()"); pg.wait_for_timeout(200); pg.fill('#czWt', '0.176'); pg.fill('#czN', '12'); ok(pg.inner_text('.czBg [data-r="ct"]') == '0.534' and pg.inner_text('.czBg [data-r="val"]') == '₹9,613.24', f'{w}: quick calculation'); pg.screenshot(path=SHOT + f'tool-{w}.png')
        ok(ev("(()=>{const b=document.querySelector('.czB');return b.scrollWidth<=b.clientWidth})()"), f'{w}: fits the width')
        pg.go_back(); pg.wait_for_timeout(300); ok(pg.locator('.czBg').count() == 0, f'{w}: Back closes it')
        # item
        ev("setView('home');cur=(function(){const r=stockMap.get('FRG1042');const t=blankTag();t.stockKey=r.key;t.stock={...r};t.sku=r.key;t.item='Ring';t.purity='18k';t.gw='3.376';t.nw='3.2';t.sw='0.176';t.spr='440';t.mkType='pct';t.mkVal='20';t.touched=true;return t})();edOpen=false;renderEditor()"); pg.wait_for_timeout(500)
        vis = pg.is_visible('#pdCz'); ok(vis, f'{w}: button on a CZ item'); pg.locator('#pdCz').scroll_into_view_if_needed() if vis else None; pg.screenshot(path=SHOT + f'item-{w}.png')
        ok(not ev("czHas(Object.assign(blankTag(),{sku:'DIA77',item:'Diamond',sw:'0.5',stock:stockMap.get('DIA77')}))"), f'{w}: not offered on diamond items')
        ev("$('pdCz').click()"); pg.wait_for_timeout(300); ok(pg.input_value('#czWt') == '0.176' and pg.input_value('#czN') == '12', f'{w}: stone weight and count from stock')
        pg.click('.czBtn.pri'); pg.wait_for_timeout(600); ok(pg.locator('.cz-od').count() == 1 and '0.534 ct' in pg.inner_text('.cz-od') and 'Service Desk' in pg.inner_text('#odSend'), f'{w}: added to the order form'); pg.screenshot(path=SHOT + f'order-{w}.png')
        pg.click('[data-cz]'); pg.wait_for_timeout(300); ok(pg.locator('.czBtn.pri').is_disabled(), f'{w}: the same conversion is not applied twice'); pg.click('[data-a="addg"]'); pg.fill('#czWt', '0.2'); pg.click('.czBg [data-t="diamond"]'); pg.click('.czBtn.pri'); pg.wait_for_timeout(400); ok('Total' in pg.inner_text('.cz-od'), f'{w}: two groups')
        pg.locator('#odForm [data-k="name"]').fill(f'Customer {w}'); pg.locator('#odForm [data-k="phone"]').fill('9847012345'); pg.click('#odSend'); pg.wait_for_timeout(1800); ok(ev("odDraft===null"), f'{w}: sent ' + pg.inner_text('#toast'))
        ok(ev(f"odAll.some(o=>o.sd&&o.cust==='Customer {w}')"), f'{w}: listed under Orders')
        c.close()
    pg = b.new_page(); ev = lambda x, pg=pg: pg.evaluate('(c) => window.__ev(c)', x); pg.goto('http://localhost:8790/?brand=grand'); pg.wait_for_timeout(1200); pg.on('pageerror', lambda e: errs.append(f'grand: {e}')); ev("$('login').hidden=true;openCz()"); pg.fill('#czWt', '1'); ok(pg.locator('.czBtn.pri').count() == 0 and not pg.locator('[data-a="copy"]').is_disabled(), 'Grand: calculate and copy (no order desk)')
    b.close()
q = lambda path, body=None, tok='': json.load(urllib.request.urlopen(urllib.request.Request('http://localhost:8789/api/o/' + path, data=json.dumps(body).encode() if body else None, headers={'content-type': 'application/json', 'authorization': 'Bearer ' + tok})))
tok = q('login', {'userId': 'admin', 'pin': '1986'})['token']; O = [o for o in q('state', None, tok)['orders'] if o.get('fromPc')]
s = O[0]['items'][0]['stones']; print('    ', [(x['grp'], x['type'], x['ct'], x['pcs'], x['rate'], x['cz']['by'], x['cz']['wt']) for x in s])
ok(len(O) == 3 and len(s) == 2 and s[0]['type'] == 'labgrown' and s[0]['ct'] == '0.534' and s[0]['rate'] == 18000 and s[0]['cz']['orig']['type'] == 'synthetic' and s[0]['cz']['at'] and s[0]['cz']['byId'], 'Service Desk order has the diamond stones with the CZ reference')
ok(q('diarates-pc', None, tok)['card']['natural'][0]['rate'] == 60000, 'Service Desk can copy the rate card from Price Check')
print('page errors', errs); print(f'cz_ui (Price Check) {n[0]} passed, {n[1]} failed'); sys.exit(1 if n[1] or errs else 0)

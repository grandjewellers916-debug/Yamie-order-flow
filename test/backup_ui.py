# Common backup & restore: make a Care Desk backup on one server, restore it on a fresh one.
# Usage: server A on 8789 with data (after shell_ui.py + desk_ui.py) → python3 test/backup_ui.py make
#        fresh server on 8789                                         → python3 test/backup_ui.py restore
import sys, json, urllib.request
from playwright.sync_api import sync_playwright
H = 'http://localhost:8789'; F = '/tmp/caredesk-backup.zip'
def state(tok, sec): return json.loads(urllib.request.urlopen(urllib.request.Request(f'{H}/api/{sec}/state', headers={'authorization': 'Bearer ' + tok})).read())
def login(who, pin): return json.loads(urllib.request.urlopen(urllib.request.Request(f'{H}/api/o/login', data=json.dumps({'who': who, 'pin': pin}).encode(), headers={'content-type': 'application/json'})).read())['token']
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(H + '/'); pg.wait_for_timeout(800)
    if sys.argv[1] == 'make':
        pg.fill('#siWho', 'Praveen'); pg.fill('#siPin', '4321'); pg.wait_for_timeout(2500)
        pg.evaluate("nav('settings')"); pg.wait_for_timeout(300)
        print('settings has backup:', pg.locator('#page .li b:text-is("Backup & restore")').count())
        pg.click('#page .li b:text-is("Backup & restore")'); pg.wait_for_timeout(300)
        with pg.expect_download() as dl: pg.click('#bkMake')
        dl.value.save_as(F); pg.wait_for_timeout(500)
        print('made:', pg.inner_text('#bkTxt')); pg.screenshot(path='/tmp/shots/bk-01-made.png')
        t = login('Praveen', '4321'); print('source counts:', len(state(t, 'o')['orders']), 'orders,', len(state(t, 'r')['jobs']), 'repairs')
    else:
        pg.fill('#siWho', 'Admin'); pg.fill('#siPin', '1986'); pg.wait_for_timeout(1500)
        pg.fill('#fsName', 'Temp'); pg.fill('#fsPin', '1111'); pg.click('#lock .go'); pg.wait_for_timeout(2500)
        pg.evaluate("nav('backup')"); pg.wait_for_timeout(300)
        pg.set_input_files('#bkFile', F); pg.wait_for_timeout(800)
        print('picked:', pg.locator('#page .bk .kv').inner_text().replace('\n', ' | '))
        pg.screenshot(path='/tmp/shots/bk-02-pick.png')
        pg.fill('#bkCode', 'restore'); pg.click('#bkGo'); pg.wait_for_timeout(6000)
        print('restore msg:', pg.inner_text('#bkRTxt') if pg.locator('#bkRTxt').count() else 'reloaded'); t = login('Temp', '1111'); print('after restore:', len(state(t, 'o')['orders']), 'orders,', len(state(t, 'r')['jobs']), 'repairs | staff:', [u['name'] for u in state(t, 'o')['users']])
    print('errors:', errs or 'none'); b.close()

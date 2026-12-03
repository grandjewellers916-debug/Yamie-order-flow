# Shell → Settings → Users & sign-in. Run after test/shell_ui.py on the same server (Praveen / 4321).
import json, urllib.request
from playwright.sync_api import sync_playwright
H = 'http://localhost:8789'
def login(who, pin, sec='o'):
    try: return urllib.request.urlopen(urllib.request.Request(f'{H}/api/{sec}/login', data=json.dumps({'who': who, 'pin': pin}).encode(), headers={'content-type': 'application/json'})).status
    except urllib.error.HTTPError as e: return e.code
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(H + '/'); pg.wait_for_timeout(800)
    pg.fill('#siWho', 'Praveen'); pg.fill('#siPin', '4321'); pg.wait_for_timeout(3000)
    print('sidebar has Users:', pg.locator('#snav .nv:has-text("Users")').count())
    pg.click('#snav .nv:has-text("Users")'); pg.wait_for_timeout(500)
    print('staff rows:', pg.locator('#page .list .li').count())
    pg.click('#page .bbtn:has-text("Add staff")'); pg.wait_for_timeout(200)
    pg.fill('#uN', 'Divya'); pg.fill('#uP', '9847011122'); pg.select_option('#uR', 'staff'); pg.fill('#uPin', '7788'); pg.click('#uSave'); pg.wait_for_timeout(1500)
    print('added:', 'Divya' in pg.inner_text('#page'), '| Divya signs in to Orders by mobile:', login('9847011122', '7788'), '| to Repairs by name:', login('divya', '7788', 'r'))
    pg.screenshot(path='/tmp/shots/users-01.png')
    pg.click('#page .li:has-text("Divya")'); pg.wait_for_timeout(300)
    pg.uncheck('#uA'); pg.fill('#uPin', '1234'); pg.click('#uSave'); pg.wait_for_timeout(1500)
    print('blocked tag:', 'BLOCKED' in pg.inner_text('#page'), '| blocked sign-in:', login('Divya', '1234'))
    pg.click('#page .li:has-text("Divya")'); pg.wait_for_timeout(300); pg.fill('#uPin', '12'); pg.click('#uSave'); pg.wait_for_timeout(300)
    print('bad PIN message:', pg.inner_text('#uMsgE'))
    pg.click('#page .bbtn:has-text("Cancel")')
    pg.fill('#uLock', '15'); pg.click('#page .bbtn:has-text("Save") >> nth=-1'); pg.wait_for_timeout(1500)
    print('auto-lock now:', pg.evaluate('autoLock'))
    pg.click('#page .li:has-text("Repairs permissions")'); pg.wait_for_timeout(800)
    rf = [f for f in pg.frames if '/repairs/' in f.url][0]
    print('repairs permissions page:', 'Permissions' in rf.inner_text('#vSub'))
    pg.evaluate("nav('users')"); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/shots/users-02.png')
    print('errors:', errs or 'none'); b.close()

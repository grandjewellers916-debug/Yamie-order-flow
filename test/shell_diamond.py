# Service Desk shell → Diamond Size section. Run after shell_ui.py on the same server (PORT=8789).
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8789/'
errs = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for vp in [{'width': 1400, 'height': 900}, {'width': 412, 'height': 880}]:
        ctx = b.new_context(viewport=vp)
        ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE); pg.wait_for_timeout(1500)
        pg.fill('#siWho', 'Praveen'); pg.fill('#siPin', '4321')
        pg.evaluate("(()=>{const b=document.getElementById('siGo');if(b&&b.offsetParent&&!b.disabled)b.click()})()")
        pg.wait_for_timeout(2500)
        lazy = pg.evaluate("!document.getElementById('f-diamond').getAttribute('src')")
        tiles = pg.locator('.qt:has-text("Diamond Size")').count()
        if vp['width'] > 900: pg.click('#snav button:has-text("Diamond Size")')
        else: pg.locator('.qt:has-text("Diamond Size")').first.click()
        pg.wait_for_timeout(1500)
        f = pg.frame_locator('#f-diamond')
        f.locator('#ct').fill('2'); pg.wait_for_timeout(200)
        L = pg.evaluate("document.getElementById('f-diamond').contentWindow.YD.res().L.toFixed(2)")
        emb = pg.evaluate("document.getElementById('f-diamond').contentWindow.document.body.classList.contains('emb')")
        pg.screenshot(path=f"/tmp/shell-diamond-{vp['width']}.png")
        f.locator('#back').click(); pg.wait_for_timeout(500)
        home = pg.evaluate("!document.body.classList.contains('insec')")
        print(vp['width'], 'lazy', lazy, 'tiles', tiles, '2ct L', L, 'embedded', emb, 'back→home', home)
        assert lazy and tiles >= 1 and L == '8.19' and emb and home
        ctx.close()
    b.close()
print('errors', errs); assert not errs
print('shell_diamond OK')

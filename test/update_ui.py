# Automatic web update: run after test/shell_ui.py on the same server (Praveen / 4321). Changes web/version.txt — run npm run build afterwards.
import time, subprocess
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1440,'height':860})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8789/'); pg.wait_for_timeout(800)
    pg.fill('#siWho','Praveen'); pg.fill('#siPin','4321'); pg.wait_for_timeout(2500)
    # in a section with a form open → no reload, bar shows
    pg.evaluate("openIn('orders',{new:1})"); pg.wait_for_timeout(800)
    open('/home/claude/or/web/version.txt','w').write(str(int(time.time()*1000)))
    pg.evaluate("window.__mark=1; verCheck('timer')"); pg.wait_for_timeout(800)
    print('busy form: still same page', pg.evaluate("window.__mark===1"), '| bar shown', pg.is_visible('#upd'))
    pg.evaluate("YOR.show('home'); applyUpdate('front')"); pg.wait_for_timeout(1500)
    print('back on Home → reloaded:', pg.evaluate("window.__mark===undefined"))
    pg.wait_for_timeout(2000); print('toast:', pg.inner_text('#toast'))
    # on Home, a new version applies by itself
    pg.evaluate("window.__mark=2"); open('/home/claude/or/web/version.txt','w').write(str(int(time.time()*1000)+5))
    pg.evaluate("verCheck('timer')"); pg.wait_for_timeout(1500)
    print('on Home → reloaded by itself:', pg.evaluate("window.__mark===undefined"))
    print('errors', errs or 'none'); b.close()

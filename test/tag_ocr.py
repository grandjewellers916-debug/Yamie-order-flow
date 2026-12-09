# Real OCR of a generated tag image; Tesseract files served from npm (cd /tmp/tjs && npm i tesseract.js@5.1.1 tesseract.js-core@5.1.1 @tesseract.js-data/eng). Server :8789 with data.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':430,'height':900})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    import re, os
    def cdn(route):
        u=route.request.url; m=re.match(r'https://cdn\.jsdelivr\.net/npm/((?:@[^/]+/)?[^@/]+)(?:@[^/]+)?/(.*)', u)
        f=os.path.join('/tmp/tjs/node_modules', m.group(1), m.group(2)) if m else None
        if f and os.path.isfile(f): route.fulfill(path=f, headers={'access-control-allow-origin':'*'})
        else: print('MISS', u); route.abort()
    ctx.route('https://cdn.jsdelivr.net/**', cdn)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8789/orders/'); pg.wait_for_timeout(800)
    pg.click('.users button:has-text("Praveen")')
    for d in '4321': pg.click(f'.pad button:has-text("{d}")')
    pg.wait_for_timeout(2500)
    pg.evaluate("""(()=>{const o=orders.find(x=>x.items&&x.items.length&&x.recv&&x.recv.length);o.finals=[];o.items.forEach(it=>{delete it.tag});openOrder(o.id);shFinal()})()""")
    pg.wait_for_timeout(600)
    iid=pg.evaluate("getO().items[0].id")
    with pg.expect_file_chooser() as fc: pg.click('#tagPop button:has-text("Choose a tag photo")')
    fc.value.set_files('/tmp/tag.jpg')
    for i in range(60):
        pg.wait_for_timeout(1000)
        t=pg.evaluate("(id)=>FN.items[id].tag||null", iid)
        if t: break
    print('tag:', t); print('stones', pg.evaluate("(id)=>FN.items[id].stones", iid), 'huid', pg.evaluate("(id)=>FN.items[id].huid", iid))
    pg.locator('#fnItems .stone').first.screenshot(path='/tmp/tagitem.png')
    print(errs); b.close()

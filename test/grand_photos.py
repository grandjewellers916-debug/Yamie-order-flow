# Grand order: several photos per item (form, list badge, save round trip, card). Server: PORT=8789 node test/server.mjs
from playwright.sync_api import sync_playwright
P = '/logo-red.png'
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2)
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8789/orders/'); pg.wait_for_timeout(800)
    pg.click('.users button:has-text("Praveen")')
    for d in '4321': pg.click(f'.pad button:has-text("{d}")')
    pg.wait_for_timeout(2000)
    pg.evaluate("openGrand()"); pg.wait_for_timeout(800); pg.evaluate("gNew()"); pg.wait_for_timeout(500)
    for k in range(7): pg.evaluate(f"gAddPic(0,'{P}?{k}')")
    n = pg.evaluate("gPics(GF.lines[0]).length"); thumbs = pg.locator('.gLine .phRow .ph').count()
    print('photos on line:', n, 'thumbs:', thumbs, 'add buttons:', pg.locator('.gLine .phRow .addPh').count())
    assert n == 6 and thumbs == 6
    pg.evaluate("gDelPic(0,0)"); print('after deleting first:', pg.evaluate("[GF.lines[0].img, GF.lines[0].more.length]"))
    assert pg.evaluate("GF.lines[0].img") == P + '?1'
    o = pg.evaluate(f"""api('grand/save',{{o:{{type:'stock',vendor:'Thrissur Chains',vphone:'9847000099',by:'Anu',purity:'22K (916)',lockPur:true,photos:true,lines:[
      {{item:'Chain',model:'Ganguly',wt:8,qty:2,size:'8 pidi',img:'{P}?a',more:['{P}?b','{P}?c']}},{{item:'Anklet',model:'Sachin',wt:16,qty:1,size:'10 in',img:'{P}?d'}}]}}}}).then(d=>d.o)""")
    print('saved more:', o['lines'][0].get('more'), o['lines'][1].get('more'))
    assert o['lines'][0]['more'] == [P + '?b', P + '?c'] and o['lines'][1]['more'] == []
    h = pg.evaluate(f"gCard({{...{{}}, ...(window._o={__import__('json').dumps(o)})}}).then(u=>new Promise(r=>{{const i=new Image();i.onload=()=>r([i.width,i.height]);i.src=u}}))")
    h0 = pg.evaluate("(()=>{const o=JSON.parse(JSON.stringify(window._o));o.lines[0].more=[];return gCard(o).then(u=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.width,i.height]);i.src=u}))})()")
    print('card size with extra photos:', h, 'without:', h0); assert h[1] > h0[1]
    pg.evaluate("api('grand/list').then(d=>{gOrders=d.orders})"); pg.wait_for_timeout(800)
    pg.evaluate(f"gEdit('{o['id']}')"); pg.wait_for_timeout(800)
    badge = pg.locator('.gRow .gPic i').all_inner_texts(); print('list badge:', badge); assert badge == ['+2']
    pg.screenshot(path='/tmp/gp.png', full_page=True)
    print('errors:', errs); assert not errs
    print('grand_photos OK')
    b.close()

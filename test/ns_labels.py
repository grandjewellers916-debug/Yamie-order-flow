# New stock (Grand) label info: group items, set NLC etc., tick, print, share picture. Server :8789 seeded (shell_ui + desk_ui).
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 430, 'height': 1000})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8789/orders/'); pg.wait_for_timeout(800)
    pg.click('.users button:has-text("Praveen")')
    for d in '4321': pg.click(f'.pad button:has-text("{d}")')
    pg.wait_for_timeout(2500)
    bill = {'date': pg.evaluate('today()'), 'brand': 'grand', 'kind': 'supplier', 'supplier': 'Kerala Casting', 'billNo': 'KC-77', 'hmRate': '45', 'lines': [
        {'item': 'Casting Rings', 'purity': '22K', 'pcs': 6, 'gross': '7.970', 'tagPc': '', 'stoneWt': '0.240', 'mk': '92', 'stoneChg': '600', 'hm': '', 'note': ''},
        {'item': 'CNC Ring', 'purity': '22K', 'pcs': 3, 'gross': '5.021', 'tagPc': '', 'stoneWt': '', 'mk': '92', 'stoneChg': '', 'hm': '', 'note': ''},
        {'item': 'Rudraksha', 'purity': '22K', 'pcs': 1, 'gross': '8.040', 'tagPc': '', 'stoneWt': '2.230', 'mk': '93', 'stoneChg': '', 'hm': '', 'note': ''}]}
    pg.evaluate("(b)=>api('np/save',{bill:b})", bill)
    pg.evaluate("openNs('bills')"); pg.wait_for_timeout(1200)
    bid = pg.evaluate("NS.bills.find(x=>x.billNo==='KC-77').id")
    pg.evaluate("(id)=>{NS.open=id;renderNs()}", bid); pg.wait_for_timeout(300)
    print('section:', pg.locator('.nsLbl').count(), pg.inner_text('.nsLbl')[:120].replace('\n', ' | '))
    pg.click('.nsLbl button:has-text("Set label info")'); pg.wait_for_timeout(300)
    print('cards:', pg.locator('.nsLi').count(), 'touch/item/wt prefilled:', pg.input_value('#nsLi0 input[data-k="touch"]'), pg.input_value('#nsLi0 input[data-k="item"]'), pg.input_value('#nsLi0 input[data-k="wmin"]'))
    pg.fill('#nsLi0 input[data-k="shop"]', 'Ladies Ring'); pg.fill('#nsLi0 input[data-k="nlc"]', '6150'); pg.fill('#nsLi0 input[data-k="wast"]', '12'); pg.fill('#nsLi0 input[data-k="fva"]', '350'); pg.fill('#nsLi0 input[data-k="stone"]', '100')
    pg.locator('#nsLi1 .nsLiHd input').check(); pg.click('button:has-text("Copy to ticked")')
    print('copied nlc to item 2:', pg.input_value('#nsLi1 input[data-k="nlc"]'))
    pg.fill('#nsLi1 input[data-k="fva"]', '300')
    pg.fill('#nsLi2 input[data-k="nlc"]', '6200'); pg.fill('#nsLi2 input[data-k="wast"]', '10')
    pg.screenshot(path='/tmp/nl_sheet.png', full_page=True)
    pg.click('.sheet button:has-text("Save label info")'); pg.wait_for_timeout(1000)
    pg.locator('.nsLbl .nsTick input').first.check(); pg.wait_for_timeout(1000)
    pg.click('.nsLbl button:has-text("Edit label info")'); pg.wait_for_timeout(300)
    pg.fill('#nsLi2 input[data-k="nlc"]', '6250'); pg.click('.sheet button:has-text("Save label info")'); pg.wait_for_timeout(1000)
    lbl = pg.evaluate("(id)=>NS.bills.find(x=>x.id===id).lbl", bid)
    for r in lbl: print(r)
    pg.locator('.nsLbl').screenshot(path='/tmp/nl_sec.png')
    # edit the bill: label info must survive
    pg.evaluate("(id)=>nsEdit(id)", bid); pg.wait_for_timeout(300); pg.evaluate("nsSave()"); pg.wait_for_timeout(1500)
    print('after bill edit rows:', len(pg.evaluate("(id)=>NS.bills.find(x=>x.id===id).lbl||[]", bid)))
    img = pg.evaluate("(id)=>nsLblImg(NS.bills.find(x=>x.id===id))", bid)
    import base64; open('/tmp/nl_share.jpg', 'wb').write(base64.b64decode(img.split(',')[1]))
    pg.evaluate("window.print=()=>{}"); pg.evaluate("(id)=>nsLblPrint(id)", bid)
    pg.wait_for_timeout(200); print('print rows:', pg.locator('#printArea .nsLp tbody tr').count())
    print(errs); b.close()

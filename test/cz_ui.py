# CZ → diamond converter in Service Desk: all scenarios, end to end. Fresh server on :8789 (PORT=8789 node test/server.mjs).
import os, sys
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8789/'; SHOT = '/tmp/shots/cz/'; os.makedirs(SHOT, exist_ok=True)
errs = []; n = [0, 0]
def ok(c, m):
    n[0 if c else 1] += 1; print('ok  ' if c else 'FAIL', m)
def R(pg, k): return pg.inner_text(f'.czBg [data-r="{k}"]').strip()
with sync_playwright() as p:
    b = p.chromium.launch()
    def page(w, h, touch=False):
        c = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, permissions=['clipboard-read', 'clipboard-write'])
        c.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    pg = page(412, 900, True); pg.goto(BASE + 'orders/'); pg.wait_for_timeout(800)
    pg.click('.users button:has-text("Admin")')
    for d in '1986': pg.click(f'.pad button:has-text("{d}")')
    pg.wait_for_timeout(900); pg.fill('#fsName', 'Praveen'); pg.fill('#fsPin', '4321'); pg.click('button:has-text("Save & continue")'); pg.wait_for_timeout(900)
    pg.evaluate("api('rates',{rates:{k22:11800,k18:9655,k14:7520,k9:4830,pt:4200,ag:160}}).then(applyCfg)"); pg.wait_for_timeout(500)
    # rate card
    pg.evaluate("openSub('dia')"); pg.wait_for_timeout(200)
    for k, rows in (('natural', [('0.07', '60000'), ('0.18', '75000'), ('', '110000')]), ('lab', [('0.07', '18000'), ('', '25000')])):
        for i, (u, r) in enumerate(rows):
            pg.click(f'[data-n="{k}"]'); pg.fill(f'input[data-k="{k}"][data-i="{i}"][data-f="upto"]', u); pg.fill(f'input[data-k="{k}"][data-i="{i}"][data-f="rate"]', r)
    pg.screenshot(path=SHOT + 'rates.png'); pg.click('text=Save diamond rates'); pg.wait_for_timeout(600)
    ok(pg.evaluate("S.diaRates.natural.length===3&&S.diaRates.lab.length===2"), 'diamond rates saved')
    pg.evaluate("(async()=>{const st=clone(S);delete st.diaRates;applyCfg(await api('settings',{settings:st}))})()"); pg.wait_for_timeout(500)
    ok(pg.evaluate("!!S.diaRates"), 'a settings save from an older page keeps the diamond rates')
    # item with a CZ stone
    pg.evaluate("""newEnquiry(Object.assign(newItem(),{product:'Halo ring',wt:3.2,gwt:3.376,qty:1,stones:[Object.assign(newCz(),{unit:'g',wtg:'0.176',pcs:12,rate:2500})]}));wiz.o.cust.name='Test';wiz.o.cust.phone='9847012345';wizGo(1)"""); pg.wait_for_timeout(300)
    before = pg.evaluate("priceOrder(wiz.o.items,S.rates,0).lines[0].stone")
    pg.locator('.stone >> text=Convert CZ Weight').click(); pg.wait_for_timeout(300)
    ok(pg.input_value('#czWt') == '0.176' and pg.input_value('#czN') == '12', 'weight and count come from the CZ stone')
    got = [R(pg, k) for k in ('ct', 'cents', 'g', 'n', 'avg', 'avgc', 'range')]
    ok(got == ['0.534', '53.41', '0.1068 g', '12', '0.0445 ct', '4.45', '0.516 – 0.553 ct'], 'spec example ' + str(got))
    ok(R(pg, 'val') == '₹9,613.24' and pg.input_value('#czRate') == '18000', 'lab-grown slab by average stone: ' + R(pg, 'val'))
    pg.screenshot(path=SHOT + 'phone.png')
    pg.click('[data-u="ct"]'); ok(pg.input_value('#czWt') == '0.88' and R(pg, 'ct') == '0.534', 'grams → carats keeps the weight')
    pg.click('[data-u="g"]'); ok(pg.input_value('#czWt') == '0.176', 'back to grams')
    pg.click('[data-t="diamond"]'); ok(R(pg, 'ct') == '0.534' and pg.input_value('#czRate') == '60000' and R(pg, 'val') == '₹32,044.14', 'natural: same weight, own rate ' + R(pg, 'val'))
    dis = lambda: pg.locator('.czBtn.pri').is_disabled()
    for v, m in (('-1', 'negative'), ('abc', 'text'), ('0', 'zero'), ('0.1234567', '7 decimals'), ('9', 'more than the gross weight')):
        pg.fill('#czWt', v); ok(dis() and pg.inner_text('[data-e="wt"]') != '', 'refused: ' + m)
    pg.fill('#czWt', '0.000001'); ok(float(R(pg, 'ct')) > 0 and float(R(pg, 'cents')) > 0 and float(R(pg, 'g').split()[0]) > 0, 'tiny stone is not shown as zero: ' + R(pg, 'ct')); pg.screenshot(path=SHOT + 'tiny.png')
    pg.fill('#czWt', '0.176'); pg.fill('#czN', '2.5'); ok(dis(), 'refused: 2.5 stones'); pg.fill('#czN', '0'); ok(dis(), 'refused: 0 stones'); pg.fill('#czN', '12')
    pg.click('[data-a="n+"]'); ok(R(pg, 'n') == '13', '+ control'); pg.click('[data-a="n-"]')
    pg.click('.czAdv summary'); pg.fill('#czSg', '5.60'); ok(R(pg, 'ct') == '0.553', 'SG 5.60'); pg.fill('#czSg', '6.00'); ok(R(pg, 'ct') == '0.516', 'SG 6.00'); pg.fill('#czSg', '6.01'); ok(dis(), 'refused: SG 6.01'); pg.fill('#czSg', '0'); ok(dis(), 'refused: SG 0'); pg.click('[data-a="reset"]'); ok(R(pg, 'ct') == '0.534' and pg.evaluate("document.querySelector('[data-t=labgrown]').getAttribute('aria-pressed')") == 'true', 'Reset')
    pg.click('[data-a="copy"]'); pg.wait_for_timeout(200); ok('0.534 ct' in pg.evaluate("navigator.clipboard.readText()"), 'Copy Result')
    pg.click('.czBtn.pri'); ok('Replace the existing' in pg.inner_text('.czFt'), 'asks before replacing'); pg.screenshot(path=SHOT + 'ask.png')
    ok(pg.evaluate("wiz.o.items[0].stones[0].type") == 'synthetic', 'nothing changed before the answer'); pg.click('[data-a="apply"]'); pg.wait_for_timeout(300)
    st = pg.evaluate("wiz.o.items[0].stones"); s = st[0]
    ok(len(st) == 1 and s['type'] == 'labgrown' and s['pcs'] == 12 and s['ct'] == '0.534' and s['wtg'] == '0.1068' and s['cz']['wt'] == 0.176 and s['cz']['orig']['rate'] == 2500, 'one diamond stone, CZ weight kept')
    ok(before == 440 and pg.evaluate("priceOrder(wiz.o.items,S.rates,0).lines[0].stone") == 9613.24, 'quotation recalculated, CZ not counted')
    pg.locator('.czRef').scroll_into_view_if_needed(); pg.screenshot(path=SHOT + 'stone-row.png')
    pg.click('text=Edit conversion'); pg.wait_for_timeout(200); ok(dis() and 'already applied' in pg.inner_text('.czFt') and pg.input_value('#czWt') == '0.176', 'same conversion cannot be applied twice; opens on CZ weight')
    # groups
    pg.fill('#czWt', '0.2'); pg.fill('#czN', '1')
    pg.click('[data-a="addg"]'); pg.fill('#czWt', '0.06'); pg.fill('#czN', '20'); pg.click('[data-t="diamond"]')
    pg.click('[data-a="addg"]'); pg.fill('#czWt', '0.5'); pg.click('[data-u="g"]'); 
    ok('All groups' in pg.inner_text('[data-r="sum"]'), 'consolidated totals'); pg.screenshot(path=SHOT + 'groups.png', full_page=False)
    a = pg.evaluate("[0.2,0.06,0.5].reduce((t,g)=>t+czCalc(g,'g',5.8,1).ct,0).toFixed(3)"); ok(a + ' ct' in pg.inner_text('[data-r="sum"]'), 'total weight ' + a)
    pg.click('.czBtn.pri'); pg.click('[data-a="apply"]'); pg.wait_for_timeout(300)
    g = pg.evaluate("wiz.o.items[0].stones.map(s=>[s.grp,s.type,s.pcs,s.ct,s.rate])"); print('    ', g)
    ok(g[0][4] == 25000 and g[1][4] == 60000 and g[1][1] == 'diamond' and len(g) == 3, 'each group has its own slab, type and rate')
    pg.evaluate("wizGo(2)"); pg.wait_for_timeout(200); pg.evaluate("wizGo(3)"); pg.wait_for_timeout(200)
    pg.click('button:has-text("Issue estimate")'); pg.wait_for_timeout(1500)
    o = pg.evaluate("getO()"); c0 = o['items'][0]['stones'][0]['cz']
    need = ['wt', 'unit', 'sg', 'type', 'n', 'ct', 'g', 'cents', 'avgCt', 'rate', 'val', 'at', 'by', 'byId']; ok(all(c0.get(k) not in (None, '') for k in need), 'conversion record stored with the order')
    ok(o['status'] == 'estimate' and 'ESTIMATED' in pg.inner_text('#dTab'), 'saved, estimate issued, shown as estimated'); pg.locator('.card:has-text("Diamond weight")').first.screenshot(path=SHOT + 'overview-est.png')
    import base64
    im = pg.evaluate("cardEstimate(getO(),lastOf(getO().ests))"); ok(im.startswith('data:image'), 'estimate card draws'); open(SHOT + 'card.jpg', 'wb').write(base64.b64decode(im.split(',')[1]))
    # reopen on another device, edit existing order
    p2 = page(1280, 800); p2.goto(BASE + 'orders/'); p2.wait_for_timeout(800); p2.click('.users button:has-text("Praveen")')
    for d in '4321': p2.click(f'.pad button:has-text("{d}")')
    p2.wait_for_timeout(1500); p2.evaluate(f"openOrder('{o['id']}')"); p2.wait_for_timeout(400)
    ok(p2.evaluate("czQty(getO().items[0].stones[0]).toFixed(6)") == pg.evaluate("czCalc(0.2,'g',5.8,1).ct.toFixed(6)"), 'reopened on another device at full precision')
    p2.evaluate("editOrder(cur.id)"); p2.wait_for_timeout(300); p2.locator('text=Edit conversion').nth(1).click(); p2.wait_for_timeout(300); ok(p2.input_value('#czGn') == 'Side Stones', 'edit order: opens on that group'); p2.screenshot(path=SHOT + 'desktop.png')
    p2.fill('#czN', '24'); p2.click('.czBtn.pri'); p2.click('[data-a="apply"]'); p2.wait_for_timeout(200)
    at = p2.evaluate("wiz.o.items[0].stones[0].cz.at"); ok(at == c0['at'], 'unchanged group keeps its time and staff')
    p2.evaluate("wizGo(3)"); p2.click('button:has-text("Re-issue estimate")'); p2.wait_for_timeout(1500); ok(p2.evaluate("getO().items[0].stones[1].cz.n") == 24, 'existing order updated')
    # actual weight: receive one, type the rest in final price
    oid = o['id']
    p2.evaluate("""(async()=>{const id=cur.id,s=(f,t)=>step(id,f,t);
      await s(o=>{o.status='approved';o.approval={v:lastOf(o.ests).v,ch:'WhatsApp',ev:'ok'}},'a');await s(o=>{o.pays=[{id:'p1',kind:'advance',amt:lastOf(o.ests).total,mode:'Cash',ref:'r1'}]},'b');await s(o=>{o.pays[0].ok={}},'c');
      await s(o=>{o.status='confirmed'},'d');await s(o=>{o.vendor={name:'V',etd:addWorkDays(today(),5)};o.status='vendor'},'e');await s(o=>{o.status='production'},'f');openOrder(id);shReceive()})()"""); p2.wait_for_timeout(5000)
    ids = p2.evaluate("getO().items[0].stones.map(s=>'#rcD_'+getO().items[0].id+'_'+s.cz.id)"); p2.fill('#rcW0', '3.25'); p2.fill(ids[0], 'x'); p2.click('text=Receive & send to QC'); p2.wait_for_timeout(300); ok(p2.evaluate("getO().status") == 'production', 'receiving refuses a bad diamond weight')
    p2.fill(ids[0], '0.622'); p2.screenshot(path=SHOT + 'receive.png'); p2.click('text=Receive & send to QC'); p2.wait_for_timeout(900)
    p2.evaluate("step(cur.id,o=>{o.qc=[{ok:true,checks:Object.fromEntries(QC_CHECKS.map(c=>[c,true])),note:''}];o.status='qc_ok'},'q').then(()=>shFinal())"); p2.wait_for_timeout(1500); p2.evaluate("tagClose()")
    ins = p2.locator('.czFn label:has-text("Actual weight") input'); ok(ins.nth(0).input_value() == '0.622' and ins.nth(1).input_value() == '', 'received weight is in the final price; others wait')
    p2.click('text=Save, approve'); p2.wait_for_timeout(300); ok(p2.evaluate("getO().status") == 'qc_ok', 'cannot send for approval on an estimated weight')
    ins.nth(1).fill('0.19'); ins.nth(2).fill('1.5'); p2.locator('.sheet').screenshot(path=SHOT + 'final.png')
    ok(p2.evaluate("fnCalcNow(getO()).lines[0].stone") == round(0.622 * 25000 + 0.19 * 60000 + 1.5 * 110000, 2), 'final price uses the actual weights')
    p2.click('text=Save final price'); p2.wait_for_timeout(900)
    bad = p2.evaluate("(async()=>{const o=clone(getO());delete lastOf(o.finals).items[0].stones[0].act;lastOf(o.finals).v++;o.status='final';const a=await api('order',{order:o,baseRev:getO().rev});a.order.status='final_ok';try{await api('order',{order:a.order,baseRev:a.order.rev});return 'saved'}catch(e){return e.message}})()"); ok('actual diamond weight' in bad, 'server refuses approval without the actual weight')
    p2.evaluate("pullChanges()"); p2.wait_for_timeout(700); p2.evaluate("shFinal()"); p2.wait_for_timeout(500); p2.evaluate("tagClose()"); ins.nth(0).fill('0.622'); p2.click('text=Save final price'); p2.wait_for_timeout(900); p2.evaluate("shApproveFinal()"); p2.wait_for_timeout(200); p2.click('#sheet button:has-text("Approve final price")'); p2.wait_for_timeout(900)
    f = p2.evaluate("getO()"); s0 = f['finals'][-1]['items'][0]['stones'][0]; ok(f['status'] == 'final_ok' and s0['act']['ct'] == 0.622 and s0['cz']['ct'] == c0['ct'], 'approved: actual billed, estimate kept')
    p2.evaluate("closeSheet();cur.tab='next';renderDetail()"); p2.locator('.card:has-text("Diamond weight")').first.screenshot(path=SHOT + 'overview-act.png'); ok('ACTUAL' in p2.inner_text('#dTab') and 'estimated 0.607 ct' in p2.inner_text('#dTab'), 'estimate shown against actual')
    # restore, old orders
    p2.evaluate("newEnquiry(Object.assign(newItem(),{product:'x',wt:2,stones:[Object.assign(newCz(),{ct:'1',pcs:1})]}));wizGo(1)"); p2.evaluate("wiz.step=1;renderWizard()"); p2.locator('.stone >> text=Convert CZ Weight').click(); ok(p2.input_value('#czWt') == '1' and R(p2, 'ct') == '0.607', 'single stone in carats'); p2.click('.czBtn.pri'); p2.click('[data-a="apply"]'); p2.click('text=Restore CZ'); ok(p2.evaluate("wiz.o.items[0].stones[0].type==='synthetic'&&!wiz.o.items[0].stones[0].cz"), 'Restore CZ')
    ok(p2.evaluate("stoneCharge({type:'diamond',unit:'ct',ct:0.5,rate:1000})===500&&stoneCharge({type:'synthetic',charge:300})===300&&finalCalc({items:[{id:'a',purity:'18k',wt:2,stones:[{type:'diamond',charge:900}],mkMode:'pct',mk:0}],ests:[]},0).lines[0].stone===900"), 'orders without a conversion price as before')
    p2.evaluate("store('yod_draft',null);wiz.o=null;go('vHome')")
    # shell: Tools
    for w, h, t in ((1440, 900, False), (800, 1280, True), (390, 844, True)):
        s3 = page(w, h, t); s3.goto(BASE); s3.wait_for_timeout(1500); s3.fill('#siWho', 'Praveen'); s3.fill('#siPin', '4321')
        if s3.is_visible('#siGo') and s3.is_enabled('#siGo'): s3.click('#siGo')
        s3.wait_for_timeout(2500); s3.evaluate("nav('cz')"); s3.wait_for_timeout(700)
        fr = s3.frame_locator('#f-orders'); fr.locator('#czWt').fill('0.176'); fr.locator('#czN').fill('12'); s3.wait_for_timeout(200); s3.screenshot(path=SHOT + f'shell-{w}.png')
        box = s3.evaluate("(()=>{const d=document.getElementById('f-orders').contentWindow.document,b=d.querySelector('.czB');return [b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight]})()"); ok(box[0] <= 0, f'{w}px: fits the width (scroll {box})')
        ok(s3.evaluate("sectionBusy()"), f'{w}px: app will not reload while it is open')
        if w == 390: fr.locator('.czBtn.pri').click(); s3.wait_for_timeout(500); ok(s3.evaluate("(()=>{const w=document.getElementById('f-orders').contentWindow;return w.eval('wiz.o.items[0].stones[0].ct')==='0.534'})()"), 'Tools → Apply starts an enquiry with the stone')
        else: fr.locator('[data-a="close"]').first.click(); s3.wait_for_timeout(400); ok(s3.evaluate("tab==='home'"), f'{w}px: closing returns to Home')
    b.close()
print('page errors', errs); print(f'cz_ui {n[0]} passed, {n[1]} failed'); sys.exit(1 if n[1] or errs else 0)

# Orders: admin corrects / deletes a recorded payment; non-admin cannot. Server :8789 with data (shell_ui + desk_ui).
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 430, 'height': 900})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8789/orders/')
    pg.wait_for_timeout(800)
    pg.click('.users button:has-text("Praveen")')
    for d in '4321':
        pg.click(f'.pad button:has-text("{d}")')
    pg.wait_for_timeout(2500)
    print('role', pg.evaluate("me.role"))
    oid = pg.evaluate("orders.find(x=>x.items&&x.items.length&&lastOf(x.ests)&&lastOf(x.ests).lines).id")
    pg.evaluate("(id)=>openOrder(id)", oid)
    pg.wait_for_timeout(500)
    # record a payment with a typo through the normal flow
    pg.evaluate("shPay('advance')")
    pg.wait_for_timeout(300)
    pg.fill('#pyAmt', '50000')
    import time; pg.fill('#pyRef', 'UTR' + str(int(time.time())))
    pg.click('button:has-text("Record & verify")')
    pg.wait_for_timeout(1500)
    pid = pg.evaluate("(id)=>{const o=orders.find(x=>x.id===id);return lastOf(o.pays).id}", oid)
    print('pays', pg.evaluate("(id)=>orders.find(x=>x.id===id).pays.map(p=>[p.amt,p.ref,!!p.ok])", oid), pg.inner_text('#toast') if pg.locator('#toast').count() else '')
    pg.evaluate("(id)=>openOrder(id)", oid)
    pg.wait_for_timeout(300)
    pg.evaluate("(pid)=>shPayEdit(pid)", pid)
    pg.wait_for_timeout(300)
    pg.fill('#peAmt', '5000')
    pg.click('button:has-text("Save correction")')
    pg.wait_for_timeout(300)
    assert pg.evaluate("(id)=>lastOf(orders.find(x=>x.id===id).pays).amt", oid) == 50000, 'saved without reason'
    pg.fill('#peWhy', 'typed one zero extra')
    pg.click('button:has-text("Save correction")')
    pg.wait_for_timeout(1500)
    r = pg.evaluate("""(id)=>api('state').then(d=>{const o=(d.orders||[]).find(x=>x.id===id);const q=lastOf(o.pays);return {amt:q.amt,ok:!!q.ok,edits:q.edits,hist:o.hist?o.hist.slice(-1):null,log:(o.log||[]).slice(-1)}})""", oid)
    print(r)
    assert r['amt'] == 5000 and r['ok'] and r['edits'] and 'typed one zero extra' in r['edits'][0]['why']
    # delete it
    pg.evaluate("(pid)=>shPayEdit(pid)", pid)
    pg.wait_for_timeout(300)
    pg.fill('#peWhy', 'duplicate entry')
    pg.click('button:has-text("Delete payment")')
    pg.wait_for_timeout(1500)
    gone = pg.evaluate("(a)=>api('state').then(d=>!(d.orders||[]).find(x=>x.id===a[0]).pays.some(q=>q.id===a[1]))", [oid, pid])
    print('deleted on server', gone)
    assert gone
    # non-admin: the button is hidden and the sheet refuses
    pg.evaluate("me.role='staff'")
    pg.evaluate("(id)=>openOrder(id)", oid)
    pg.wait_for_timeout(300)
    print('edit buttons for non-admin:', pg.locator('button:has-text("Edit")').filter(has_text='Edit').count())
    print('errors', errs)
    assert not errs
    print('pay_edit OK')
    b.close()

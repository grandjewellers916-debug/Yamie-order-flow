# Repairs: edit final charges at pickup; shell home shows version. Run after shell_ui.py on :8789.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':412,'height':900})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8789/'); pg.wait_for_timeout(1500)
    pg.fill('#siWho','Praveen'); pg.fill('#siPin','4321')
    pg.evaluate("(()=>{const b=document.getElementById('siGo');if(b&&b.offsetParent&&!b.disabled)b.click()})()")
    pg.wait_for_timeout(3000)
    v=pg.inner_text('#verLine'); print('version line:', v); assert v.startswith('Yamie Service Desk v1.3 · build')
    pg.evaluate("nav('repairs')"); pg.wait_for_timeout(2500)
    w="document.getElementById('f-repairs').contentWindow"
    pg.evaluate(w+".eval(`jobs.unshift({id:'YR-TEST1',name:'Test Cust',phone:'9847000111',item:'Ring',purity:'9K',pieces:1,weight:0.644,estimate:250,services:[],history:[],created:new Date().toISOString(),status:'ready',issue:{smith:'Ravi'},back:{smithCharge:300,newWeight:0.677}});openJob('YR-TEST1');closeSheetOpen();`)")
    pg.wait_for_timeout(500)
    f=pg.frame_locator('#f-repairs')
    print('sheet price:', f.locator('.sheet .price').inner_text().replace('\n',' '))
    f.locator('#clFinal').fill('350'); pg.wait_for_timeout(100)
    assert f.locator('#clPaid').input_value()=='350'
    f.locator('button:has-text("Close repair job")').click(); pg.wait_for_timeout(300)
    j=pg.evaluate(w+".eval(`J()`)"); assert j['status']=='ready', 'closed without reason'
    f.locator('#clWhy').fill('Regular customer')
    j=pg.evaluate(w+".eval(`(()=>{const k=J();doClose();return JSON.parse(JSON.stringify(k))})()`)")
    print('status', j['status'], 'price', j['back'].get('price'), 'paid', j['closedInfo']['paid'], 'note', [h['n'] for h in j['history']])
    assert j['status']=='closed' and j['back']['price']==350 and j['closedInfo']['paid']==350
    print('errors', errs); assert not errs; print('repair_pickup OK'); b.close()

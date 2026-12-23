# Repairs: edit repair details. Run after shell_ui.py on :8789.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':412,'height':900})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8789/'); pg.wait_for_timeout(1500)
    pg.fill('#siWho','Praveen'); pg.fill('#siPin','4321')
    pg.evaluate("(()=>{const b=document.getElementById('siGo');if(b&&b.offsetParent&&!b.disabled)b.click()})()")
    pg.wait_for_timeout(3000)
    pg.evaluate("nav('repairs')"); pg.wait_for_timeout(2500)
    w="document.getElementById('f-repairs').contentWindow"
    pg.evaluate(w+".eval(`jobs.unshift({id:'YR-TEST2',name:'Test Cust',phone:'9847000111',source:'Yamie jewellery',item:'Ring',purity:'9K',pieces:1,weight:0.644,condition:'Broken',services:[{i:0,q:1,name:SVC()[0].name,min:+SVC()[0].min||0}],extra:0,estimate:calc({services:[{i:0,q:1,min:+SVC()[0].min||0}],extra:0}),history:[],created:new Date().toISOString(),status:'received'});openJob('YR-TEST2');`)")
    pg.wait_for_timeout(500)
    f=pg.frame_locator('#f-repairs')
    f.locator('button:has-text("Edit repair details")').click(); pg.wait_for_timeout(400)
    f.locator('[data-esvc="1"]').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/redit.png')
    f.locator('#edName').fill('Muhammed Rizan'); f.locator('#edPhone').fill('8111935081'); f.locator('#edWeight').fill('0.650')
    f.locator('[data-esvc="1"]').check(); pg.wait_for_timeout(100)
    est=f.locator('#edEst').inner_text(); print('new estimate', est)
    f.locator('button:has-text("Save changes")').click(); pg.wait_for_timeout(200)
    assert pg.evaluate(w+".eval(`J().name`)")=='Test Cust', 'saved without reason'
    f.locator('#edWhy').fill('Wrong name and number')
    j=pg.evaluate(w+".eval(`(()=>{saveJobEdit();return JSON.parse(JSON.stringify(J()))})()`)")
    print(j['name'], j['phone'], j['weight'], [s['name'] for s in j['services']], j['estimate'], j['status']); print(j['history'][-1]['n'])
    assert j['name']=='Muhammed Rizan' and j['phone']=='8111935081' and len(j['services'])==2 and j['status']=='received'
    print('errors', errs); assert not errs; print('repair_edit OK'); b.close()

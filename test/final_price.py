# Orders: final price sheet - stones, making before/after, HUID, round to next 50, advance, balance, send.
# Server on :8789 with data (run shell_ui.py and desk_ui.py first).
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 430, 'height': 900})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8789/orders/')
    pg.wait_for_timeout(800)
    pg.click('.users button:has-text("Praveen")')
    for d in '4321':
        pg.click(f'.pad button:has-text("{d}")')
    pg.wait_for_timeout(2500)
    oid = pg.evaluate("""(()=>{const o=orders.find(x=>x.items&&x.items.length);if(!o.ono)o.ono='YO-TEST';const it=o.items[0];
      it.mkMode='pct';it.mk=35;it.mkD='';it.stones=[{type:'labgrown',unit:'ct',ct:0.5,rate:14000}];it.huid=0;it.other=0;it.purity='18k';S.rates.k18=S.rates.k18||9825;
      o.recv=[{wts:{[it.id]:1.702},purs:{},gwts:{}}];o.status='qc_ok';o.finals=[];
      o.pays=[{kind:'advance',amt:5000,ok:true},{kind:'balance',amt:1000,ok:false}];
      o.items=[it];if(!lastOf(o.ests)||!lastOf(o.ests).lines)o.ests=[Object.assign(priceOrder(o.items,S.rates,0),{items:o.items,v:1})];openOrder(o.id);return o.id})()""")
    pg.wait_for_timeout(500)
    pg.evaluate("(id)=>{const o=orders.find(x=>x.id===id);o.items[0].other=7000}", oid)
    pg.evaluate("shFinal()")
    pg.wait_for_timeout(600)
    assert pg.locator('#tagPop').count() == 1, 'tag pop-up missing'
    print('pop-up:', pg.inner_text('#tagPop .tagBox').replace('\n', ' | ')[:200])
    pg.screenshot(path='/tmp/tagpop.png')
    assert pg.evaluate("fnCalcNow(getO()).lines[0].other") == 0, 'other charges not cleared'
    pg.click('button:has-text("Skip")')
    pg.evaluate("(id)=>tagApply(id, parseTag('STD1234 18KT G.WT 1.850 N.WT 1.650 DIA WT 0.55 CTS DIA VALUE 7700 MC 18% HUID AB12C3 XY45Z6'))", pg.evaluate("getO().items[0].id"))
    pg.wait_for_timeout(300)
    tg = pg.evaluate("(()=>{const b=fnCalcNow(getO());const e=FN.items[getO().items[0].id];return {stone:b.lines[0].stone,huid:e.huid,ct:e.stones[0].ct,sum:document.querySelector('#fnItems').innerText}})()")
    print('from tag:', tg['stone'], tg['huid'], tg['ct'])
    assert tg['stone'] == 7700 and tg['huid'] == '2' and tg['ct'] == 0.55 and 'differs from the weight received' in tg['sum']
    pg.locator('#fnItems .stone').first.screenshot(path='/tmp/tagitem.png')
    st = pg.locator('#fnItems .stone').first
    st.locator('.fnStone input').nth(0).fill('0.6')
    st.locator('.fnStone input').nth(1).fill('14000')
    st.locator('input[placeholder="same"]').first.fill('20')
    st.locator('input[placeholder="0 if no HUID"]').fill('1')
    pg.evaluate("fnLive()")
    pg.wait_for_timeout(200)
    r = pg.evaluate("""(()=>{const b=fnCalcNow(getO());return {total:b.total,raw:b.raw,stone:b.lines[0].stone,va:b.lines[0].va,mkFull:b.lines[0].mkFull,
      huid:b.huid,ship:b.ship,save:b.save,paid:b.paid,bal:b.balance,round:b.roundTo,mode:b.roundMode,unv:b.unverified,rate:b.lines[0].rate}})()""")
    print(r)
    metal = r['rate'] * 1.702
    assert abs(r['stone'] - 0.6 * 14000) < 0.01
    assert abs(r['va'] - metal * 0.2) < 0.05 and abs(r['mkFull'] - metal * 0.35) < 0.05
    assert r['huid'] == 80 and r['ship'] == 0
    assert r['total'] % 50 == 0 and r['total'] >= r['raw'] and r['total'] - r['raw'] < 50
    assert r['paid'] == 5000 and r['bal'] == r['total'] - 5000 and r['unv'] == 1000 and r['save'] > 0
    box = pg.inner_text('#fnBox')
    for w in ['Balance payable', 'Making as quoted', 'Customer saves', 'HUID', 'Advance paid']:
        assert w in box, w
    pg.screenshot(path='/tmp/fin1.png', full_page=True)
    pg.locator('#fnBox').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/fin2.png')
    pg.locator('#fnItems').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/fin3.png')
    pg.evaluate("window.__sent=0; window.sendReady=(id)=>{window.__sent=id}")
    pg.click('button:has-text("send to customer")')
    pg.wait_for_timeout(1500)
    o = pg.evaluate("""(id)=>{const o=orders.find(x=>x.id===id);const f=lastOf(o.finals);
      return {status:o.status,n:o.finals.length,huid:f.items[0].huid,mkD:f.items[0].mkD,total:f.total,sent:window.__sent}}""", oid)
    print(o)
    assert o['status'] == 'final_ok' and o['n'] == 1 and str(o['huid']) == '1' and str(o['mkD']) == '20' and o['sent'] == oid
    # customer replies COURIER: delivery charges go into the final settlement
    pg.evaluate("(id)=>openOrder(id)", oid); pg.wait_for_timeout(300)
    pg.evaluate("window.__wa=null; window.openWa=(p,t)=>{window.__wa=t}")
    pg.evaluate("shDelivery()"); pg.wait_for_timeout(300)
    pg.evaluate("dvMode('courier')"); pg.fill('#dvRate', '250'); pg.fill('#dvAddr', 'Kadavanthra, Kochi 682020'); pg.fill('#dvEv', 'WhatsApp: courier please')
    pg.evaluate("dvLive()"); pg.wait_for_timeout(100)
    print(pg.inner_text('#dvSum').replace('\n', ' | '))
    pg.click('button:has-text("send confirmation")'); pg.wait_for_timeout(1500)
    d = pg.evaluate("""(id)=>{const o=orders.find(x=>x.id===id);const f=lastOf(o.finals);return {n:o.finals.length,ship:f.ship,total:f.total,ok:!!f.ok,mode:o.delivery.mode,wa:window.__wa,status:o.status}}""", oid)
    print(d)
    assert d['n'] == 2 and d['ship'] == 250 and d['total'] > o['total'] and d['total'] % 50 == 0 and d['ok'] and d['mode'] == 'courier' and 'Balance payable' in d['wa']
    # changes mind: pickup removes the charges again
    pg.evaluate("shDelivery()"); pg.wait_for_timeout(300); pg.evaluate("dvMode('pickup')"); pg.click('button:has-text("send confirmation")'); pg.wait_for_timeout(1500)
    d2 = pg.evaluate("(id)=>{const o=orders.find(x=>x.id===id);const f=lastOf(o.finals);return {n:o.finals.length,ship:f.ship,total:f.total,mode:o.delivery.mode}}", oid)
    print(d2); assert d2['ship'] == 0 and d2['total'] == o['total'] and d2['mode'] == 'pickup'
    pg.evaluate("shFinal()")
    pg.wait_for_timeout(300)
    again = pg.evaluate("fnCalcNow(getO()).total")
    print('reopen keeps edits:', again == o['total'])
    assert again == o['total']
    print('errors', errs)
    assert not errs
    print('final_price OK')
    b.close()

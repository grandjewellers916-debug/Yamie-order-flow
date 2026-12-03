"""Diamond calculator UI checks. Run: python3 -m http.server 8765 -d web & python3 test/diamond_ui.py"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765'
ok = 0; bad = 0
def check(name, cond, info=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; print('FAIL', name, info)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        pg = await b.new_page(viewport={'width': 1300, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/diamond/'); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.clear()"); await pg.goto(BASE + '/diamond/#m=A&s=round&ct=1'); await pg.wait_for_timeout(500)
        # acceptance table
        acc = await pg.evaluate("GEM.ACCEPT_ROUND.map(([c,m])=>[c,m,GEM.dimsFromCarat('round',c).L.toFixed(2)])")
        for c, m, got in acc: check(f'round {c} ct', got == f'{m:.2f}', got)
        # all shapes: carat <-> dims inverse, face-up area positive
        inv = await pg.evaluate("GEM.SHAPES.map(s=>{const r=GEM.dimsFromCarat(s.id,2.37,s.refRatio*1.0,s.dp);const b=GEM.caratFromDims(s.id,r.L,r.W,r.D);return [s.id,Math.abs(b.ct-2.37)<1e-9&&r.area>0]})")
        for sid, good in inv: check('inverse ' + sid, good)
        check('30 shapes', len(inv) == 30)
        # constant volume when ratio/depth change
        cv = await pg.evaluate("(()=>{const a=GEM.dimsFromCarat('oval',1.2,1.6,63);return GEM.caratFromDims('oval',a.L,a.W,a.D).ct})()")
        check('constant volume', abs(cv - 1.2) < 1e-9)
        # mode A input
        await pg.fill('#ct', '2'); await pg.wait_for_timeout(100)
        r = await pg.evaluate("YD.res()"); check('A 2ct round 8.19', f"{r['L']:.2f}" == '8.19', r['L'])
        await pg.fill('#cents', '50'); await pg.wait_for_timeout(100)
        r = await pg.evaluate("YD.res()"); check('cents 50 → 0.5ct', abs(r['ct'] - 0.5) < 1e-9 and f"{r['L']:.2f}" == '5.16')
        await pg.click('#ctPlus'); r = await pg.evaluate("YD.res()"); check('+ step', abs(r['ct'] - 0.51) < 1e-9, r['ct'])
        await pg.fill('#qty', '3'); txt = await pg.inner_text('#res'); check('total weight shown', 'TOTAL WEIGHT' in txt.upper() and '1.53' in txt, txt)
        # slider bounds
        await pg.evaluate("document.getElementById('ctSlider').value=0;document.getElementById('ctSlider').dispatchEvent(new Event('input'))")
        r = await pg.evaluate("YD.res()"); check('slider min 0.001', abs(r['ct'] - 0.001) < 1e-12, r['ct'])
        await pg.evaluate("document.getElementById('ctSlider').value=1000;document.getElementById('ctSlider').dispatchEvent(new Event('input'))")
        r = await pg.evaluate("YD.res()"); check('slider max 10', abs(r['ct'] - 10) < 1e-9 and f"{r['L']:.2f}" == '14.00')
        # mode B dims → carat (round formula)
        await pg.click('#modes button[data-m=B]'); await pg.fill('#inL', '6.5'); await pg.fill('#inW', '6.5'); await pg.fill('#inD', '4')
        r = await pg.evaluate("YD.res()"); check('B round formula', abs(r['ct'] - 6.5 * 6.5 * 4 * 0.0061) < 1e-9, r['ct'])
        # mode C constant volume via sliders
        await pg.click('#modes button[data-m=A]'); await pg.click('.shp[data-s=oval]'); await pg.fill('#ct', '1.5'); await pg.fill('#qty', '1')
        await pg.click('#modes button[data-m=C]')
        await pg.evaluate("const e=document.getElementById('ratio');e.value=1.6;e.dispatchEvent(new Event('input'))")
        r = await pg.evaluate("YD.res()"); check('C ct fixed, ratio 1.6', abs(r['ct'] - 1.5) < 1e-9 and abs(r['ratio'] - 1.6) < 1e-9, r)
        # 6 mm drawn twice as large as 3 mm (fixed 20 px/mm)
        await pg.click('#modes button[data-m=A]'); await pg.evaluate("document.getElementById('parCard').open=true"); await pg.select_option('#scale', 'fixed')
        await pg.wait_for_timeout(120); ppm = await pg.evaluate("YD.ppm()"); check('20 px/mm', abs(ppm - 20) < 1e-9, ppm)
        # comparison
        await pg.click('#modes button[data-m=D]'); await pg.click('#cmpPresets button[data-p="1"]'); await pg.wait_for_timeout(150)
        n = await pg.evaluate("YD.st().cmp.length"); check('compare 5 slots', n == 5)
        check('compare results', (await pg.inner_text('#res')).count(' ct ·') == 5)
        # export blob
        size = await pg.evaluate("""(async()=>{const c=document.createElement('canvas');return 1})()""")
        # calibration persisted
        await pg.click('#calBtn'); await pg.evaluate("const e=document.getElementById('calS');e.value=5;e.dispatchEvent(new Event('input'))"); await pg.click('#calSave')
        cal = await pg.evaluate("JSON.parse(localStorage.getItem('yd_cal'))"); check('calibration saved', cal and abs(cal['ppm'] - 5) < 1e-9, cal)
        await pg.click('#modes button[data-m=A]'); await pg.select_option('#scale', 'actual'); await pg.wait_for_timeout(120); ppm = await pg.evaluate("YD.ppm()"); check('actual size uses calibration', abs(ppm - 5) < 1e-9, ppm)
        # share link round trip
        h = await pg.evaluate("location.hash"); pg2 = await b.new_page(); await pg2.goto(BASE + '/diamond/' + h); await pg2.wait_for_timeout(300)
        check('hash restore', abs((await pg2.evaluate("YD.res().ct")) - (await pg.evaluate("YD.res().ct"))) < 1e-9)
        # render library
        pg3 = await b.new_page(viewport={'width': 1300, 'height': 900}); reqs = []
        pg3.on('request', lambda r: reqs.append(r.url)); pg3.on('pageerror', lambda e: errs.append(str(e)))
        await pg3.goto(BASE + '/diamond/#m=A&s=round&ct=1'); await pg3.evaluate("localStorage.clear()"); await pg3.reload(); await pg3.wait_for_timeout(1500)
        cnt = await pg3.evaluate("(()=>{let n=0,pv=0;for(const s of GEM.SHAPES){for(const v of ['top','45','side','pavilion']){if(GEM.ASSETS[s.id][v].status==='available'){n++;if(v==='pavilion')pv++}}}return [n,pv,GEM.ASSET_INFO.loaded]})()")
        check('32 renders loaded, no pavilion', cnt == [32, 0, True], cnt)
        async def src(o):
            await pg3.evaluate(f"YD.set({o})"); await pg3.wait_for_timeout(500); return (await pg3.evaluate("YD.last()"))[0]
        check('round top uses render', (await src("{shape:'round',tilt:0}"))['source'] == 'asset')
        check('round 45 uses render', (await src("{shape:'round',tilt:45}"))['source'] == 'asset')
        check('round side uses render', (await src("{shape:'round',tilt:90}"))['source'] == 'asset')
        x = await src("{shape:'round',tilt:180}"); check('round pavilion → 3D (missing)', x['source'] == '3d' and x['why'] == 'missing', x)
        x = await src("{shape:'round',tilt:30}"); check('odd angle → 3D', x['source'] == '3d' and x['why'] == 'angle', x)
        x = await src("{shape:'oval',tilt:90}"); check('oval side → 3D', x['source'] == '3d', x)
        x = await src("{shape:'emerald',tilt:0}"); check('emerald ratio mismatch → 3D', x['source'] == '3d' and x['why'] == 'ratio', x)
        x = await src("{shape:'pear',tilt:0,style:'step'}"); check('other cutting style → 3D', x['source'] == '3d' and x['why'] == 'style', x)
        x = await src("{shape:'pear',tilt:0,style:''}"); check('pear top render', x['source'] == 'asset' and not x['png'], x)
        await pg3.evaluate("YD.set({useRenders:false})"); await pg3.wait_for_timeout(300); check('renders switch off', (await pg3.evaluate("YD.last()"))[0]['source'] == '3d')
        await pg3.evaluate("YD.set({useRenders:true})"); await pg3.wait_for_timeout(500)
        before = [u for u in reqs if u.endswith('.png')]
        await pg3.evaluate("YD.exportTest({caption:true})"); await pg3.wait_for_timeout(300)
        check('export loads PNG master', any(u.endswith('pear/top.png') for u in reqs) and not any(u.endswith('pear/top.png') for u in before), [u for u in reqs if 'pear' in u])
        check('preview used WebP only', any(u.endswith('pear/top.webp') for u in reqs))
        # share with customer
        pg4 = await b.new_page(viewport={'width': 412, 'height': 880}); pg4.on('pageerror', lambda e: errs.append(str(e)))
        await pg4.goto(BASE + '/diamond/#m=A&s=oval&ct=1.5&q=2'); await pg4.wait_for_timeout(800)
        await pg4.evaluate("window.__opened=[];window.open=(u)=>{window.__opened.push(u);return {}};0")
        await pg4.click('#acts [data-a=cust]'); await pg4.fill('#custName', 'Anu'); await pg4.fill('#custPh', '98470 12345'); await pg4.wait_for_timeout(100)
        msg = await pg4.input_value('#custMsg')
        check('customer message', msg.startswith('Hello Anu,') and 'Oval, 1.50 ct' in msg and '× 2, total 3.00 ct' in msg and 'cv=1' in msg and 'Yamie Fine Jewellery' in msg, msg)
        await pg4.click('#custWa'); await pg4.wait_for_timeout(200)
        op = await pg4.evaluate("window.__opened")
        check('WhatsApp to customer number', len(op) == 1 and op[0].startswith('https://wa.me/919847012345?text='), op)
        link = [l for l in msg.split() if l.startswith('https://')][0]
        pg5 = await b.new_page(viewport={'width': 412, 'height': 880}); pg5.on('pageerror', lambda e: errs.append(str(e)))
        await pg5.goto(BASE + '/diamond/' + link[link.index('#'):]); await pg5.wait_for_timeout(800)
        r = await pg5.evaluate("YD.res()"); check('customer link opens same stone', r['shape'] == 'oval' and abs(r['ct'] - 1.5) < 1e-9)
        cv = await pg5.evaluate("[document.body.classList.contains('cv'), getComputedStyle(document.querySelector('[data-a=prompt]')).display, getComputedStyle(document.querySelector('[data-a=cust]')).display, document.querySelector('.top small').textContent]")
        check('customer view hides staff tools', cv[0] and cv[1] == 'none' and cv[2] == 'none' and 'Shared by Yamie' in cv[3], cv)
        await pg5.fill('#ct', '2'); await pg5.wait_for_timeout(200)
        check('customer can still change values', abs((await pg5.evaluate("YD.res().ct")) - 2) < 1e-9 and 'cv=1' in (await pg5.evaluate("location.hash")))
        nbad = await pg4.evaluate("document.getElementById('custPh').value='123';document.getElementById('custWa').click();window.__opened.length")
        check('bad number not sent', nbad == 1)
        check('no page errors', not errs, errs)
        await b.close()
    print(f'diamond_ui: {ok} passed, {bad} failed'); sys.exit(1 if bad else 0)
asyncio.run(main())

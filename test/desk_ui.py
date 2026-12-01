# Computer layout inside the shell (mouse, wide screen): Orders table + split detail, Repairs workspace.
# Run after test/shell_ui.py on the same server (Praveen / 4321 exists). Screenshots /tmp/shots/desk-*
import json, urllib.request
from playwright.sync_api import sync_playwright
H = 'http://localhost:8789'
def call(sec, tok, p, body=None):
    rq = urllib.request.Request(f'{H}/api/{sec}/{p}', data=json.dumps(body).encode() if body is not None else None, headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + tok} if tok else {})})
    return json.loads(urllib.request.urlopen(rq).read())
tok = call('o', None, 'login', {'who': 'praveen', 'pin': '4321'})['token']
for n, (name, ph, prod, pur) in enumerate([('Christeen James', '9847000101', 'Solitaire ring', '18k'), ('Boyad James', '9847000102', "Men's ring", '18k'), ('Soumya Paul', '9847000103', 'Drops', '9k'), ('Sreekumar Polonica', '9847000104', 'Solitaire ring', '18k')]):
    call('o', tok, 'order', {'create': True, 'order': {'cust': {'name': name, 'phone': ph}, 'items': [{'id': 'i1', 'product': prod, 'qty': 1, 'purity': pur, 'wt': 3.2, 'stones': [], 'photos': []}]}})
for name in ['Annie Joseph', 'Rahul Menon']:
    call('r', tok, 'job', {'create': True, 'job': {'name': name, 'phone': '9847000200', 'item': 'Chain', 'purity': '22K', 'weight': 8.1, 'status': 'received', 'created': '2026-11-29T10:00:00Z', 'history': [{'s': 'received', 't': '2026-11-29T10:00:00Z', 'by': 'Praveen'}], 'photos': {}, 'services': []}})
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1440, 'height': 860})
    ctx.add_init_script("localStorage.setItem('yor_api','http://localhost:8789')")
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(H + '/'); pg.wait_for_timeout(800)
    pg.fill('#siWho', 'Praveen'); pg.fill('#siPin', '4321'); pg.wait_for_timeout(3000)
    pg.screenshot(path='/tmp/shots/desk-01-home.png')
    pg.evaluate("nav('orders')"); pg.wait_for_timeout(1200)
    of = [f for f in pg.frames if '/orders/' in f.url][0]
    print('orders body:', of.evaluate('document.body.className'), '| table rows:', of.evaluate("document.querySelectorAll('.otab tbody tr').length"))
    pg.screenshot(path='/tmp/shots/desk-02-orders-table.png')
    of.evaluate("document.querySelector('.otab th:nth-child(6)').click()"); pg.wait_for_timeout(200)
    of.evaluate("document.querySelector('.otab tbody tr').click()"); pg.wait_for_timeout(1000)
    print('split after open:', of.evaluate("document.getElementById('main').classList.contains('split')"))
    pg.screenshot(path='/tmp/shots/desk-03-order-detail.png')
    of.evaluate("go('vOrders')"); pg.wait_for_timeout(400)
    print('back to table:', of.evaluate("document.querySelectorAll('.otab tbody tr').length"))
    pg.evaluate("nav('repairs')"); pg.wait_for_timeout(1000)
    pg.screenshot(path='/tmp/shots/desk-04-repairs.png')
    rf = [f for f in pg.frames if '/repairs/' in f.url][0]
    print('repairs body:', rf.evaluate('document.body.className'))
    rf.evaluate("document.querySelector('.jtab tbody tr') && document.querySelector('.jtab tbody tr').click()"); pg.wait_for_timeout(800)
    pg.screenshot(path='/tmp/shots/desk-05-repair-detail.png')
    pg.set_viewport_size({'width': 1180, 'height': 800}); pg.evaluate("nav('orders')"); pg.wait_for_timeout(800)
    print('1180 wide still computer layout:', of.evaluate("document.body.classList.contains('desk')"))
    pg.screenshot(path='/tmp/shots/desk-06-orders-1180.png')
    b.close()
print('errors:', errors or 'none')

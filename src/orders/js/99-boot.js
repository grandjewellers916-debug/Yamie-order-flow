// ======================================================================
// Start-up
// ======================================================================
document.querySelectorAll('[data-logo]').forEach((i) => { i.src = LOGO[i.dataset.logo]; });
// Inside the Orders & Repairs shell: show the switch to Repairs; the shell sets the other section's task count
if (EMB) $('secSw').hidden = false;
window.YOR_otherCount = function (n) { const e = $('secSwN'); if (e) { e.hidden = !n; e.textContent = n; } };
$('phCam').addEventListener('change', onPhotoPicked);
$('phGal').addEventListener('change', onPhotoPicked);
$('bkFile').addEventListener('change', bkPick);

// inside the Care Desk shell the frame sits beside the shell's sidebar, so the computer layout starts narrower
const deskMQ = window.matchMedia(EMB ? '(min-width:720px) and (pointer:fine)' : '(min-width:1024px) and (pointer:fine)');
if (EMB) document.body.classList.add('emb');
if (EMB) { const hb = document.querySelector('.nav button[data-v="vHome"]'); if (hb) [...hb.childNodes].forEach((n) => { if (n.nodeType === 3 && n.textContent.trim() === 'Home') n.textContent = 'Overview'; }); }
function applyDesk() { document.body.classList.toggle('desk', deskMQ.matches); if (me) go(cur.view); }
applyDesk();
deskMQ.addEventListener ? deskMQ.addEventListener('change', applyDesk) : deskMQ.addListener(applyDesk);
document.addEventListener('keydown', (e) => {
  if (!me || e.target.matches('input,textarea,select')) return;
  if (e.key === 'n' && can('enquiry')) { e.preventDefault(); newEnquiry(); }
  if (e.key === '/') { e.preventDefault(); go('vOrders'); setTimeout(() => $('q') && $('q').focus(), 50); }
  if (e.key === 'Escape' && $('sheetBg').classList.contains('on')) closeSheet();
});

// Link from Price Check: /new?o=<order id> opens that enquiry (web, or the APK via app link)
function takeNewQuery(q) {
  const id = new URLSearchParams(q || '').get('o'); if (!id) return;
  if (!me) { pendingOpen = id; return; }
  pullChanges().then(() => { if (orders.find((o) => o.id === id)) openOrder(id); else { pendingOpen = id; toast('Opening the enquiry from Price Check…'); } });
}
window.onNativeNew = function (q) { takeNewQuery(q); return true; };
if (/^\/new/.test(location.pathname)) { takeNewQuery(location.search); try { history.replaceState(null, '', '/'); } catch (e) { /* ignore */ } }
(function boot() {
  try { const appV = NATIVE && NATIVE.version ? NATIVE.version() : ''; $('lockVer').textContent = appV ? 'App v' + APP_VERSION : 'Web v' + APP_VERSION; } catch (e) { /* ignore */ }
  showVersion();
  api('ping').then((d) => { serverVer = d.ver || '1.7'; UPD.apkMin = d.apkMin || ''; showVersion(); updCheck(false); }).catch(() => {});
  if (!token) return showLock();
  api('changes?since=' + (lastPull || Date.now()) + '&cfgv=' + encodeURIComponent(cfgv)).then(async (d) => {
    me = d.me;
    if (!lastPull || (d.resetAt || '') !== resetAt) await pullAll();
    else { d.orders.forEach(mergeOrder); d.deleted.forEach((id) => { orders = orders.filter((o) => o.id !== id); }); if (d.users) applyCfg(d); lastPull = d.now; sortOrders(); cacheLocal(); setNet(true); }
    if (me.mustChange) { $('lock').hidden = false; return firstSetup(); }
    startSession();
  }).catch((e) => {
    if (isNet(e) && load('yod_me', null)) { me = load('yod_me', null); setNet(false); startSession(); }
    else showLock();
  });
})();
window.addEventListener('beforeunload', () => { if (me) store('yod_me', me); });

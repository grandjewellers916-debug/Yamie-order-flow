// ======================================================================
// Final price: read the product tag (photo → text reader → parseTag from Price Check's parser.js)
// and fill the stones (weight + value) and HUID count from it. Weights stay as received in store.
// Text reader: Tesseract.js (downloaded once, ~5 MB; then cached).
// ======================================================================
let tagWorkerP = null;
function tagInput() {
  let i = $('tagCam');
  if (!i) { i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.id = 'tagCam'; i.hidden = true; i.onchange = tagPicked; document.body.appendChild(i); }
  return i;
}
function scanTagFor(itemId, gallery) {
  tagClose(); window._tagItem = itemId;
  const i = tagInput(); if (gallery) i.removeAttribute('capture'); else i.setAttribute('capture', 'environment');
  i.value = ''; i.click();
}
function tagWorker() {
  if (tagWorkerP) return tagWorkerP;
  tagWorkerP = (async () => {
    if (!window.Tesseract) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('reader_missing')); document.head.appendChild(sc); });
    const w = await Tesseract.createWorker('eng');
    await w.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
    return w;
  })();
  tagWorkerP.catch(() => { tagWorkerP = null; });
  return tagWorkerP;
}
async function tagPrep(file) {   // grey, stretch contrast, ~1400–2200 px long side
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const long = Math.max(img.width, img.height), sc = long < 1400 ? 1400 / long : Math.min(1, 2200 / long);
    const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let lo = 255, hi = 0;
    for (let i = 0; i < p.length; i += 4) { const v = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < p.length; i += 4) { const v = (p[i] - lo) * k; p[i] = p[i + 1] = p[i + 2] = v; }
    g.putImageData(d, 0, 0); return c;
  } finally { URL.revokeObjectURL(url); }
}
async function tagPicked(e) {
  const file = (e.target.files || [])[0], id = window._tagItem; if (!file || !FN || !FN.items[id]) return;
  const box = $('tagSum_' + id); if (box) box.innerHTML = '<div class="okBox">Reading the tag…</div>';
  uploadPhoto(file).then((u) => { if (FN && FN.items[id]) { FN.items[id].tagPh = (FN.items[id].tagPh || []).concat([u]).slice(-3); } }).catch(() => {});
  try {
    const cv = await tagPrep(file);
    if (box) box.innerHTML = '<div class="okBox">Reading the tag… (first time: loading the text reader, about 5 MB)</div>';
    const w = await tagWorker();
    const r = await w.recognize(cv);
    tagApply(id, window.parseTag(r.data.text || ''));
  } catch (er) {
    if (box) box.innerHTML = `<div class="badBox">${er && er.message === 'reader_missing' || !navigator.onLine ? 'The tag reader needs the internet the first time.' : 'Could not read that photo — retake it closer and flat, or enter the stone details by hand.'}</div>`;
  }
}
/** Fill the item's stones and HUID from what the tag says; keep everything for the record. */
function tagApply(id, t) {
  const e = FN.items[id]; if (!e) return;
  const old = (e.stones || [])[0] || {}, got = [];
  if ((e.stones || []).some((x) => x.cz)) { const m = czFromTag(e.stones, t); if (m) got.push(m); }
  else if (t.sw != null || t.stoneVal != null) {
    const unit = t.swUnit === 'g' ? 'g' : 'ct', s = { type: old.type || 'labgrown', unit, ct: unit === 'ct' ? t.sw || '' : '', wtg: unit === 'g' ? t.sw || '' : '', pcs: '' };
    if (t.stoneVal != null) { s.rate = ''; s.charge = t.stoneVal; } else { s.rate = old.rate != null ? old.rate : ''; s.charge = old.charge; }
    e.stones = [s]; got.push('stones');
  }
  if ((t.huids || []).length) { e.huid = String(t.huids.length); got.push('HUID'); }
  e.tag = { sku: t.sku || '', gw: t.gw, nw: t.nw, sw: t.sw, swUnit: t.swUnit, stoneVal: t.stoneVal, mk: t.mk, mkType: t.mkType, huids: t.huids || [], price: t.tagPrice, purity: t.purity, at: Date.now(), by: me.name };
  fnItems(); fnLive();
  toast(got.length ? 'Filled from the tag: ' + got.join(', ') : 'Tag read — no stone or HUID found; check the details');
}
function tagSummary(id) {
  const e = FN && FN.items[id], t = e && e.tag;
  if (!t) return `<div id="tagSum_${id}"></div>`;
  const o = getO(), rc = lastOf(o.recv) || {}, rw = num((rc.wts || {})[id]);
  const bits = [t.sku && 'Tag ' + t.sku, t.purity && purShort(t.purity === 'platinum' ? 'pt' : t.purity === 'silver' ? 'ag' : t.purity), t.gw != null && 'G ' + g3(t.gw), t.nw != null && 'N ' + g3(t.nw),
    t.sw != null && 'Stone ' + t.sw + ' ' + (t.swUnit || 'ct'), t.stoneVal != null && 'Stone value ' + rupee(t.stoneVal), t.huids.length && 'HUID ' + t.huids.join(', '),
    t.mk != null && 'Making ' + t.mk + (t.mkType === 'pg' ? ' ₹/g' : t.mkType === 'flat' ? ' ₹' : '%'), t.price && 'Tag price ' + rupee(t.price)].filter(Boolean);
  const warn = t.nw != null && rw && Math.abs(num(t.nw) - rw) > 0.005 ? `<div class="warnBox">Tag net weight ${g3(t.nw)} differs from the weight received in store ${g3(rw)} — the final price uses the received weight.</div>` : '';
  return `<div id="tagSum_${id}"><div class="okBox">From the product tag: ${esc(bits.join(' · ') || 'nothing readable')}</div>${warn}</div>`;
}
// pop-up when the final price sheet opens: scan the tag of the finished piece first
function tagAsk(id) {
  const o = getO(); if (!o || !FN) return;
  tagClose();
  const it = o.items.find((x) => x.id === id) || o.items[0], n = o.items.indexOf(it) + 1;
  const d = document.createElement('div'); d.id = 'tagPop'; d.className = 'tagPop';
  d.innerHTML = `<div class="tagBox"><div class="tagIc">🏷️</div><h3>Scan the product tag</h3>
    <p>Scan the tag on the finished piece${o.items.length > 1 ? ` for item ${n}: ${esc(it.product || it.cat)}` : ` (${esc(it.product || it.cat)})`} to fill the stone weight, stone value and HUID as received.</p>
    <button class="btn block" onclick="scanTagFor('${it.id}')">📷 Scan tag with camera</button>
    <button class="btn secondary block" style="margin-top:8px" onclick="scanTagFor('${it.id}',true)">🖼 Choose a tag photo</button>
    <button class="btn soft block" style="margin-top:8px" onclick="tagClose()">Skip — enter by hand</button></div>`;
  document.body.appendChild(d);
}
function tagClose() { const d = $('tagPop'); if (d) d.remove(); }

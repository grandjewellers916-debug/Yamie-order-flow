// Builds the Orders section: web/orders/index.html (one file) from src/orders/ — style.css + body.html + logos.js + js/*.js.
// JavaScript is transpiled to ES2017 so older Android WebViews run it. Usage: npm run build
// The shell (web/index.html) and the Repairs section (web/repairs/index.html) are plain files edited in place.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { transformSync } from 'esbuild';
const r = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
// New stock math is shared with the server (netlify/lib/newstock.mjs): included here without its `export`s
const nsLib = `const { NS_PUR, nsLine, nsBill, nsIssue, nsRtgs, nsBullion, nsDelta, NS_ETYPE } = (function () {\n${r('netlify/lib/newstock.mjs').replace(/^export /gm, '')}\nreturn { NS_PUR, nsLine, nsBill, nsIssue, nsRtgs, nsBullion, nsDelta, NS_ETYPE };\n})();`;
// CZ → diamond converter: engine (shared with the server) + window. Also written to web/cz/cz.js for Price Check.
const czCss = r('src/cz/ui.css').trim(), czEngine = r('netlify/lib/cz.mjs').replace(/^export /gm, '');
const czNames = 'CZ_SG, CZ_TYPES, CZ_NOTE, czNum, czCount, czSg, czCalc, czFmt, czShown, czCard, czRate, czKey, czRecord, czStone';
const czLib = `const { ${czNames}, CZU } = (function () {\n${czEngine}\n${r('src/cz/ui.js')}\nreturn { ${czNames}, CZU };\n})();`;
const js = [r('src/orders/logos.js'), nsLib, czLib, ...readdirSync(new URL('src/orders/js/', import.meta.url)).sort().map((f) => r('src/orders/js/' + f))].join('\n;\n');
const out = transformSync(js, { loader: 'js', target: 'es2017', charset: 'utf8' }).code;
const icon = '/icon-192.png';   // app icon (tools/make-icons.py)
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#702438"><title>Orders · Yamie Orders & Repairs</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><style>
${r('src/orders/style.css')}
${czCss}</style></head><body>
${r('src/orders/body.html').split('%ICON%').join(icon)}
<script src="ybk.js"></script>
<script src="parser.js"></script>
<script>
${out}</script>
</body></html>
`;
writeFileSync(new URL('web/orders/index.html', import.meta.url), html);
// version.txt changes with every build: open pages see it and offer "Reload" (shell, web/index.html)
writeFileSync(new URL('web/version.txt', import.meta.url), String(Date.now()));
// Price Check copy: one plain script that adds window.CZ and its own styles. Copy it to web/cz/cz.js on the price-check branch.
const czOut = `/* Built by build.mjs on the orders-repairs branch from netlify/lib/cz.mjs + src/cz. Do not edit here. */\nwindow.CZ = (function () {\n${czEngine}\n${r('src/cz/ui.js')}\nconst st = document.createElement('style'); st.textContent = ${JSON.stringify(czCss)}; document.head.appendChild(st);\nreturn { ${czNames}, CZU };\n})();\n`;
writeFileSync(new URL('web/cz/cz.js', import.meta.url), transformSync(czOut, { loader: 'js', target: 'es2017', charset: 'utf8' }).code);
console.log('web/orders/index.html', (html.length / 1024).toFixed(0) + ' KB');

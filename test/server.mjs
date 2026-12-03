// Local test server: serves web/ and runs the real Orders and Repairs functions on an in-memory store.
//   /api/o/* → netlify/functions/orders.mts   /api/r/* → netlify/functions/repairs.mts
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { buildSync } from 'esbuild';
import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
globalThis.Netlify = { env: { get: (k) => process.env[k] } };
const fns = {};
for (const [k, f] of [['o', 'orders'], ['r', 'repairs']]) {
  buildSync({ entryPoints: [root + `/netlify/functions/${f}.mts`], bundle: true, platform: 'node', format: 'esm', outfile: root + `/test/.${f}.mjs`, alias: { '@netlify/blobs': root + '/test/blobs-mock.mjs' }, loader: { '.mts': 'ts' } });
  fns[k] = (await import(root + `/test/.${f}.mjs?` + Date.now())).default;
}
const types = { '.html': 'text/html', '.css': 'text/css', '.ico': 'image/x-icon', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/json' };
http.createServer(async (req, res) => {
  const m = /^\/api\/([or])\//.exec(req.url);
  if (m) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await fns[m[1]](new Request('http://x' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let u = req.url.split('?')[0];
  if (u === '/new') u = '/';
  let p = root + '/web' + u;
  if (existsSync(p) && statSync(p).isDirectory()) p += (p.endsWith('/') ? '' : '/') + 'index.html';
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(process.env.PORT || 8788, () => console.log('test server on', process.env.PORT || 8788));

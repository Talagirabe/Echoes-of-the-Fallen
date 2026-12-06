import { createServer } from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)).replace(/[\\/]$/, '');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg':'image/jpeg' };
types['.mjs'] = types['.js'];
const allowed = new Set(['/index.html', '/tools/v8-live-check.mjs', '/style.css', '/game.js', '/src/state.js', '/src/campaign.js', '/src/ai.js',
  '/src/renderer.js', '/src/journey.js', '/src/atlas.js', '/src/geography.js',
  '/assets/narva-paintings.png', '/assets/prologue.png', '/assets/journey-events.png']);
const host = '127.0.0.1';
const port = Number(process.env.ECHOES_PORT || 8080);
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://' + host).pathname);
    const entry = path === '/' ? '/index.html' : path;
    const file = resolve(root, '.' + entry);
    if (/^\/assets\/v8\/audio\/[a-z0-9_-]+\.mp3$/.test(entry) && file.startsWith(root + sep)) {
      const {size} = await stat(file);
      const range = req.headers.range;
      const match = /^bytes=(\d*)-(\d*)$/.exec(range || '');
      const start = match && !match[1] ? Math.max(0,size-Number(match[2])) : Number(match?.[1] || 0);
      const end = match?.[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1;
      if (range && (!match || start >= size || end < start)) {
        res.writeHead(416, {'Content-Range':'bytes */'+size}).end();
        return;
      }
      res.writeHead(range ? 206 : 200, {
        'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Length':end-start+1,
        ...(range ? {'Content-Range':`bytes ${start}-${end}/${size}`} : {})
      });
      if (req.method === 'HEAD') res.end();
      else await pipeline(createReadStream(file,{start,end}),res);
      return;
    }
    const chapter = /^\/v8\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:js|css)$/.test(entry) ||
      /^\/assets\/v8\/[a-z0-9_-]+\.jpg$/.test(entry) ||
      /^\/assets\/v8\/(?:regiment-token|narva-seal|campaign-crest|sovereign-crest|regimental-crest)\.png$/.test(entry);
    if ((!allowed.has(entry) && entry !== '/legacy.html' && !chapter) || !file.startsWith(root + sep) || !(await stat(file)).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-cache' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent && !res.destroyed) res.writeHead(404).end();
  }
});
server.listen(port, host, () => console.log('http://' + host + ':' + server.address().port));

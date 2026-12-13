// Static HTTP server rooted at Qudo workspace root (ES modules require http:// instead of file://).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

export function startServer(port = 0) {
  return new Promise(resolve => {
    const server = http.createServer((req, rsp) => {
      const reqPath = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (reqPath === '/favicon.ico') {
        rsp.writeHead(204);
        rsp.end();
        return;
      }
      const rel = reqPath.replace(/^\/+/, '');
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        rsp.writeHead(404);
        rsp.end();
        return;
      }
      rsp.writeHead(200, {
        'Content-Type': TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(full).pipe(rsp);
    });
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { port } = await startServer(+process.argv[2] || 8124);
  console.log(`http://127.0.0.1:${port}/engine3d/index.html?project=projects/mantar-iletisimi-3d`);
}

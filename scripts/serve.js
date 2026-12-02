// Tiny local web server for development. Run with: npm start
// It only listens on this computer (127.0.0.1) and serves the project folder.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT) || 8080;

// Only the website itself is served: the home page and these folders.
const ALLOWED_FOLDERS = new Set(['css', 'js', 'src', 'data']);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';

    const file = normalize(join(root, pathname));
    const relative = file.slice(root.length);
    const parts = relative.split(sep).filter(Boolean);
    const inSite = parts.length === 1 ? (parts[0] === 'index.html' || parts[0] === 'detail.html' || parts[0] === 'favicon.svg') : ALLOWED_FOLDERS.has(parts[0]);
    const blocked = !file.startsWith(root) || !inSite || parts.some((part) => part.startsWith('.'));
    const type = TYPES[extname(file)];
    if (blocked || !type) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving on http://127.0.0.1:${port}/ (press Ctrl+C to stop)`);
});

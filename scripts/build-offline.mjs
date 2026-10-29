import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import console from 'node:console';

const directory = path.resolve('dist');
const html = await readFile(path.join(directory, 'index.html'), 'utf8');
const assetPaths = [...html.matchAll(/(?:src|href)="(\/[^"?#]+)"/g)]
  .map((match) => match[1])
  .filter((value) => value.startsWith('/assets/') || value === '/favicon.svg');
const assets = [...new Set(['/index.html', ...assetPaths])];
await Promise.all(
  assets.map((file) => readFile(path.join(directory, file.slice(1)))),
);
const version = createHash('sha256').update(html).digest('hex').slice(0, 16);
const worker = `// Generated at build time. Cache the public app shell only.
const CACHE = 'visnotice-shell-${version}';
const ASSETS = ${JSON.stringify(assets)};
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('visnotice-shell-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match('/index.html')) || Response.error();
    }));
    return;
  }
  if (url.search || !ASSETS.includes(url.pathname)) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(url.pathname)) || fetch(request)));
});
`;
await writeFile(path.join(directory, 'sw.js'), worker, 'utf8');
console.log(
  `Offline shell: ${assets.length} public files; API requests and notice data excluded.`,
);

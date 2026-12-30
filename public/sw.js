// 離線使用：網頁先走網路、失敗才用快取；檔名帶雜湊的資源直接用快取。API 完全不經過這裡
const CACHE = 'wall-1';
self.addEventListener('install', e => {
  e.waitUntil(fetch('/', { cache: 'no-store' }).then(async r => {
    const c = await caches.open(CACHE), html = await r.clone().text();
    await c.put('/', r);
    await c.addAll([...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m => m[1]));
    const list = await fetch('/precache.json').then(q => (q.ok ? q.json() : [])).catch(() => []);
    await c.addAll(list);
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|local)\//.test(u.pathname)) return;
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const r = await fetch(e.request, { signal: AbortSignal.timeout(4000) });
        if (r.ok && r.headers.get('content-type')?.includes('html')) await c.put('/', r.clone());
        return r;
      } catch { return (await c.match('/')) ?? Response.error(); }
    })());
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit ?? fetch(e.request).then(async r => {
    if (r.ok && /^\/(assets|vendor)\//.test(u.pathname)) await (await caches.open(CACHE)).put(e.request, r.clone());
    return r;
  })));
});

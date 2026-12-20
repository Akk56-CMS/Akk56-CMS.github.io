/* 知行 · Service Worker（v10）
 * 策略：在线时优先走网络（保证更新立刻生效、成功后顺手更新缓存）；断网才回退缓存。
 * 安装时逐个缓存、单个失败不影响整个安装（避免因资源 403/超时导致新 SW 装不上）。 */
const CACHE = 'zhixing-v10';
const V = '3';
const FILES = [
  './', './index.html', './index.html?v=' + V, './style.css?v=' + V, './app.js?v=' + V,
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => Promise.all(FILES.map(u =>
      c.add(new Request(u, { cache: 'reload' })).catch(() => null)
    ))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let sameOrigin = false;
  try { sameOrigin = new URL(req.url).origin === self.location.origin; } catch (err) { }
  if (!sameOrigin) return; // 跨域（如统计脚本）交给浏览器正常处理
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => { });
      }
      return res;
    }).catch(async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const idx = await caches.match('./index.html', { ignoreSearch: true });
        if (idx) return idx;
      }
      return new Response('当前没有网络，请联网后再打开一次。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })
  );
});

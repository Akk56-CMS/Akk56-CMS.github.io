/* 知行 · Service Worker：外壳文件缓存起来，没网也能打开
 * 策略：在线时优先走网络（保证更新立刻生效、成功后顺手更新缓存），断网时回退缓存。 */
const CACHE = 'zhixing-v9';
const FILES = [
  './', './index.html', './style.css', './app.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => { });
      }
      return res;
    }).catch(() => caches.match(e.request))
  );
});

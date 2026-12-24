/* 看戏去 PWA Service Worker：网络优先 + 离线回退，保证打开即最新版 */
const CACHE = 'kanxiqu-shell-v3';
const PRECACHE = [
  './', './看戏去.html', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './fonts/Zhuque-Fangsong-400.woff2', './fonts/Noto-Serif-SC-700.woff2', './fonts/LXGW-WenKai-400.woff2'
];

self.addEventListener('install', (e) => {
  // v26.12.27：首次安装即预缓存字体 / 图标 / 页面，保证立刻断网也能完整使用
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 版本清单永远直连网络，不做缓存
  if (url.pathname.endsWith('version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // 页面导航与 HTML：网络优先，成功后刷新缓存；失败回退缓存（离线可用）
  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('./看戏去.html')))
    );
    return;
  }

  // 其他静态资源（图标等）：缓存优先
  e.respondWith(
    caches.match(req).then((m) => m || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }))
  );
});

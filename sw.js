// ให้เปิดหน้าเว็บได้แม้เน็ตหลุด: ใช้ของใหม่จากเน็ตก่อน ถ้าไม่ได้ค่อยใช้ที่เก็บไว้
const CACHE = 'classcheck-v2';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/store.js', 'js/sync.js', 'js/scanner.js', 'js/app.js',
  'vendor/jsQR.js', 'vendor/qrcode.js', 'vendor/xlsx.full.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

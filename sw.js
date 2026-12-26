const CACHE = 'op8-v26';
const PRECACHE = [
  './',
  './index.html',
  './kabinet-vykladacha.html',
  './nmt.html',
  './zayava.html',
  './prezentatsiya.html',
  './css/style.css',
  './js/app.js',
  './js/quiz.js',
  './js/cabinet.js',
  './js/progress.js',
  './js/sync.js',
  './js/trainer.js',
  './js/simulators.js',
  './js/certificate.js',
  './js/instructor.js',
  './content/course.js',
  './content/links.js',
  './content/nmt.js',
  './content/nmt-topics.js',
  './js/updates.js',
  './js/updates-ui.js',
  './onovlennya.html',
  './content/nmt-bank.js',
  './content/nmt-bank-2.js',
  './content/nmt-bank-3.js',
  './content/nmt-bank-4.js',
  './trenazher-nmt/index.html',
  './trenazher-nmt/style.css',
  './trenazher-nmt/app.js',
  './brand/logo.svg',
  './brand/logo-mark.svg',
  './brand/logo-mark-rays.svg',
  './brand/fonts/inter-cyrillic.woff2',
  './brand/fonts/inter-latin.woff2',
  './brand/icons/icon-192.png',
  './brand/icons/icon-512.png',
  './assets/schemes/istoria-proektu.svg',
  './assets/schemes/istorychna-shkala.svg',
  './assets/schemes/mentalna-karta.svg',
  './assets/schemes/von-neumann.svg',
  './certificate/sertyfikat.html',
  './certificate/cert.css',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.indexOf('/updates/') >= 0) return; // пакети оновлень — завжди з мережі, не з кешу
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(resp => {
        if (!resp || resp.status !== 200 || resp.type === 'opaque') return resp;
        const clone = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});

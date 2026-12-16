// Service Worker — посредник между страницей и сетью.
// Он сохраняет файлы приложения в кэш и отдаёт их оттуда, поэтому приложение работает без сети.

// ПРИ КАЖДОМ РЕЛИЗЕ повышать VERSION. Браузер сравнивает sw.js побайтно:
// нет изменений в этом файле — телефон не узнает о новой версии.
const VERSION = '0.8.5';

// Префикс обязателен: на GitHub Pages все репозитории OlYa-Cass живут на одном
// адресе olya-cass.github.io и делят одно хранилище кэшей. Трогаем только свои.
const PREFIX = 'zeiterfassung-';
const CACHE = PREFIX + VERSION;

// «Оболочка» приложения: всё, что нужно для запуска без сети.
const FILES = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/model.js',
  './js/db.js',
  './js/week.js',
  './js/ui.js',
  './js/stats.js',
  './js/csv.js',
  './js/backup.js',
  './js/i18n.js',
  './fonts/nunito-cyrillic.woff2',
  './fonts/nunito-latin.woff2',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// 1. install — новая версия SW скачивает все файлы в свой кэш.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: 'reload' — мимо HTTP-кэша браузера. GitHub Pages разрешает браузеру
      // 10 минут хранить файлы, без этого в новый кэш могли попасть старые файлы.
      cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
  // skipWaiting() здесь нет специально: новая версия ждёт. Приложение покажет полоску
  // «Доступна новая версия», и по кнопке «Обновить» пришлёт сообщение SKIP_WAITING (ниже).
});

// 2. activate — версия стала главной: удаляем кэши прошлых версий.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key))
      ))
      // claim — сразу взять под контроль открытую страницу (важно при первой установке)
      .then(() => self.clients.claim())
  );
});

// 3. fetch — каждый запрос страницы проходит здесь. Сначала кэш, потом сеть.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  // Чужие адреса и POST-запросы не трогаем.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      // Открытие приложения без сети по любому адресу внутри — отдаём главную страницу.
      if (request.mode === 'navigate') return caches.match('./index.html');
      return fetch(request);
    })
  );
});

// Страница спрашивает версию — отвечаем в присланный канал.
self.addEventListener('message', (event) => {
  if (event.data === 'GET_VERSION' && event.ports[0]) {
    event.ports[0].postMessage(VERSION);
  }
});

// «Обновить» на полоске: новая версия перестаёт ждать и сразу становится главной.
// Страница заметит смену (controllerchange) и перезагрузится уже с новыми файлами.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

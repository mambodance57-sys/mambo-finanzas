// Service worker de MamboFinanzas: la app abre sin conexión.
// Al publicar una versión nueva, sube el número de CACHE (así el shell se vuelve a descargar completo).
const CACHE = 'mambo-finanzas-v6';
const PREFIX = 'mambo-finanzas-';

// Todo el shell. Si agregas un archivo a js/, agrégalo aquí (tests/sw.test.js falla si falta alguno).
const SHELL = [
  './',
  'index.html',
  'manifest.json',
  'css/styles.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/budgets.js',
  'js/category-form.js',
  'js/categories.js',
  'js/chart.js',
  'js/db.js',
  'js/dom.js',
  'js/entry.js',
  'js/format.js',
  'js/history.js',
  'js/icons-data.js',
  'js/icons.js',
  'js/lens.js',
  'js/photos.js',
  'js/prefs.js',
  'js/report-ui.js',
  'js/reports.js',
  'js/settings.js',
  'js/supabase.js',
  'js/sync.js',
  'js/transactions.js',
  'js/ui.js',
];

// Fuera de este origen solo se cachea lo necesario para abrir sin red: la librería y las fuentes.
const CACHEABLE_HOSTS = ['cdn.jsdelivr.net', 'esm.sh', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })))) // sin caché HTTP viejo
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // solo las cachés de esta app: el origen puede compartirse con otras
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Datos, sesión y recibos (URLs firmadas): nunca se interceptan ni se guardan.
  if (url.hostname.endsWith('.supabase.co')) return;
  if (url.origin !== self.location.origin && !CACHEABLE_HOSTS.includes(url.hostname)) return;
  event.respondWith(staleWhileRevalidate(event, req));
});

async function staleWhileRevalidate(event, req) {
  const cache = await caches.open(CACHE);
  // El enlace mágico vuelve a "/?code=…": al navegar se ignora la query para abrir la app cacheada.
  const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
  const network = fetch(req)
    .then((res) => {
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return (await network) ?? new Response('Sin conexión', { status: 503, statusText: 'Offline' });
}

// Background Sync (Chrome/Android): avisa a la página para que suba lo pendiente.
self.addEventListener('sync', (event) => {
  if (event.tag !== 'sync-transactions') return;
  event.waitUntil(
    self.clients
      .matchAll({ includeUncontrolled: true, type: 'window' })
      .then((clients) => clients.forEach((c) => c.postMessage({ type: 'SYNC' }))),
  );
});

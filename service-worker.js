/* Cachet ALLEEN de statische app-bestanden van deze site. Gegevens (Apps Script), Google-login en export-bibliotheken
   zijn andere domeinen en worden nooit door deze service worker bewaard. */
importScripts('js/version.js');   /* definieert APP_VERSION: één getal voor cache én weergave in de app */
const CACHE = 'budget-static-v' + APP_VERSION;
const FILES = ['./', 'index.html', 'style.css', 'fonts/inter.woff2', 'js/app.js', 'js/logica.js', 'js/config.js', 'js/kleuren.js', 'js/version.js', 'manifest.json',
  'js/vendor/jspdf-4.2.1.min.js', 'js/vendor/jspdf-autotable-5.0.9.min.js', 'js/vendor/xlsx-0.18.5.mini.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('budget-static-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* eerst de cache (snel), en op de achtergrond verversen: wijzigingen verschijnen bij de volgende keer openen */
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r.url, { cache: 'no-cache' }).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { net.catch(() => {}); return hit; }
    return (await net) || (r.mode === 'navigate' ? c.match('index.html') : Response.error());
  }));
});

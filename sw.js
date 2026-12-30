// Weekmenu - service worker
// Zorgt dat de app ook zonder internet opent. De pagina zelf (index.html, config, manifest) komt online altijd vers binnen;
// is het netwerk weg of trager dan 4 seconden, dan komt de laatst opgeslagen versie.
// Lettertypes en iconen veranderen zelden: die komen meteen uit het geheugen en worden op de achtergrond ververst.
// De gegevens zelf (Google Sheet) lopen niet hierlangs: die bewaart de pagina zelf op het toestel.

var CACHE = 'weekmenu-v142';
var FILES = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icon-180.png', 'qr-klantenkaart.png', 'fonts/inter-latin-wght-normal.woff2', 'fonts/nunito-latin-wght-normal.woff2', 'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'];

self.addEventListener('install', function (e) {
  // cache: 'reload' haalt de bestanden echt vers op, niet uit de tijdelijke browsercache
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FILES.map(function (f) { return c.add(new Request(f, { cache: 'reload' })); }));
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

var STATIC = /\.(?:woff2|png|svg|ico)$/i;

function save(req, res) {
  if (res && res.ok) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}

// Lettertypes en iconen: eerst uit het geheugen (direct), daarna op de achtergrond verversen.
function staticFirst(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(req).then(function (res) { return save(req, res); });
    if (hit) { net.catch(function () {}); return hit; }
    return net;
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google-aanvragen niet onderscheppen

  if (STATIC.test(url.pathname)) { e.respondWith(staticFirst(req)); return; }

  var net = fetch(req).then(function (res) { return save(req, res); });
  var late = new Promise(function (_, rej) { setTimeout(rej, 4000); });

  e.respondWith(
    Promise.race([net, late]).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) {
        return r || net.catch(function () { return caches.match('index.html'); });
      });
    })
  );
});

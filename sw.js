const CACHE_VERSION = "16";
const CACHE_ESTATICOS = `pueblos-estaticos-v${CACHE_VERSION}`;
const CACHE_DATOS = `pueblos-datos-v${CACHE_VERSION}`;

const ESTATICOS = [
  "./",
  "index.html",
  `app.css?v=${CACHE_VERSION}`,
  "manifest.webmanifest",
  "icono.svg",
  "icono-192.png",
  "js/config.js",
  "js/i18n.js",
  "js/tiempo.js",
  "js/escena.js",
  "js/mapa.js",
  "js/ficha.js",
  "js/panel.js",
  `js/main.js?v=${CACHE_VERSION}`,
  `data/mapa.json?v=${CACHE_VERSION}`,
  `data/zonas.json?v=${CACHE_VERSION}`,
  `data/concejos.json?v=${CACHE_VERSION}`,
  `data/webcams.json?v=${CACHE_VERSION}`,
  `data/nombres_ast.json?v=${CACHE_VERSION}`,
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(
    caches
      .open(CACHE_ESTATICOS)
      .then((cache) => cache.addAll(ESTATICOS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(
          claves
            .filter((k) => k.startsWith("pueblos-") && k !== CACHE_ESTATICOS && k !== CACHE_DATOS)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.pathname.endsWith("/version.json") || url.pathname === "/version.json") {
    return;
  }

  // Datos dinámicos (estado.json): red primero con respaldu offline en caché
  if (url.pathname.endsWith("/estado.json")) {
    ev.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copia = res.clone();
            caches.open(CACHE_DATOS).then((c) => c.put(req, copia));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // Fuentes de Google: caché primero
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    ev.respondWith(
      caches.open(CACHE_ESTATICOS).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          });
        })
      )
    );
    return;
  }

  // Estáticos del mesmu orixe: stale-while-revalidate
  if (url.origin === self.location.origin) {
    ev.respondWith(
      caches.open(CACHE_ESTATICOS).then((cache) =>
        cache.match(req).then((hit) => {
          const red = fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => hit);
          return hit || red;
        })
      )
    );
  }
});

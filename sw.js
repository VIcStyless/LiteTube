// LiteTube service worker: caches the app shell so the UI opens offline
// and loads instantly. API and video traffic is never cached here.
const VERSION = "litetube-v2.0.0";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "js/app.js",
  "js/api.js",
  "js/theme.js",
  "manifest.webmanifest",
  "assets/litetube-logo.svg",
  "assets/icon-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;

  // Network first so new deploys show up immediately; cache as offline fallback.
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))),
  );
});

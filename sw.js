// При обновлении файлов сайта поменяй v1 на v2 и т. д.
const ROOT = self.registration.scope;
const PREFIX = "cycle-shell:" + new URL(ROOT).pathname + ":";
const CACHE = PREFIX + "v1";
const FILES = ["./", "./index.html", "./cycle.js", "./manifest.webmanifest", "./icon.svg"]
  .map(path => new URL(path, ROOT).href);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(url => new Request(url, { cache:"reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = ""; url.hash = "";
  if (!FILES.includes(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(url.href)) || fetch(event.request);
  })());
});

// Офлайн-оболочка Cycle. Меняй версию кэша (v3 → v4 и т.д.) при обновлении файлов.
const ROOT = self.registration.scope;
const PREFIX = "cycle-app:" + new URL(ROOT).pathname + ":";
const CACHE = PREFIX + "v3";
const FILES = ["./", "./index.html", "./prediction.js", "./manifest.webmanifest", "./icon.svg"]
  .map(path => new URL(path, ROOT).href);
const ROOT_URL = new URL("./", ROOT).href;
const INDEX_URL = new URL("./index.html", ROOT).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(url => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name === CACHE) continue;
      if (name.startsWith("cycle-app:")) {
        await caches.delete(name);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== new URL(ROOT).origin) return;
  url.search = "";
  url.hash = "";
  const key = url.href;
  const isNavigation = event.request.mode === "navigate";

  if (!FILES.includes(key) && !isNavigation) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isNavigation || key === ROOT_URL || key === INDEX_URL) {
      try {
        const fresh = await fetch(event.request);
        if (fresh && fresh.ok) {
          await Promise.all([
            cache.put(INDEX_URL, fresh.clone()),
            cache.put(ROOT_URL, fresh.clone())
          ]);
        }
        return fresh;
      } catch (e) {
        return (await cache.match(key)) ||
          (await cache.match(INDEX_URL)) ||
          (await cache.match(ROOT_URL)) ||
          Response.error();
      }
    }
    const cached = await cache.match(key);
    if (cached) return cached;
    const fresh = await fetch(event.request);
    if (fresh && fresh.ok) cache.put(key, fresh.clone()).catch(() => {});
    return fresh;
  })());
});

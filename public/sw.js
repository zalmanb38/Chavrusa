/* Chavrusa Link service worker (groundwork).
 *
 * Deliberately small and safe:
 *  - Caches only static, public, non-personal files (fonts, icons). Pages,
 *    API responses and anything signed-in always go to the network, so no
 *    member data is ever stored by this worker.
 *  - The push and notificationclick handlers are inert until a push
 *    subscription exists; none is created by the site today.
 * Bump CACHE to drop old entries.
 */
const CACHE = "cl-static-v1";
const STATIC = /^\/(fonts|icons)\//;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !STATIC.test(url.pathname)) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    return;
  }
  if (!data.title) return;
  event.waitUntil(
    self.registration.showNotification(String(data.title), {
      body: data.body ? String(data.body) : undefined,
      icon: "/icons/icon-192.png",
      data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(self.clients.openWindow(target));
});

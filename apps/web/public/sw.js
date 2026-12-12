const CACHE_PREFIX = "mobiquenza-";
const CACHE_NAME = "mobiquenza-public-v3";
const STATIC_ASSETS = ["/", "/manifest.webmanifest", "/icon.svg"];

function isPublicCatalogOrNewsRequest(url) {
  const path = url.pathname;
  return (
    path === "/api/catalog/phones" ||
    path === "/api/catalog/brands" ||
    path === "/api/catalog/statistics" ||
    /^\/api\/catalog\/phones\/[a-z0-9-]+$/.test(path) ||
    path === "/api/news/articles" ||
    path === "/api/news/categories"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("Authorization")) return;

  if (isPublicCatalogOrNewsRequest(url)) {
    event.respondWith(
      fetch(new Request(request, { credentials: "omit" }))
        .then(async (response) => {
          const cacheControl = response.headers.get("Cache-Control") || "";
          if (response.ok && !/private|no-store/i.test(cacheControl)) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone()).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request, { cacheName: CACHE_NAME });
          return (
            cached ||
            new Response(JSON.stringify({ error: "Offline data unavailable" }), {
              status: 503,
              headers: { "Content-Type": "application/json" },
            })
          );
        }),
    );
    return;
  }

  // Never cache /api/auth, /api/catalog/admin, /api/offers, or personalized responses
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    caches.match(request, { cacheName: CACHE_NAME }).then((cached) => cached || fetch(request)),
  );
});

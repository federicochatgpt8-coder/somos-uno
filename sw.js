// Service worker mínimo: permite instalar la app. Siempre trae la versión más nueva de internet.
const VERSION = "somos-uno-v4";
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // "no-cache": siempre pregunta al servidor si hay versión nueva.
  const pedido = e.request.mode === "navigate"
    ? fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" })
    : fetch(e.request, { cache: "no-cache" });
  e.respondWith(pedido.catch(() => caches.match(e.request)));
});

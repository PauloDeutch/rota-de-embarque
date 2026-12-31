// Service Worker seguro: nunca faz cache de /api/* nem de respostas autenticadas.
const CACHE = "rota-de-embarque-v4";
const ARQUIVOS = ["/styles.css", "/manifest.webmanifest"];
self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARQUIVOS)));
  self.skipWaiting();
});
self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((chaves) =>
    Promise.all(chaves.filter((c) => c !== CACHE).map((c) => caches.delete(c)))));
  self.clients.claim();
});
self.addEventListener("fetch", (ev) => {
  const url = new URL(ev.request.url);
  if (url.pathname.startsWith("/api/") || ev.request.method !== "GET") return; // rede direta, sem cache
  ev.respondWith(fetch(ev.request).catch(() => caches.match(ev.request)));
});

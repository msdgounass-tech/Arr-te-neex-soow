// Shoppy by MSD — service worker minimal : fichiers statiques en cache, page hors connexion.
// Les pages et les données ne sont jamais servies périmées : réseau d'abord.
const STATIC = "shoppy-static-v2"; // changer la version vide le cache des anciennes images (logo du 2026-11-29)
const OFFLINE = "/hors-ligne";
// Le cache garde au plus 200 fichiers : les fichiers des anciennes versions du site sont retirés en premier
// (sinon le cache grossirait à chaque mise à jour, sur des téléphones souvent limités en stockage).
const MAX = 200;
async function trim(c) {
  const keys = await c.keys(); const keep = new Set([OFFLINE, "/icon-192.png"].map((p) => new URL(p, self.location.origin).href));
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) if (!keep.has(k.url)) await c.delete(k);
}
self.addEventListener("install", (e) => { e.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE, "/icon-192.png"])).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== STATIC).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url); if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/images/") || /\.(png|svg|woff2)$/.test(url.pathname)) {
    e.respondWith(caches.open(STATIC).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) { c.put(req, r.clone()).then(() => trim(c)); } return r; })));
    return;
  }
  if (req.mode === "navigate") e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
});

// Notifications du téléphone envoyées par Shoppy by MSD (messages de l'administration).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  const url = typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/notifications";
  e.waitUntil(self.registration.showNotification(d.title || "Shoppy by MSD", {
    body: d.body || "", icon: "/icon-192.png", badge: "/icon-192.png", data: { url }, lang: "fr",
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/notifications";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});

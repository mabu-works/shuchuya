// ==========================================
// 🍅 しゅうちゅうや ― Service Worker
// 中核ファイルを先にキャッシュし、同一オリジンの GET は
// キャッシュ優先（なければ取得して保存）で返す。
// ==========================================

const CACHE_NAME = "shuchuya-v1";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./timer-core.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

// 📦 インストール時に中核ファイルをキャッシュする
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

// 🧹 古いキャッシュを削除して有効化する
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
  );
  self.clients.claim();
});

// 🌐 キャッシュ優先で返し、未キャッシュなら取得して保存する
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      });
    })
  );
});

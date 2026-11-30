/* Bible Study installability worker.
 * Deliberately stores NO network responses. Studies, quizzes, notes, API data,
 * authentication, and all page HTML remain managed by the network/browser.
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// A fetch handler permits browser install checks without creating an offline data cache.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  // Network only. Never intercept/write user data or return cached authenticated content.
  event.respondWith(fetch(event.request));
});

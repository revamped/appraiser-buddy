/*
 * Offline support: the app's own files are cached on first visit and served cache-first, refreshed in the
 * background. Map, routing and VIN requests always go to the network (they need live data).
 * Bump CACHE when the file list changes.
 */
var CACHE = 'appraiser-v30';
var APP = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  'js/config.js', 'js/data/checklists.js', 'js/data/maintenance.js', 'js/data/gotchas.js', 'js/data/dtc.js', 'js/obd.js', 'js/shield.js', 'js/listing.js', 'js/tracker.js', 'js/total.js', 'js/backup.js', 'js/ocr.js', 'js/vin.js', 'js/route.js', 'js/score.js', 'js/store.js', 'js/market.js', 'js/pass.js', 'js/ui.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(APP); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  // "Share to Appraiser Buddy" from another app (Android, installed app): keep what was shared, then open the import.
  if (req.method === 'POST' && /\/share\/?$/.test(new URL(req.url).pathname)) { e.respondWith(takeShare(req)); return; }
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Only the app itself opens from the cache; other pages in scope (like the public problems pages) load normally.
  var path = new URL(req.url).pathname, root = new URL(self.registration.scope).pathname;
  if (req.mode === 'navigate' && path !== root && path !== root + 'index.html') return;
  var key = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(key, { ignoreSearch: true }).then(function (hit) {
      var fresh = fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res.ok && res.type === 'basic') c.put(key, res.clone());
        return res;
      });
      if (hit) { e.waitUntil(fresh.catch(function () {})); return hit; }
      return fresh;
    });
  }));
});

function takeShare(req) {
  var to = new URL('./?share=1#prep', self.registration.scope).href;
  return req.formData().then(function (fd) {
    return caches.open('ab-share').then(function (c) {
      var files = fd.getAll('shots').filter(function (f) { return f && f.size; }).slice(0, 6);
      var meta = { title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || '', files: files.length, at: Date.now() };
      return Promise.all([c.put('meta', new Response(JSON.stringify(meta)))].concat(files.map(function (f, i) {
        return c.put('file-' + i, new Response(f, { headers: { 'Content-Type': f.type || 'image/png' } }));
      })));
    });
  }).then(function () { return Response.redirect(to, 303); }, function () { return Response.redirect(to, 303); });
}

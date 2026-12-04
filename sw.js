/* =====================================================================
   sw.js - lets the student page open with a very weak or no connection.
   - Our own pages are fetched from the network first (so updates always
     arrive) and fall back to the saved copy when the network is slow or gone.
   - The Firebase library files never change for a given version, so they
     are served from the saved copy.
   ===================================================================== */
const CACHE = "mits-student-v2";
const OWN_FILES = ["/student.html", "/config.js", "/style.css"];
const LIBS = [
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"
];

self.addEventListener("install", function (e) {
    e.waitUntil((async function () {
        const c = await caches.open(CACHE);
        await Promise.all(OWN_FILES.map(function (u) { return c.add(u).catch(function () {}); }));
        await Promise.all(LIBS.map(function (u) { return c.add(new Request(u, { mode: "no-cors" })).catch(function () {}); }));
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", function (e) {
    e.waitUntil((async function () {
        const keys = await caches.keys();
        await Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
        await self.clients.claim();
    })());
});

async function networkFirst(req, key) {
    const cache = await caches.open(CACHE);
    const net = fetch(req).then(function (res) {
        if (res && res.ok) cache.put(key, res.clone());
        return res;
    });
    const hit = await cache.match(key);
    if (!hit) return net;                                    /* nothing saved yet: wait for the network */
    const timer = new Promise(function (resolve) { setTimeout(function () { resolve(hit); }, 3000); });
    return Promise.race([net.catch(function () { return hit; }), timer]);
}

async function cacheFirst(req) {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    try { cache.put(req, res.clone()); } catch (e) { /* ignore */ }
    return res;
}

self.addEventListener("fetch", function (e) {
    const req = e.request;
    if (req.method !== "GET") return;
    const url = new URL(req.url);

    if (url.origin === self.location.origin && OWN_FILES.indexOf(url.pathname) >= 0) {
        /* the QR link has a long query string; every scan uses the same saved page */
        e.respondWith(networkFirst(req, url.origin + url.pathname));
    } else if (url.hostname === "www.gstatic.com" && url.pathname.indexOf("/firebasejs/") === 0) {
        e.respondWith(cacheFirst(req));
    }
});

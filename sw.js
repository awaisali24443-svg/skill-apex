/**
 * @file Service Worker for Knowledge Tester PWA
 * @version 4.0.0 (Offline bank + KPK tracks)
 */

const CACHE_NAME = 'knowledge-tester-v4.3.0';
const FONT_CACHE_NAME = 'google-fonts-v2';

const ESSENTIAL_ASSETS = [
    '/',
    '/index.html',
    '/index.js',
    '/constants.js',
    '/manifest.json',
    '/global/global.css',
    '/global/global.js',
    '/themes/theme-light-cyber.css',
    '/themes/theme-dark-cyber.css',
    '/assets/icons/feather-sprite.svg',
    '/assets/icons/favicon.svg'
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ESSENTIAL_ASSETS)));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => Promise.all(
            keys.map((k) => {
                if (k !== CACHE_NAME && k !== FONT_CACHE_NAME) return caches.delete(k);
            })
        ))
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (url.pathname.startsWith('/api') || url.host.includes('firebase')) return;

    event.respondWith(
        caches.match(event.request).then((res) => {
            return res || fetch(event.request).then((networkRes) => {
                if (networkRes.ok && ESSENTIAL_ASSETS.includes(url.pathname)) {
                    const cacheCopy = networkRes.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(event.request, cacheCopy));
                }
                return networkRes;
            });
        })
    );
});

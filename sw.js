/**
 * Knowledge Tester Service Worker — full offline precache.
 * Every page/module/service is cached on first visit so the app
 * works in airplane mode at the expo.
 */
const CACHE_NAME = 'knowledge-tester-v4.5.0';
const FONT_CACHE_NAME = 'google-fonts-v2';
const PRECACHE = ["/", "/assets/icons/achievements.svg", "/assets/icons/favicon.svg", "/assets/icons/feather-sprite.svg", "/assets/images/apple-touch-icon.png", "/assets/images/icon-192.png", "/assets/images/icon-512.png", "/assets/images/og-image.png", "/aural", "/constants.js", "/game", "/global/global.css", "/global/global.js", "/history", "/index.html", "/index.js", "/interview", "/leaderboard", "/level", "/library", "/manifest.json", "/mock", "/modules/aural/aural.css", "/modules/aural/aural.html", "/modules/aural/aural.js", "/modules/auth/auth.css", "/modules/auth/auth.html", "/modules/auth/auth.js", "/modules/game-level/game-level.css", "/modules/game-level/game-level.html", "/modules/game-level/game-level.js", "/modules/game-map/game-map.css", "/modules/game-map/game-map.html", "/modules/game-map/game-map.js", "/modules/history/history.css", "/modules/history/history.html", "/modules/history/history.js", "/modules/home/home.css", "/modules/home/home.html", "/modules/home/home.js", "/modules/interview/interview.css", "/modules/interview/interview.html", "/modules/interview/interview.js", "/modules/leaderboard/leaderboard.css", "/modules/leaderboard/leaderboard.html", "/modules/leaderboard/leaderboard.js", "/modules/library/library.css", "/modules/library/library.html", "/modules/library/library.js", "/modules/mock/mock.css", "/modules/mock/mock.html", "/modules/mock/mock.js", "/modules/profile/favicon.svg", "/modules/profile/profile.css", "/modules/profile/profile.html", "/modules/profile/profile.js", "/modules/quiz-review/quiz-review.css", "/modules/quiz-review/quiz-review.html", "/modules/quiz-review/quiz-review.js", "/modules/report/report.css", "/modules/report/report.html", "/modules/report/report.js", "/modules/settings/settings.css", "/modules/settings/settings.html", "/modules/settings/settings.js", "/modules/study/study.css", "/modules/study/study.html", "/modules/study/study.js", "/modules/topic-list/topic-list.css", "/modules/topic-list/topic-list.html", "/modules/topic-list/topic-list.js", "/modules/tutor/tutor.css", "/modules/tutor/tutor.html", "/modules/tutor/tutor.js", "/pages/aural.html", "/pages/game.html", "/pages/history.html", "/pages/interview.html", "/pages/leaderboard.html", "/pages/level.html", "/pages/library.html", "/pages/mock.html", "/pages/profile.html", "/pages/report.html", "/pages/settings.html", "/pages/study.html", "/pages/topics.html", "/pages/tutor.html", "/profile", "/report", "/services/apiService.js", "/services/backgroundService.js", "/services/configService.js", "/services/eloService.js", "/services/firebaseService.js", "/services/gamificationService.js", "/services/historyService.js", "/services/layoutService.js", "/services/learningPathService.js", "/services/levelCacheService.js", "/services/libraryService.js", "/services/markdownService.js", "/services/modalService.js", "/services/sidebarService.js", "/services/soundService.js", "/services/stateService.js", "/services/themeService.js", "/services/toastService.js", "/services/vfxService.js", "/settings", "/study", "/themes/theme-dark-arcane.css", "/themes/theme-dark-cyber.css", "/themes/theme-dark-nebula.css", "/themes/theme-dark.css", "/themes/theme-light-cyber.css", "/themes/theme-light-solar.css", "/topics", "/tutor"];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => Promise.allSettled(PRECACHE.map((u) => cache.add(u))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => Promise.all(
            keys.map((k) => {
                if (k !== CACHE_NAME && k !== FONT_CACHE_NAME) return caches.delete(k);
            })
        )).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET') return;
    if (url.origin !== self.location.origin) return;
    // API GETs (exams, daily challenge, health): network first, cache fallback.
    if (url.pathname.startsWith('/api/')) {
        event.respondWith(
            fetch(event.request).then((res) => {
                if (res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
                }
                return res;
            }).catch(() => caches.match(event.request))
        );
        return;
    }
    // App shell/assets: stale-while-revalidate.
    event.respondWith(
        caches.match(event.request).then((cached) => {
            const network = fetch(event.request).then((res) => {
                if (res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
                }
                return res;
            }).catch(() => cached);
            return cached || network;
        })
    );
});

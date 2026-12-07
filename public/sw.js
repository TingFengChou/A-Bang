// Service Worker：App shell 預先快取（離線可開啟），API 一律走網路（即時資料不快取）
const VERSION = 'v1.3.97';
const SHELL = [
  '/', '/index.html', '/css/app.css', '/manifest.webmanifest', '/icons/icon.svg', '/brand/abang-default.svg', '/brand/abang-think.svg', '/brand/abang-happy.svg',
  '/js/app.js', '/js/api.js', '/js/ui.js', '/js/icons.js', '/js/registry.js',
  '/js/pages/home.js', '/js/home-sky.js', '/js/home-data.js', '/js/bus-picks.js', '/core/home-suggest.js', '/js/ask-log.js', '/core/ask-log.js', '/core/zh-hant.js', '/js/theme.js', '/js/theme-boot.js', '/css/home.css', '/js/pages/nearby.js', '/js/pages/bus.js', '/js/pages/bus-i18n.js', '/js/pages/rail.js',
  '/css/agent.css', '/js/pages/agent.js', '/js/agent/client.js', '/ui/agent/decision-graph.js', '/core/decide.js', '/core/b-plan.js', '/js/home-area.js', '/js/catch-train.js', '/js/leave-activity.js', '/js/big-text.js', '/core/catch-train.js',
  '/ui/cards/cards.css', '/ui/cards/index.js', '/ui/cards/dom.js', '/ui/cards/actions.js', '/ui/cards/countdown.js', '/ui/cards/host-web.js', '/ui/cards/i18n/zh-TW.js', '/ui/cards/i18n/en.js', '/ui/cards/i18n/index.js',
  '/ui/cards/cards/bus-route.js', '/ui/cards/cards/bus-station.js', '/ui/cards/cards/nearby.js', '/ui/cards/cards/youbike.js',
  '/ui/cards/cards/metro.js', '/ui/cards/cards/metro-route.js', '/ui/cards/cards/timetable.js', '/ui/cards/cards/trip.js', '/ui/cards/cards/scam-risk.js',
  '/ui/cards/cards/weather.js', '/ui/cards/cards/aqi.js', '/ui/cards/cards/quake.js', '/ui/cards/cards/pharmacy.js', '/ui/cards/cards/clinic.js', '/ui/cards/cards/parking.js', '/ui/cards/cards/garbage.js', '/ui/cards/cards/fuel.js', '/ui/cards/cards/invoice.js', '/ui/cards/cards/stock.js', '/ui/cards/cards/outing.js', '/ui/cards/mode-icons.js', '/ui/cards/motion.js', '/ui/cards/confetti.js', '/ui/cards/slide.js', '/ui/cards/gauge.js', '/ui/cards/bus-scene.js', '/ui/cards/bus-scene-art.js', '/img/scene/street.webp', '/img/scene/bus.webp', '/vendor/gsap.min.js', '/vendor/MotionPathPlugin.min.js', '/vendor/Flip.min.js', '/js/pages/service.js', '/js/invoice-wallet.js', '/js/invoice-qr.js', '/js/agent/next-steps.js', '/js/agent/suggest.js', '/core/suggest.js', '/js/base.js', '/js/native-notify.js', '/js/native-watch.js', '/js/edge-judge.js', '/js/edge-pack-builtin.js', '/js/keyboard.js', '/js/pages/settings.js', '/js/saved-places.js', '/js/onboarding.js', '/js/reminders.js', '/js/alight.js', '/js/location-help.js', '/js/trip-bar.js', '/js/abang-dock.js', '/js/shell-i18n.js', '/js/chat-store.js', '/js/page-hero.js', '/js/habits.js', '/ui/agent/ask.js',
  '/js/tabs.js', '/js/reminder-items.js', '/js/home-now.js', '/js/today.js', '/js/memory-sheet.js', '/js/today-widget.js', '/js/agent/opening.js', '/js/pages/services.js', '/js/pages/reminders.js', '/js/pages/me.js',
  '/css/ai.css', '/js/pages/ai.js', '/js/pages/ai-i18n.js', '/js/pages/ai-trial-i18n.js', '/js/ai-info.js', '/js/ai-trial.js', '/js/ai-actions.js', '/js/agent/thinking.js',
  '/css/vision.css', '/js/vision.js', '/core/vision-text.js', '/js/edge-write.js', '/core/edge-write.js', '/core/output-guards.js',
  '/js/voice.js', '/js/voice-i18n.js', '/js/agent/voice-ui.js',
  '/js/health.js', '/js/health-ui.js', '/core/health-nudge.js', '/core/nav.js', '/core/landmarks.json',
  '/ui/cards/cards/drama.js', '/ui/cards/cards/gov-service.js', '/ui/cards/cards/gov-office.js', '/ui/cards/cards/passport-wait.js', '/ui/cards/cards/gov-links.js', '/js/drama-hint.js', '/js/wait-drama.js', '/js/my-car.js', '/js/escalate-pref.js', '/core/drama-say.js', '/core/edge-ask.js', '/core/topic.js', '/core/alight.js', '/core/device-actions.js', '/core/nhi-hours.js', '/core/closing.js', '/js/device-actions.js', '/js/app-intents.js',
  '/js/agent/collapse.js', '/js/agent/turn-summary.js', '/js/agent/chat-links.js', // 長對話（UX.md §4.17）
  '/js/agent/regraph.js', '/js/agent/rank-change.js', // 決策圖重算後行程卡、總結跟著換（設計第三輪 #1）
  '/js/agent/report.js', // 回報這個回答（HY-11）
  '/js/edge-embed.js', '/js/edge-embed-files.js', '/js/edge-embed-ui.js', '/js/edge-embed-worker.js', '/core/judge-classify.js', '/core/judge-classifier.json', '/js/edge-pack.js', '/js/edge-pack-keys.js', '/core/edge-pack.js', // edge pack（ADR-0025）；手機上的小模型（E3；模型本身不進 service worker 快取）
];

self.addEventListener('install', (e) => {
  // cache: 'reload'：略過瀏覽器 HTTP 快取（max-age 300），避免新版本裝進舊檔
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/edge-model/')) return; // 小模型約 160 MB：Worker 自己存在 IndexedDB
  // stale-while-revalidate
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});

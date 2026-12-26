// Keeps a copy of the app on the phone so it opens without signal.
// Change VERSION whenever any file changes, so phones pick up the update.
const VERSION = 'kinsenas-45';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'store.js', 'manifest.json', 'fonts/figtree.woff2', 'fonts/figtree-ext.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['bdo', 'bpi', 'chinabank', 'eastwest', 'gcash', 'gotyme', 'landbank', 'maribank', 'maya', 'metrobank', 'pnb', 'rcbc', 'securitybank', 'tonik', 'unionbank'].map(b => `icons/banks/${b}.png`),
  ...['agoda', 'airbnb', 'angkas', 'applemusic', 'appletv', 'beep', 'canva', 'cebupac', 'chatgpt', 'claude', 'converge', 'crunchyroll', 'discord', 'disney', 'dito', 'duolingo', 'foodpanda', 'globe', 'googleone', 'grab', 'hbo', 'icloud', 'indrive', 'joyride', 'kfc', 'klook', 'lalamove', 'lazada', 'manilawater', 'mcdo', 'meralco', 'mlbb', 'moveit', 'netflix', 'notion', 'playstation', 'prime', 'roblox', 'shein', 'shopee', 'smart', 'spotify', 'starbucks', 'steam', 'temu', 'tiktok', 'viu', 'watsons', 'youtube', 'ytmusic', 'zalora'].map(b => `icons/apps/${b}.png`)];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kinsenas-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});

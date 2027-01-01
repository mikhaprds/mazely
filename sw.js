// Keeps a copy of the app on the phone so it opens without signal.
// Change VERSION whenever any file changes, so phones pick up the update, and add
// new files to the lists below.
const VERSION = 'kinsenas-120';

const UI = ['category-field', 'category-match', 'charts', 'dom', 'entry', 'form', 'format', 'icon-field', 'icons', 'lookups', 'motion', 'mouse-drag', 'over-form', 'parts', 'phosphor', 'redraw', 'reorder', 'router', 'sheet', 'state', 'swipe-back', 'theme'];
const SCREENS = ['accounts', 'appearance', 'arrange', 'bills', 'budgets', 'categories', 'goals', 'hello', 'home', 'pay-later', 'recurring', 'settings', 'spending', 'spreadsheet', 'transaction', 'upcoming', 'utang'];
const BANKS = [
  'bdo', 'bpi', 'chinabank', 'eastwest', 'gcash', 'gotyme', 'landbank', 'maribank', 'maya',
  'metrobank', 'pnb', 'rcbc', 'securitybank', 'tonik', 'unionbank',
];
const APPS = [
  'agoda', 'airbnb', 'angkas', 'applemusic', 'appletv', 'beep', 'canva', 'cebupac', 'chatgpt',
  'claude', 'converge', 'crunchyroll', 'discord', 'disney', 'dito', 'duolingo', 'foodpanda', 'globe',
  'googleone', 'grab', 'hbo', 'icloud', 'indrive', 'joyride', 'kfc', 'klook', 'lalamove',
  'lazada', 'manilawater', 'mcdo', 'meralco', 'mlbb', 'moveit', 'netflix', 'notion', 'playstation',
  'prime', 'roblox', 'shein', 'shopee', 'smart', 'spotify', 'starbucks', 'steam', 'temu',
  'tiktok', 'viu', 'watsons', 'youtube', 'ytmusic', 'zalora',
];
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.json', 'app.js', 'csv.js', 'logic.js', 'sample.js', 'store.js',
  'fonts/inter.woff2', 'fonts/inter-ext.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/splash-light.png', 'icons/splash-dark.png',
  ...UI.map(name => `ui/${name}.js`),
  ...SCREENS.map(name => `screens/${name}.js`),
  ...BANKS.map(name => `icons/banks/${name}.png`),
  ...APPS.map(name => `icons/apps/${name}.png`),
];

async function download() {
  const cache = await caches.open(VERSION);
  await cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' })));
  await self.skipWaiting();
}
async function removeOldVersions() {
  const old = (await caches.keys()).filter(key => key.startsWith('kinsenas-') && key !== VERSION);
  await Promise.all(old.map(key => caches.delete(key)));
  await self.clients.claim();
}
async function answer(request) {
  const cache = await caches.open(VERSION);
  return (await cache.match(request, { ignoreSearch: true })) || fetch(request);
}
self.addEventListener('install', e => e.waitUntil(download()));
self.addEventListener('activate', e => e.waitUntil(removeOldVersions()));
self.addEventListener('fetch', e => {
  const ours = new URL(e.request.url).origin === location.origin;
  if (e.request.method === 'GET' && ours) e.respondWith(answer(e.request));
});

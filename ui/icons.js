// Every icon: the line icons, bank and app logos, emoji, and how one is picked.
import { esc } from './dom.js';
import { ACCOUNT_TYPES, byId, catOf, parentOf } from './lookups.js';

// ---------- Line icons ----------
const PATHS = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  spending: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  bills: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  accounts: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 15h1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  edit: '<path d="m4 20 1-4.200L16.300 4.500l3.200 3.200L8.200 19 4 20zM13.800 7l3.200 3.200"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  refresh: '<path d="M4 9a8.200 8.200 0 0 1 15-1.500M20 15a8.200 8.200 0 0 1-15 1.500M19.500 3.500v4.200h-4.200M4.500 20.500v-4.200h4.200"/>',
  gear: '<path d="M10.38 4.98L10.5 2.52L13.5 2.52L13.62 4.98L15.82 5.89L17.64 4.23L19.77 6.36L18.11 8.18L19.02 10.38L21.48 10.5L21.48 13.5L19.02 13.62L18.11 15.82L19.77 17.64L17.64 19.77L15.82 18.11L13.62 19.02L13.5 21.48L10.5 21.48L10.38 19.02L8.18 18.11L6.36 19.77L4.23 17.64L5.89 15.82L4.98 13.62L2.52 13.5L2.52 10.5L4.98 10.38L5.89 8.18L4.23 6.36L6.36 4.23L8.18 5.89z"/><circle cx="12" cy="12" r="3"/>',
  sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeoff: '<path d="M4 4l16 16M9.5 6A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.4M6 7.700A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9"/>',
};
export const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;
export const iconBtn = (icon, action, id, label) => `<button type="button" class="icon-btn" data-a="${action}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${svg(icon)}</button>`;

// The text logo: Figtree's round, even shapes redrawn as single smooth paths.
export const LOGO = '<svg viewBox="0 18 598 194" role="img" aria-label="mazely"><path d="M12 160V99a26 26 0 0 1 52 0V160M64 99a26 26 0 0 1 52 0V160M233 160V110a38 38 0 1 0-38 38M195 148a38 38 0 0 0 38-38M264 72H329L272 148H342M371 112H446A38 38 0 1 0 435 137M484 18V160M522 60V110a32 32 0 0 0 64 0M586 60V166a32 32 0 0 1-59 17"/></svg>';

// ---------- The rounded icon at the start of a row ----------
export const emoji = e => `<span class="chip" aria-hidden="true">${e}</span>`;
export const isPicture = icon => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(icon || '');

// ---------- Categories ----------
// A category's icon is an emoji, 'app:…' for a logo from this list, or an uploaded
// picture. Empty means: match the name, or use the main category's.
// Each app has the name to show and how to spot it in a category's name.
export const APPS = {
  grab: ['Grab', /\bgrab/],
  angkas: ['Angkas', /angkas/],
  joyride: ['JoyRide', /joy ?ride/],
  moveit: ['Move It', /\bmove ?it\b/],
  indrive: ['inDrive', /in ?drive\b/],
  beep: ['beep', /^beep\b/],
  lalamove: ['Lalamove', /lalamove/],
  foodpanda: ['foodpanda', /food ?panda/],
  mcdo: ["McDonald's", /\bmc ?do\b|mc ?donald/],
  kfc: ['KFC', /\bkfc\b/],
  starbucks: ['Starbucks', /starbucks/],
  shopee: ['Shopee', /shopee/],
  lazada: ['Lazada', /lazada/],
  tiktok: ['TikTok', /tik ?tok/],
  shein: ['SHEIN', /\bshein\b/],
  temu: ['Temu', /\btemu\b/],
  zalora: ['Zalora', /zalora/],
  watsons: ['Watsons', /watsons/],
  netflix: ['Netflix', /netflix/],
  disney: ['Disney+', /^disney$|disney ?(\+|plus)/],
  prime: ['Prime Video', /prime video|amazon prime/],
  hbo: ['HBO Max', /\bhbo\b/],
  viu: ['Viu', /\bviu\b/],
  appletv: ['Apple TV', /apple tv/],
  crunchyroll: ['Crunchyroll', /crunchyroll/],
  ytmusic: ['YouTube Music', /(youtube|yt) music/],
  youtube: ['YouTube', /youtube/],
  spotify: ['Spotify', /spotify/],
  applemusic: ['Apple Music', /apple music/],
  icloud: ['iCloud+', /icloud/],
  googleone: ['Google One', /google one/],
  chatgpt: ['ChatGPT', /chat ?gpt/],
  claude: ['Claude', /\bclaude\b/],
  canva: ['Canva', /\bcanva\b/],
  notion: ['Notion', /\bnotion\b/],
  duolingo: ['Duolingo', /duolingo/],
  discord: ['Discord', /discord/],
  meralco: ['Meralco', /meralco/],
  manilawater: ['Manila Water', /manila water/],
  globe: ['Globe', /^globe\b|globe ?one/],
  smart: ['Smart', /^smart$|^smart (load|bill|postpaid|prepaid|data)/],
  dito: ['DITO', /^dito\b/],
  converge: ['Converge', /converge/],
  steam: ['Steam', /^steam\b/],
  playstation: ['PlayStation', /playstation|\bps ?plus\b/],
  roblox: ['Roblox', /roblox/],
  mlbb: ['Mobile Legends', /mobile legends|\bmlbb\b/],
  agoda: ['Agoda', /agoda/],
  airbnb: ['Airbnb', /air ?bnb/],
  klook: ['Klook', /klook/],
  cebupac: ['Cebu Pacific', /cebu ?pac/],
};
// An emoji for common words in a category's name.
const EMOJI_FOR = [
  [/pickle|ping ?pong|table tennis/, '🏓'],
  [/tennis/, '🎾'],
  [/badminton/, '🏸'],
  [/basketball/, '🏀'],
  [/volleyball/, '🏐'],
  [/football|soccer/, '⚽'],
  [/swim/, '🏊'],
  [/\bbik(e|ing)\b|cycling/, '🚴'],
  [/\brun(ning)?\b|marathon/, '🏃'],
  [/\bgym\b|workout|fitness/, '🏋️'],
  [/yoga|pilates/, '🧘'],
  [/hik(e|ing)|camping/, '🏕️'],
  [/netflix|disney|\bhbo\b|prime video|\bviu\b|movie|cinema/, '🎬'],
  [/youtube/, '▶️'],
  [/spotify|music|concert/, '🎵'],
  [/cloud|google one|dropbox|storage/, '☁️'],
  [/chatgpt|claude|\bai\b/, '🤖'],
  [/game|gaming|steam|playstation|nintendo/, '🎮'],
  [/book|kindle/, '📚'],
  [/\bart\b|paint|draw/, '🎨'],
  [/photo|camera/, '📷'],
  [/coffee|cafe|café|starbucks/, '☕'],
  [/milk ?tea|boba/, '🧋'],
  [/grab|taxi|angkas|joyride/, '🚕'],
  [/jeep|\bbus\b/, '🚌'],
  [/\b(mrt|lrt|train)\b/, '🚆'],
  [/\bgas\b|fuel|petrol/, '⛽'],
  [/parking|toll/, '🅿️'],
  [/flight|travel|trip/, '✈️'],
  [/electric|meralco/, '💡'],
  [/water|maynilad/, '💧'],
  [/wifi|internet|pldt|converge/, '🛜'],
  [/clothes|clothing|shirt/, '👕'],
  [/shoe/, '👟'],
  [/makeup|skincare|beauty/, '💄'],
  [/haircut|salon|barber/, '💇'],
  [/\bdog|\bpet/, '🐶'],
  [/\bcat(s|\b)/, '🐱'],
  [/medicine|vitamin/, '💊'],
  [/doctor|check-?up/, '🩺'],
  [/dent(al|ist)/, '🦷'],
  [/gift|regalo/, '🎁'],
];
export const CATEGORY_EMOJI = [
  '🎾', '🏓', '🏀', '🏋️', '🎨', '🎮', '🎬', '🎵', '📺', '☁️', '📱', '📚',
  '🍜', '☕', '🛒', '🚌', '🚗', '⛽', '🏠', '💡', '🐶', '💊', '✈️', '🎁',
];
const appFor = name => Object.keys(APPS).find(key => APPS[key][1].test(name.toLowerCase()));
const emojiFor = name => EMOJI_FOR.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1];
export function iconOf(category) {
  if (category.icon) return category.icon;
  const app = appFor(category.name), parent = parentOf(category);
  if (app) return 'app:' + app;
  return emojiFor(category.name) || (parent ? iconOf(parent) : category.id === '' ? '📦' : '✨');
}
// The picture file for an icon, or '' when it's an emoji.
export function iconSrc(icon) {
  if (isPicture(icon)) return icon;
  const app = icon.startsWith('app:') && icon.slice(4);
  return app && Object.hasOwn(APPS, app) ? `icons/apps/${app}.png` : '';
}
export function iconChip(icon) {
  const src = iconSrc(icon);
  return src ? `<span class="chip logo" aria-hidden="true"><img src="${src}" alt=""></span>` : emoji(esc(icon));
}
export const catChip = category => iconChip(iconOf(category));

// ---------- Accounts ----------
// An account's icon (`logo`) is '' to match its name, a bank from this list,
// 'none' for the general icon, 'emoji:…', or an uploaded picture.
export const BANKS = {
  maribank: ['MariBank', /mari ?bank|sea ?bank/i],
  gcash: ['GCash', /g-?cash/i],
  maya: ['Maya', /\b(pay)?maya\b/i],
  bpi: ['BPI', /\bbpi\b/i],
  bdo: ['BDO', /\bbdo\b/i],
  unionbank: ['UnionBank', /union ?bank/i],
  metrobank: ['Metrobank', /metro ?bank/i],
  landbank: ['Landbank', /land ?bank/i],
  securitybank: ['Security Bank', /security ?bank/i],
  rcbc: ['RCBC', /\brcbc\b/i],
  gotyme: ['GoTyme', /go ?tyme/i],
  pnb: ['PNB', /\bpnb\b/i],
  eastwest: ['EastWest', /east ?west/i],
  chinabank: ['Chinabank', /china ?bank/i],
  tonik: ['Tonik', /\btonik\b/i],
};
export const ACCOUNT_EMOJI = [
  '💵', '🪙', '👛', '💰', '🐷', '💳', '🏦', '📱', '🏠', '✈️', '🎓', '🚗',
];
function bankOf(account) {
  if (account.logo) return BANKS[account.logo] ? account.logo : null;
  if (account.type === 'cash') return null;
  return Object.keys(BANKS).find(key => BANKS[key][1].test(account.name));
}
export function accChip(account) {
  const bank = bankOf(account);
  const src = isPicture(account.logo) ? account.logo : bank && `icons/banks/${bank}.png`;
  // A bank's logo looks the same on its savings account and its card, so cards get a badge.
  const badge = account.type === 'card' ? `<i class="badge">${svg('accounts')}</i>` : '';
  if (src) return `<span class="chip logo" aria-hidden="true"><img src="${src}" alt="">${badge}</span>`;
  return emoji(account.logo?.startsWith('emoji:') ? esc(account.logo.slice(6)) : ACCOUNT_TYPES[account.type].icon);
}

// ---------- Things that are due ----------
export function dueChip(due) {
  if (due.kind === 'debt') return emoji('🤝');
  if (due.kind === 'later') return emoji('🛍️');
  return catChip(catOf(byId(due.kind === 'plan' ? 'plans' : 'recurring', due.id).categoryId));
}

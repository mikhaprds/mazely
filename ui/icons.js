// Every icon: the line icons, bank and app logos, emoji, and how one is picked.
import { isColor } from '../logic.js';
import { esc } from './dom.js';
import { ACCOUNT_TYPES, byId, catOf, parentOf, providerOf } from './lookups.js';
import { FILLED, LINE } from './phosphor.js';

// ---------- Line icons ----------
const draw = path => `<svg viewBox="0 0 256 256" aria-hidden="true"><path d="${path}"/></svg>`;
export const svg = name => draw(LINE[name]);
export const solidSvg = name => draw(FILLED[name]); // the tab you're on
export const iconBtn = (icon, action, id, label) => `<button type="button" class="icon-btn" data-a="${action}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${svg(icon)}</button>`;

// ---------- Colors ----------
export const colorValue = color => (color.startsWith('#') ? color : `var(--c-${color})`);
export const tint = color => (color ? `style="--tint:${colorValue(color)}"` : '');
// A category's or an account's. Subcategories have their category's, unless they have their own.
export function colorOf(item) {
  return [item.color, parentOf(item)?.color].find(isColor) || 'gray';
}

// ---------- The rounded icon at the start of a row ----------
export const emoji = (e, color) => `<span class="chip${color ? ' tinted' : ''}" ${tint(color)} aria-hidden="true">${e}</span>`;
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
export const appFor = name => Object.keys(APPS).find(key => APPS[key][1].test(name.toLowerCase()));
export const emojiFor = name => EMOJI_FOR.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1];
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
export function iconChip(icon, color) {
  const src = iconSrc(icon);
  return src ? `<span class="chip logo" aria-hidden="true"><img src="${src}" alt=""></span>` : emoji(esc(icon), color);
}
export const catChip = category => iconChip(iconOf(category), colorOf(category));

// ---------- Pay later ----------
const LATER_ICONS = [[/shopee|spay/i, 'icons/apps/shopee.png'], [/laz/i, 'icons/apps/lazada.png'], [/tik ?tok/i, 'icons/apps/tiktok.png'], [/ggives|gcash/i, 'icons/banks/gcash.png']];
export function laterChip(provider) {
  const [, src] = LATER_ICONS.find(([name]) => name.test(provider)) || [];
  if (src) return `<span class="chip logo" aria-hidden="true"><img src="${src}" alt=""></span>`;
  return emoji(/card/i.test(provider) ? '💳' : '🛍️');
}
// An icon with a ring around it that's filled by `share`, from 0 to 1. `start` is how
// far around the filled part begins.
export function ring(chip, share, { start = 0, label = 'paid', color } = {}) {
  const filled = share > 0 ? `<circle class="on" cx="20" cy="20" r="18.5" pathLength="100" stroke-dasharray="${Math.min(100, share * 100)} 100" stroke-dashoffset="${-start * 100}"/>` : '';
  return `<span class="ring" ${tint(color)}>${chip}<svg viewBox="0 0 40 40" role="img" aria-label="${Math.round(share * 100)}% ${label}"><circle cx="20" cy="20" r="18.5"/>${filled}</svg></span>`;
}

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
  const badge = account.type === 'card' ? `<i class="badge">${svg('card')}</i>` : '';
  if (src) return `<span class="chip logo" aria-hidden="true"><img src="${src}" alt="">${badge}</span>`;
  return emoji(account.logo?.startsWith('emoji:') ? esc(account.logo.slice(6)) : ACCOUNT_TYPES[account.type].icon, colorOf(account));
}

// ---------- Things that are due ----------
export function dueChip(due) {
  if (due.kind === 'debt') return emoji('🤝');
  if (due.kind === 'later') return laterChip(due.name);
  if (due.kind === 'card') return accChip(byId('accounts', due.id));
  const item = byId(due.kind === 'plan' ? 'plans' : 'recurring', due.id);
  const provider = due.kind === 'plan' && providerOf(item);
  return provider ? laterChip(provider) : catChip(catOf(item.categoryId));
}

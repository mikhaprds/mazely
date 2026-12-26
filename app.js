import * as L from './logic.js';
import { load, save } from './store.js';

let state;
let today = L.todayStr();
const ui = { tab: 'home', view: 'summary', anchor: today, bills: 'due', cats: 'expense', f: {}, search: '', limit: 80 };

const $ = s => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet'), toastEl = $('#toast');

// On the Home Screen this should feel like an app, so pinching doesn't zoom it.
// In a browser tab zooming still works.
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
  document.documentElement.classList.add('installed');
  $('meta[name=viewport]').content += ', maximum-scale=1, user-scalable=no';
  const stop = e => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) stop(e); }, { passive: false });
}

// ---------- Motion ----------
// Short on purpose, and off when the phone is set to Reduce Motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const move = (el, frames, ms = 200, more) => (calm.matches || !el?.animate ? null : el.animate(frames, { duration: ms, easing: EASE, ...more }));
// iPhones only show the pressed look of a button when something listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });
// Runs a change, then eases the drawer to its new height and slides the white
// part of a Spending | Income style switch from the old choice to the new one.
let segFrom = null;
const segOn = seg => seg?.querySelector('[aria-pressed=true], label:has(:checked)');
document.addEventListener('pointerdown', e => { const on = segOn(e.target.closest('.seg')); segFrom = on && { x: on.getBoundingClientRect().left, key: on.dataset.a || on.querySelector('input').name }; }, true);
function smooth(change) {
  const before = sheet.open ? sheet.offsetHeight : 0;
  change();
  const after = sheet.open ? sheet.offsetHeight : 0;
  if (before && after && Math.abs(after - before) > 2) move(sheet, [{ height: before + 'px' }, { height: after + 'px' }], 220);
  if (!segFrom) return;
  const on = [...document.querySelectorAll('.seg')].map(segOn).find(x => x && (x.dataset.a || x.querySelector('input').name) === segFrom.key);
  const dx = on ? segFrom.x - on.getBoundingClientRect().left : 0;
  if (Math.abs(dx) > 2) { segFrom = null; move(on, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], 220, { pseudoElement: '::before' }); }
}

// ---------- Formatting ----------
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const php = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const php0 = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });
function money(c, sign) {
  if (state.settings.hide) return '₱••••';
  const a = Math.abs(c), f = a % 100 ? php : php0;
  return (c < 0 ? '−' : sign ? '+' : '') + '₱' + f.format(a / 100);
}
const short = c => state.settings.hide ? '•••' : c >= 1e8 ? '₱' + (c / 1e8).toFixed(1) + 'M' : c >= 1e6 ? '₱' + php0.format(c / 1e5) + 'k' : c >= 1e5 ? '₱' + (c / 1e5).toFixed(1) + 'k' : '₱' + php0.format(c / 100);
const toInput = c => (c == null ? '' : c % 100 ? (c / 100).toFixed(2) : String(c / 100));
const asDate = s => new Date(s + 'T00:00:00Z');
const df = o => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o });
const fMD = df({ month: 'short', day: 'numeric' }), fMDY = df({ month: 'short', day: 'numeric', year: 'numeric' }), fDay = df({ weekday: 'short', month: 'short', day: 'numeric' }), fMonth = df({ month: 'long', year: 'numeric' }), fM = df({ month: 'short' });
const day = s => (Math.abs(L.diffDays(today, s)) < 180 ? fMD : fMDY).format(asDate(s));
function when(s) {
  const n = L.diffDays(today, s);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n < 0 ? `${-n} days ago` : n <= 14 ? `in ${n} days` : day(s);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- Lookups ----------
const byId = (list, id) => state[list].find(x => x.id === id);
const catOf = id => byId('categories', id) || { name: 'Other', icon: '📦', id: '' };
const accOf = id => byId('accounts', id) || { name: 'Removed account', type: 'cash' };
// Adds the type when two accounts share a name: "BPI (bank)" and "BPI (credit card)".
function accName(a) {
  const same = x => x.name.trim().toLowerCase() === a.name.trim().toLowerCase();
  return a.id && state.accounts.some(x => x.id !== a.id && !x.archived && same(x)) ? `${a.name} (${ACC[a.type][1].toLowerCase()})` : a.name;
}
const accounts = f => state.accounts.filter(a => !a.archived && (!f || f(a)));
const isAsset = a => a.type !== 'card';
// The account a card is usually paid from, if it's still in use.
const payFrom = card => accounts(isAsset).find(a => a.id === card.payFrom);
// A subcategory is a category with a parentId. There is only one level.
const parentOf = c => (c?.parentId ? byId('categories', c.parentId) : undefined);
const cats = type => state.categories.filter(c => c.type === type && !c.archived && !parentOf(c));
const subsOf = id => state.categories.filter(c => c.parentId === id && !c.archived);
// The text logo: Figtree's round, even shapes redrawn as single smooth paths.
const LOGO = '<svg viewBox="0 18 598 194" role="img" aria-label="mazely"><path d="M12 160V99a26 26 0 0 1 52 0V160M64 99a26 26 0 0 1 52 0V160M233 160V110a38 38 0 1 0-38 38M195 148a38 38 0 0 0 38-38M264 72H329L272 148H342M371 112H446A38 38 0 1 0 435 137M484 18V160M522 60V110a32 32 0 0 0 64 0M586 60V166a32 32 0 0 1-59 17"/></svg>';
const emoji = e => `<span class="chip" aria-hidden="true">${e}</span>`;
// A subcategory without its own icon gets one that fits its name, or else its
// main category's.
const GUESS = [[/pickle|ping ?pong|table tennis/, '🏓'], [/tennis/, '🎾'], [/badminton/, '🏸'], [/basketball/, '🏀'], [/volleyball/, '🏐'], [/football|soccer/, '⚽'], [/swim/, '🏊'], [/\bbik(e|ing)\b|cycling/, '🚴'], [/\brun(ning)?\b|marathon/, '🏃'], [/\bgym\b|workout|fitness/, '🏋️'], [/yoga|pilates/, '🧘'], [/hik(e|ing)|camping/, '🏕️'],
  [/netflix|disney|\bhbo\b|prime video|\bviu\b|movie|cinema/, '🎬'], [/youtube/, '▶️'], [/spotify|music|concert/, '🎵'], [/cloud|google one|dropbox|storage/, '☁️'], [/chatgpt|claude|\bai\b/, '🤖'], [/game|gaming|steam|playstation|nintendo/, '🎮'], [/book|kindle/, '📚'], [/\bart\b|paint|draw/, '🎨'], [/photo|camera/, '📷'],
  [/coffee|cafe|café|starbucks/, '☕'], [/milk ?tea|boba/, '🧋'], [/grab|taxi|angkas|joyride/, '🚕'], [/jeep|\bbus\b/, '🚌'], [/\b(mrt|lrt|train)\b/, '🚆'], [/\bgas\b|fuel|petrol/, '⛽'], [/parking|toll/, '🅿️'], [/flight|travel|trip/, '✈️'], [/electric|meralco/, '💡'], [/water|maynilad/, '💧'], [/wifi|internet|pldt|converge/, '🛜'],
  [/clothes|clothing|shirt/, '👕'], [/shoe/, '👟'], [/makeup|skincare|beauty/, '💄'], [/haircut|salon|barber/, '💇'], [/\bdog|\bpet/, '🐶'], [/\bcat(s|\b)/, '🐱'], [/medicine|vitamin/, '💊'], [/doctor|check-?up/, '🩺'], [/dent(al|ist)/, '🦷'], [/gift|regalo/, '🎁']];
// Common apps, with the logo to show and how to spot them in a name.
const APPS = {
  grab: ['Grab', /\bgrab/], angkas: ['Angkas', /angkas/], joyride: ['JoyRide', /joy ?ride/], moveit: ['Move It', /\bmove ?it\b/], indrive: ['inDrive', /in ?drive\b/], beep: ['beep', /^beep\b/], lalamove: ['Lalamove', /lalamove/],
  foodpanda: ['foodpanda', /food ?panda/], mcdo: ["McDonald's", /\bmc ?do\b|mc ?donald/], kfc: ['KFC', /\bkfc\b/], starbucks: ['Starbucks', /starbucks/],
  shopee: ['Shopee', /shopee/], lazada: ['Lazada', /lazada/], tiktok: ['TikTok', /tik ?tok/], shein: ['SHEIN', /\bshein\b/], temu: ['Temu', /\btemu\b/], zalora: ['Zalora', /zalora/], watsons: ['Watsons', /watsons/],
  netflix: ['Netflix', /netflix/], disney: ['Disney+', /^disney$|disney ?(\+|plus)/], prime: ['Prime Video', /prime video|amazon prime/], hbo: ['HBO Max', /\bhbo\b/], viu: ['Viu', /\bviu\b/], appletv: ['Apple TV', /apple tv/], crunchyroll: ['Crunchyroll', /crunchyroll/],
  ytmusic: ['YouTube Music', /(youtube|yt) music/], youtube: ['YouTube', /youtube/], spotify: ['Spotify', /spotify/], applemusic: ['Apple Music', /apple music/],
  icloud: ['iCloud+', /icloud/], googleone: ['Google One', /google one/], chatgpt: ['ChatGPT', /chat ?gpt/], claude: ['Claude', /\bclaude\b/], canva: ['Canva', /\bcanva\b/], notion: ['Notion', /\bnotion\b/], duolingo: ['Duolingo', /duolingo/], discord: ['Discord', /discord/],
  meralco: ['Meralco', /meralco/], manilawater: ['Manila Water', /manila water/], globe: ['Globe', /^globe\b|globe ?one/], smart: ['Smart', /^smart$|^smart (load|bill|postpaid|prepaid|data)/], dito: ['DITO', /^dito\b/], converge: ['Converge', /converge/],
  steam: ['Steam', /^steam\b/], playstation: ['PlayStation', /playstation|\bps ?plus\b/], roblox: ['Roblox', /roblox/], mlbb: ['Mobile Legends', /mobile legends|\bmlbb\b/],
  agoda: ['Agoda', /agoda/], airbnb: ['Airbnb', /air ?bnb/], klook: ['Klook', /klook/], cebupac: ['Cebu Pacific', /cebu ?pac/],
};
const appIn = name => Object.keys(APPS).find(k => APPS[k][1].test(name.toLowerCase()));
const guessIcon = name => GUESS.find(([re]) => re.test(name.toLowerCase()))?.[1] || '';
// A category's icon is an emoji, 'app:…' for a logo from the list above, or an
// uploaded picture. Empty means: match the name, or use the main category's.
const iconOf = c => { const p = parentOf(c), app = !c.icon && appIn(c.name); return c.icon || (app ? 'app:' + app : guessIcon(c.name) || (p ? iconOf(p) : c.id === '' ? '📦' : '✨')); };
const iconSrc = i => (isPicture(i) ? i : i.startsWith('app:') && Object.hasOwn(APPS, i.slice(4)) ? `icons/apps/${i.slice(4)}.png` : '');
const iconChip = i => (iconSrc(i) ? `<span class="chip logo" aria-hidden="true"><img src="${iconSrc(i)}" alt=""></span>` : emoji(h(i)));
const chipOf = c => iconChip(iconOf(c));
const ACC = { cash: ['💵', 'Cash'], bank: ['🏦', 'Bank'], ewallet: ['📱', 'E-wallet'], card: ['💳', 'Credit card'] };
// An account's icon (`logo`) is '' to match its name, a bank from this list,
// 'none' for the general icon, 'emoji:…', or an uploaded picture.
const BANKS = {
  maribank: ['MariBank', /mari ?bank|sea ?bank/i], gcash: ['GCash', /g-?cash/i], maya: ['Maya', /\b(pay)?maya\b/i],
  bpi: ['BPI', /\bbpi\b/i], bdo: ['BDO', /\bbdo\b/i], unionbank: ['UnionBank', /union ?bank/i], metrobank: ['Metrobank', /metro ?bank/i],
  landbank: ['Landbank', /land ?bank/i], securitybank: ['Security Bank', /security ?bank/i], rcbc: ['RCBC', /\brcbc\b/i],
  gotyme: ['GoTyme', /go ?tyme/i], pnb: ['PNB', /\bpnb\b/i], eastwest: ['EastWest', /east ?west/i], chinabank: ['Chinabank', /china ?bank/i], tonik: ['Tonik', /\btonik\b/i],
};
const CAT_EMOJI = ['🎾', '🏓', '🏀', '🏋️', '🎨', '🎮', '🎬', '🎵', '📺', '☁️', '📱', '📚', '🍜', '☕', '🛒', '🚌', '🚗', '⛽', '🏠', '💡', '🐶', '💊', '✈️', '🎁'];
const EMOJI = ['💵', '🪙', '👛', '💰', '🐷', '💳', '🏦', '📱', '🏠', '✈️', '🎓', '🚗'];
const isPicture = l => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(l || '');
const bankOf = a => (a.logo ? (BANKS[a.logo] ? a.logo : null) : a.type === 'cash' ? null : Object.keys(BANKS).find(k => BANKS[k][1].test(a.name)));
function accChip(a) {
  const b = bankOf(a), src = isPicture(a.logo) ? a.logo : b && `icons/banks/${b}.png`;
  // A bank's logo looks the same on its savings account and its card, so cards get a badge.
  const badge = a.type === 'card' ? `<i class="badge">${svg('accounts')}</i>` : '';
  if (src) return `<span class="chip logo" aria-hidden="true"><img src="${src}" alt="">${badge}</span>`;
  return emoji(a.logo?.startsWith('emoji:') ? h(a.logo.slice(6)) : ACC[a.type][0]);
}
const FREQ = { payday: 'Every payday', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const dueChip = d => (d.kind === 'debt' ? emoji('🤝') : d.kind === 'later' ? emoji('🛍️') : chipOf(catOf(byId(d.kind === 'plan' ? 'plans' : 'recurring', d.id).categoryId)));
const dueName = d => (d.kind === 'debt' ? `Pay back ${d.name}` : d.name);
const dueWhen = s => { const n = L.diffDays(today, s); return when(s) + (n > 1 && n <= 14 ? `, ${day(s)}` : ''); };
const PAY = { recurring: 'confirm', plan: 'payPlan', later: 'payLater', debt: 'payDebt' };
const PROVIDERS = ['SPayLater', 'LazPayLater', 'TikTok PayLater', 'GGives', 'Home Credit', 'BillEase', 'Atome', 'Card installment'];
// Which pay later account a plan is under, and what was bought. Older plans have
// both in the name, like "SPayLater: rice cooker".
function splitPlan(p) {
  if (p.provider != null) return [p.provider, p.name];
  const [, a, b] = /^([^:]+):\s*(\S.*)$/.exec(p.name) || [], known = a && PROVIDERS.find(x => x.toLowerCase() === a.trim().toLowerCase());
  return known ? [known, b[0].toUpperCase() + b.slice(1)] : ['', p.name];
}

const I = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  spending: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  bills: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  accounts: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 15h1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/>', x: '<path d="M7 7l10 10M17 7 7 17"/>',
  edit: '<path d="m4 20 1-4.200L16.300 4.500l3.200 3.200L8.200 19 4 20zM13.800 7l3.200 3.200"/>', down: '<path d="m7 10 5 5 5-5"/>',
  refresh: '<path d="M4 9a8.200 8.200 0 0 1 15-1.500M20 15a8.200 8.200 0 0 1-15 1.500M19.500 3.500v4.200h-4.200M4.500 20.500v-4.200h4.200"/>',
  gear: '<path d="M10.38 4.98L10.5 2.52L13.5 2.52L13.62 4.98L15.82 5.89L17.64 4.23L19.77 6.36L18.11 8.18L19.02 10.38L21.48 10.5L21.48 13.5L19.02 13.62L18.11 15.82L19.77 17.64L17.64 19.77L15.82 18.11L13.62 19.02L13.5 21.48L10.5 21.48L10.38 19.02L8.18 18.11L6.36 19.77L4.23 17.64L5.89 15.82L4.98 13.62L2.52 13.5L2.52 10.5L4.98 10.38L5.89 8.18L4.23 6.36L6.36 4.23L8.18 5.89z"/><circle cx="12" cy="12" r="3"/>', sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeoff: '<path d="M4 4l16 16M9.5 6A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.4M6 7.700A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const iconBtn = (icon, a, id, label) => `<button type="button" class="icon-btn" data-a="${a}" data-id="${h(id)}" aria-label="${h(label)}" title="${h(label)}">${svg(icon)}</button>`;

// ---------- Saving ----------
let toastTimer;
function toast(msg, undo) {
  toastEl.innerHTML = `<span>${h(msg)}</span>${undo ? '<button data-a="undo">Undo</button>' : ''}`;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), undo ? 6000 : 3000);
}
let undoJson = null;
let saving = Promise.resolve();
async function persist() {
  try { await (saving = save(JSON.stringify(state))); }
  catch { toast("Couldn't save. Free up some iPhone storage, then try again."); }
}
function commit(fn, msg) {
  const had = new Set(state.tx.map(t => t.id));
  undoJson = JSON.stringify(state);
  fn();
  L.settle(state, today);
  persist();
  render();
  // Something just added eases into the list.
  const fresh = [...view.querySelectorAll('[data-a=tx]')].filter(x => !had.has(x.dataset.id));
  if (fresh.length < 4) for (const x of fresh) move(x, [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], 320, { delay: 120, fill: 'backwards' });
  if (msg) toast(msg, true);
}
const timeFor = date => (date === L.todayStr() ? L.clock() : '');
const newTx = o => ({ id: L.uid(), created: L.stamp(), time: timeFor(o.date), ...o });

// ---------- Home ----------
const row = (a, id, chip, t, s, amt, sub, cls = '') => `<button class="row" data-a="${a}" data-id="${h(id)}">${chip}<span class="grow"><span class="t">${h(t)}</span>${s?.html ? `<span class="s tags-in">${s.html}</span>` : s ? `<span class="s">${h(s)}</span>` : ''}</span><span class="amt num ${cls}">${amt}${sub ? `<small>${h(sub)}</small>` : ''}</span></button>`;
const track = pct => `<span class="track"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>`;
const empty = (e, t, s, btn = '') => `<div class="card empty"><div class="e" aria-hidden="true">${e}</div><h3>${t}</h3><p class="muted">${s}</p>${btn}</div>`;

function home() {
  const list = accounts(), first = !list.length;
  const need = L.needsYou(state, today);
  const recent = state.tx.filter(x => x.type !== 'interest').sort(newest).slice(0, 10);
  const stale = state.tx.length > 10 && (!state.settings.lastBackup || L.diffDays(state.settings.lastBackup, today) > 30);

  return `<div class="top"><h1 class="logo">${LOGO}</h1><div>
      <button class="icon-btn" data-a="hide" aria-label="${state.settings.hide ? 'Show amounts' : 'Hide amounts'}">${svg(state.settings.hide ? 'eyeoff' : 'eye')}</button>
      <button class="icon-btn" data-a="settings" aria-label="Settings">${svg('gear')}</button></div></div>
    ${first ? empty('👋', 'Start with your accounts', 'Add where your money is: cash, MariBank, GCash, and your credit cards.', '<button class="btn" data-a="editAccount">Add an account</button>') : `
    <section class="lead"><div class="sec"><h2>Accounts</h2><button class="link" data-a="tab" data-id="accounts">See all</button></div>${homeAccounts(list)}</section>`}
    ${need.length ? `<section><div class="sec"><h2>Due now</h2></div>${needList(joinLater(need, true))}</section>` : ''}
    ${recent.length ? `<section><div class="sec"><h2>Transactions</h2><button class="link" data-a="transactions">See all</button></div>${byDay(recent)}</section>` : first ? '' : `<section>${empty('🧾', 'No transactions yet', 'Tap the plus button to log your first one.')}</section>`}
    ${stale ? `<section><div class="card pad"><p><b>Back up your data</b></p><p class="muted" style="margin:2px 0 12px">Everything is only on this phone. Save a copy to iCloud or Files.</p><button class="btn sm soft" data-a="backup">Save a backup</button></div></section>` : ''}`;
}
// Cash and banks first, then what you owe, unless that's switched off in Settings.
function homeAccounts(list) {
  const own = list.filter(isAsset);
  if (state.settings.cashOnly && own.length) return own.map(accRow).join('');
  const later = {};
  for (const p of state.plans) if (L.planInfo(state, p).left) (later[splitPlan(p)[0]] ??= []).push(p);
  return [...own, ...list.filter(a => !isAsset(a))].map(accRow).join('') + Object.entries(later).map(([by, plans]) => {
    const to = L.billEnd(state, plans, today), next = plans.map(p => L.planInfo(state, p).next).sort()[0], late = next < today;
    return row('openLater', '', emoji('🛍️'), by || 'Other pay later', `${late ? 'Overdue since' : 'Due'} ${day(next)}`, money(plans.reduce((s, p) => s + L.planDue(state, p, to) * p.amount, 0)), '', late ? 'bad' : '');
  }).join('');
}
function accRow(a) {
  const c = a.type === 'card' && L.cardInfo(state, a, today), amount = c ? c.remaining : L.balance(state, a);
  const note = !c ? '' : c.status === 'clear' ? 'Nothing due' : c.status === 'overdue' ? `Overdue since ${day(c.due)}` : `Due ${day(c.due)}`;
  return row('account', a.id, accChip(a), a.name, note, money(amount), '', amount < 0 || (c && c.status === 'overdue') ? 'bad' : '');
}
const needList = need => `<div class="card">${need.map(n => `<div class="row">${dueChip(n)}<span class="grow"><span class="t">${h(dueName(n))}${n.items > 1 ? `, ${n.items} items` : ''}</span><span class="s ${n.date < today && !n.income ? 'bad' : ''}">${n.income ? 'Expected' : 'Due'} ${when(n.date)}, ${money(n.amount)}</span></span><button class="btn sm soft" data-a="${PAY[n.kind]}" data-id="${h(n.id)}">${n.income ? 'Got it' : n.kind === 'debt' || n.kind === 'later' ? 'Pay' : 'Paid'}</button></div>`).join('')}</div>`;
// Installments on the same pay later account are paid together, so they show as
// one bill: per due date, or all in one if they're due now.
function joinLater(list, now) {
  const out = [], seen = {};
  for (const d of list) {
    const by = d.kind === 'plan' && splitPlan(byId('plans', d.id))[0];
    if (!by) { out.push(d); continue; }
    (seen[now ? by : by + d.date] ??= (out.push([]), out.at(-1))).push(d);
  }
  return out.map(x => {
    if (!Array.isArray(x)) return x;
    if (x.length === 1) return x[0];
    const by = splitPlan(byId('plans', x[0].id))[0], items = new Set(x.map(d => d.id)).size;
    return { kind: 'later', id: (now ? today : x[0].date) + by, name: by, items, date: x[0].date, amount: x.reduce((s, d) => s + d.amount, 0) };
  });
}
// Categories from most to least spent, each with its subcategories. Bars compare
// each category with the biggest.
function catList(t, p) {
  const list = L.groupCats(t.byCat, state.categories), at = id => `data-a="seeCat" data-id="${h(id)}" data-start="${p.start}" data-end="${p.end}"`;
  return `<div class="card">${list.map(({ id, sum, own, subs }) => {
    const c = catOf(id);
    return `<div class="cat"><button class="row" ${at(id)}>${chipOf(c)}<span class="grow"><span class="t">${h(c.name)}</span>${track(sum / list[0].sum * 100)}</span><span class="amt num">${money(sum)}<small>${Math.round(sum / t.spent * 100)}%</small></span></button>${subs.length ? `<div class="sublist">${subs.map(x => `<button ${at(x.id)}><span class="with">${withIcon(catOf(x.id))}</span><span class="num">${money(x.sum)}</span></button>`).join('')}${own ? `<div><span>Other</span><span class="num">${money(own)}</span></div>` : ''}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
const newest = (a, b) => L.inOrder(b, a);
const timeText = t => { const s = L.timeOf(t); return s && `${+s.slice(0, 2) % 12 || 12}:${s.slice(3)} ${+s.slice(0, 2) < 12 ? 'AM' : 'PM'}`; };
// Entries from before names existed kept their name in the note.
const nameOf = t => t.name ?? t.note ?? '', noteOf = t => (t.name == null ? '' : t.note || '');
const withIcon = c => (iconSrc(iconOf(c)) ? `${chipOf(c)}<span>${h(c.name)}</span>` : `<span>${h(`${iconOf(c)} ${c.name}`)}</span>`);
// Dropdown lists can only hold text, so logos and pictures are left out there.
const inText = c => (iconSrc(iconOf(c)) ? '' : iconOf(c) + ' ') + c.name;
// The badge leaves out the icon when it's already the big one on the row.
const catTag = (c, big) => (c ? `<span class="tag">${iconOf(c) === big ? `<span>${h(c.name)}</span>` : withIcon(c)}</span>` : '');
const accTag = a => `<span class="tag">${accChip(a)}<span>${h(accName(a))}</span></span>`;
// `date` adds the date for lists without day headings. `here` is the account whose
// page this is on, so its own badge isn't repeated on every row.
function txRow(t, { date = false, here } = {}) {
  const c = catOf(t.categoryId), acc = accOf(t.accountId), tag = a => (a.id && a.id === here ? '' : accTag(a));
  const sub = (text, tags = tag(acc)) => { const words = [date && day(t.date), text].filter(Boolean).join(', '); return { html: (words ? `<span>${h(words)}</span>` : '') + tags }; };
  if (t.type === 'expense' || t.type === 'income') {
    // Named: the main category is the big icon and the subcategory is the badge.
    const main = parentOf(c), big = (nameOf(t) && main) || c, icon = iconOf(big);
    return row('tx', t.id, chipOf(big), nameOf(t) || c.name, sub('', catTag(nameOf(t) ? c : main, icon) + tag(acc)), money(t.type === 'income' ? t.amount : -t.amount, true), timeText(t), t.type === 'income' ? 'good' : 'bad');
  }
  if (t.type === 'transfer') {
    const to = accOf(t.toAccountId);
    return row('tx', t.id, byId('accounts', t.toAccountId) ? accChip(to) : emoji('↔️'), nameOf(t) || (to.type === 'card' ? `Paid ${accName(to)}` : `To ${accName(to)}`), nameOf(t) ? sub('', `${accTag(acc)}<span>to</span>${accTag(to)}`) : sub(date ? '' : 'From', (date ? '<span>from</span>' : '') + accTag(acc)), money(t.amount), timeText(t));
  }
  if (t.type === 'debt') {
    const p = byId('debts', t.debtId), name = p?.person || 'someone';
    const label = t.role === 'start' ? (t.sign < 0 ? `Lent to ${name}` : `Borrowed from ${name}`) : (t.sign > 0 ? `${name} paid you back` : `Paid back ${name}`);
    return row('tx', t.id, emoji('🤝'), label, t.accountId ? sub('') : sub('No account', ''), money(t.sign * t.amount, true), timeText(t), t.sign > 0 ? 'good' : 'bad');
  }
  if (t.type === 'adjust') return row('tx', t.id, emoji('⚖️'), 'Balance corrected', sub(''), money(t.amount, true), timeText(t), t.amount > 0 ? 'good' : t.amount < 0 ? 'bad' : '');
  return row('account', t.accountId, emoji('🌱'), 'Daily interest', sub(t.days > 1 ? plural(t.days, 'day') : ''), money(t.amount, true), '', 'good');
}
// A heading and a card for each day.
const byDay = (list, total) => [...new Set(list.map(t => t.date))].map(d => {
  const items = list.filter(t => t.date === d), buys = items.filter(t => t.type === 'expense');
  return `<div class="dayhead"><span>${d === today ? 'Today' : d === L.addDays(today, -1) ? 'Yesterday' : fDay.format(asDate(d))}</span>${total && buys.length > 1 ? `<span class="num">${money(buys.reduce((a, t) => a + t.amount, 0))} spent</span>` : ''}</div><div class="card">${items.map(t => txRow(t)).join('')}</div>`;
}).join('');

const monthName = p => fMonth.format(asDate(p.start));

function spending() {
  const seg = `<div class="seg">${[['summary', 'Summary'], ['all', 'Transactions']].map(([k, l]) => `<button data-a="view" data-id="${k}" aria-pressed="${ui.view === k}">${l}</button>`).join('')}</div>`;
  return `<div class="top"><h1>Spending</h1></div>${seg}${ui.view === 'summary' ? summary() : transactions()}`;
}
function summary() {
  const p = L.monthPeriod(ui.anchor), t = L.totals(state, p.start, p.end);
  const cols = [];
  // Six months ending at the current one, or at the chosen one if it's older.
  let q = L.monthPeriod(today);
  const all = [q];
  while (all.length < 6 || all.at(-1).start > p.start) { q = L.monthPeriod(L.addDays(q.start, -1)); all.push(q); }
  for (const x of all.slice(-6).reverse()) cols.push({ ...x, spent: L.totals(state, x.start, x.end).spent });
  const max = Math.max(1, ...cols.map(c => c.spent));
  const left = t.income + t.interest - t.spent;
  return `<div class="period"><button class="icon-btn" data-a="shift" data-id="-1" aria-label="Earlier">${svg('left')}</button><span>${monthName(p)}</span><button class="icon-btn" data-a="shift" data-id="1" aria-label="Later" ${p.end >= today ? 'disabled' : ''}>${svg('right')}</button></div>
  <div class="card pad">
    <div class="bars">${cols.map(c => `<button data-a="pick" data-id="${c.start}" aria-pressed="${c.start === p.start}" aria-label="${monthName(c)}: ${money(c.spent)} spent"><span class="num">${c.spent ? short(c.spent) : ''}</span><i style="height:${c.spent / max * 100}px"></i><span>${fM.format(asDate(c.start))}</span></button>`).join('')}</div>
    <div class="three num"><div><span>Spent</span><b>${money(t.spent)}</b></div><div><span>Money in</span><b>${money(t.income + t.interest)}</b></div>${t.income ? `<div><span>${left < 0 ? 'Short by' : 'Left over'}</span><b class="${left < 0 ? 'bad' : ''}">${money(Math.abs(left))}</b></div>` : ''}</div>
  </div>
  <section><div class="sec"><h2>By category</h2>${iconBtn('edit', 'categories', '', 'Edit categories')}</div>${t.spent ? catList(t, p) : empty('🧺', 'Nothing spent here yet', 'Tap the plus button to log an expense.')}</section>`;
}
const TYPES = { expense: 'Expenses', income: 'Income', interest: 'Interest', transfer: 'Transfers and card payments', debt: 'Utang', adjust: 'Balance corrections' };
function transactions() {
  const f = ui.f, months = [...new Set(state.tx.map(t => t.date.slice(0, 7)))].sort().reverse();
  const spans = months.map(m => { const p = L.monthPeriod(m + '-01'); return [p.start + '|' + p.end, df({ month: 'short', year: 'numeric' }).format(asDate(p.start))]; });
  const used = new Set(state.tx.map(t => t.categoryId)), shown = c => !c.archived || used.has(c.id) || state.categories.some(x => x.parentId === c.id && used.has(x.id));
  const ofType = t => state.categories.filter(c => c.type === t && !parentOf(c) && shown(c)).flatMap(c => [[c.id, inText(c)], ...state.categories.filter(x => x.parentId === c.id && shown(x)).map(x => [x.id, `↳ ${inText(x)}`])]);
  const groups = [
    ['when', 'Month', 'Any month', [['', spans]]],
    ['cat', 'Category', 'Any category', [['Spending', ofType('expense')], ['Income', ofType('income')]]],
    ['acc', 'Account', 'Any account', [['', state.accounts.map(a => [a.id, accName(a)])]]],
    ['type', 'Type', 'Any type', [['', Object.entries(TYPES)]]],
  ];
  const opts = (k, l) => l.map(([v, n]) => `<option value="${h(v)}" ${f[k] === v ? 'selected' : ''}>${h(n)}</option>`).join('');
  const line = ([k, label, any, sets]) => `<label class="frow"><span>${label}</span><select id="by-${k}" data-by="${k}"><option value="">${any}</option>${sets.map(([t, l]) => (t ? `<optgroup label="${t}">${opts(k, l)}</optgroup>` : opts(k, l))).join('')}</select></label>`;
  const on = groups.filter(([k]) => f[k]).map(([k, , , sets]) => [k, sets.flatMap(x => x[1]).find(([v]) => v === f[k])?.[1].replace('↳ ', '') || 'Filter']);
  return `<div class="find"><label class="search-box">${svg('search')}<input type="search" id="search" aria-label="Search transactions" placeholder="Search" autocomplete="off" value="${h(ui.search)}"></label><button data-a="filters" aria-expanded="${!!ui.filters}" aria-controls="filters">${svg('sliders')}Filter</button></div>
    <div class="card" id="filters" ${ui.filters ? '' : 'hidden'}>${groups.map(line).join('')}</div>
    ${on.length && !ui.filters ? `<div class="tags">${on.map(([k, l]) => `<button data-a="unfilter" data-id="${k}" aria-label="Remove filter: ${h(l)}">${h(l)}${svg('x')}</button>`).join('')}</div>` : ''}
    <div id="list">${txList()}</div>`;
}
function txList() {
  const f = ui.f, s = ui.search.trim().toLowerCase(), on = s || Object.values(f).some(Boolean);
  const [start, end] = (f.when || '|').split('|');
  let list = state.tx.filter(t => (!start || (t.date >= start && t.date <= end)) && (!f.cat || t.categoryId === f.cat || (t.categoryId && catOf(t.categoryId).parentId === f.cat)) && (!f.acc || t.accountId === f.acc || t.toAccountId === f.acc) && (!f.type || t.type === f.type)).sort(newest);
  if (s) list = list.filter(t => [t.name, t.note, t.categoryId && catOf(t.categoryId).name, parentOf(catOf(t.categoryId))?.name, t.accountId && accName(accOf(t.accountId)), t.toAccountId && accName(accOf(t.toAccountId)), byId('debts', t.debtId)?.person, TYPES[t.type], toInput(t.amount)].some(x => x && String(x).toLowerCase().includes(s)));
  const clear = '<button class="btn soft" data-a="clearFilters">Clear filters</button>';
  if (!list.length) return `<section>${on ? empty('🔎', 'No matches', 'Try fewer filters or a different search.', clear) : empty('🧾', 'No transactions yet', 'Everything you log will show up here.')}</section>`;
  const sum = (...ty) => list.reduce((a, t) => a + (ty.includes(t.type) ? t.amount : 0), 0), spent = sum('expense'), came = sum('income', 'interest');
  const totals = on ? `<div class="card pad found"><div class="num">${spent ? `<span>Spent <b>${money(spent)}</b></span>` : ''}${came ? `<span>Money in <b>${money(came)}</b></span>` : ''}${!spent && !came ? `<span>${plural(list.length, 'transaction')}</span>` : ''}</div><button class="link" data-a="clearFilters">Clear</button></div>` : '';
  // Daily interest is one entry per account each month, on the latest day it was
  // added, so it doesn't bury everything else.
  const interest = {}, main = [];
  for (const t of list) {
    if (t.type !== 'interest') { main.push(t); continue; }
    const k = t.date.slice(0, 7) + '|' + t.accountId;
    if (!interest[k]) main.push(interest[k] = { ...t, amount: 0, days: 0 });
    interest[k].amount += t.amount; interest[k].days++;
  }
  const months = [...new Set(list.map(t => t.date.slice(0, 7)))];
  let left = ui.limit, out = totals;
  for (const m of months) {
    if (left <= 0) break;
    out += `<section><div class="sec"><h2>${fMonth.format(asDate(m + '-01'))}</h2></div>`;
    const mine = main.filter(t => t.date.startsWith(m)).slice(0, left);
    left -= mine.length;
    out += byDay(mine, true);
    out += '</section>';
  }
  if (main.length > ui.limit) out += '<button class="btn soft wide" style="margin-top:16px" data-a="more">Show older</button>';
  return out;
}

// ---------- Bills ----------
function bills() {
  const seg = [['due', 'Due soon'], ['recurring', 'Recurring'], ['later', 'Pay later'], ['utang', 'Utang']];
  // The plus adds to the tab you're on. Empty tabs have their own button instead.
  const [add, label, any] = { due: ['editRecurring', 'Add a bill', true], recurring: ['editRecurring', 'Add a subscription, bill, or income', state.recurring.length], later: ['editPlan', 'Add pay later', state.plans.length], utang: ['editDebt', 'Add utang', state.debts.length] }[ui.bills];
  return `<div class="top"><h1>Bills</h1>${any ? `<div>${iconBtn('plus', add, '', label)}</div>` : ''}</div><div class="seg">${seg.map(([k, l]) => `<button data-a="bills" data-id="${k}" aria-pressed="${ui.bills === k}">${l}</button>`).join('')}</div>${{ due, recurring, later, utang }[ui.bills]()}`;
}
function due() {
  const need = L.needsYou(state, today), week = L.addDays(today, 7);
  const list = L.upcoming(state, today, L.addDays(today, 30)).filter(d => !need.some(x => x.id === d.id && x.date === d.date));
  const item = d => row({ recurring: 'bill', plan: 'plan', later: 'payLater', debt: 'debt' }[d.kind], d.id, dueChip(d), dueName(d), `Due ${dueWhen(d.date)}`, money(d.amount), d.auto ? 'Automatic' : d.items ? plural(d.items, 'item') : d.of ? `${d.n} of ${d.of}` : '');
  const block = (title, l, none) => (l.length || none ? `<section><div class="sec"><h2>${title}</h2>${joinLater(l).length > 1 ? `<span class="num muted">${money(l.reduce((s, d) => s + d.amount, 0))}</span>` : ''}</div><div class="card">${joinLater(l).map(item).join('') || `<p class="none muted">${none}</p>`}</div></section>` : '');
  const body = need.length || list.length
    ? (need.length ? `<section><div class="sec"><h2>Due now</h2></div>${needList(joinLater(need, true))}</section>` : '') + block('Next 7 days', list.filter(d => d.date <= week), need.length ? '' : 'Nothing due this week.') + block('Later, until ' + day(L.addDays(today, 30)), list.filter(d => d.date > week))
    : `<section>${empty('🌤️', 'Nothing due', 'Bills, subscriptions, pay later, and utang due in the next 30 days show up here.')}</section>`;
  return body;
}
// Everything set up to repeat, including things due much later.
function recurring() {
  const list = state.recurring.slice().sort((a, b) => (a.next < b.next ? -1 : 1));
  if (!list.length) return `<section>${empty('🔁', 'Nothing recurring yet', 'Add things like Netflix, Meralco, rent, or your salary, and the app keeps track of when they are due.', '<button class="btn" data-a="editRecurring">Add one</button>')}</section>`;
  const isSub = r => { const c = catOf(r.categoryId); return r.type === 'expense' && (c.id === 'subs' || c.parentId === 'subs'); };
  const block = (title, l) => (l.length ? `<section><div class="sec"><h2>${title}</h2>${l.length > 1 || l[0].freq !== 'monthly' ? `<span class="muted num">about ${money(Math.round(l.reduce((s, r) => s + L.monthlyCost(r), 0) / 100) * 100)} a month</span>` : ''}</div><div class="card">${l.map(r => row('bill', r.id, chipOf(catOf(r.categoryId)), r.name, `${FREQ[r.freq]}, next ${day(r.next)}`, money(r.amount), r.auto ? 'Automatic' : 'Asks first')).join('')}</div></section>` : '');
  return block('Subscriptions', list.filter(isSub)) + block('Bills', list.filter(r => r.type === 'expense' && !isSub(r))) + block('Income', list.filter(r => r.type === 'income'));
}
function billSheet(r) {
  const income = r.type === 'income';
  show(r.name, `<div class="figure"><span class="muted ${!income && r.next < today ? 'bad' : ''}">${income ? 'Expected' : 'Due'} ${dueWhen(r.next)}</span><b class="num">${money(r.amount)}</b><span class="muted">${FREQ[r.freq]}, ${income ? 'to' : 'from'} ${h(accName(accOf(r.accountId)))}</span></div>
    ${r.auto ? `<p class="muted" style="text-align:center">You don't need to do anything. It's added to your transactions on ${day(r.next)}.</p>` : `<button type="button" class="btn wide" data-a="confirm" data-id="${h(r.id)}">${income ? 'Mark as received' : 'Mark as paid'}</button>`}`, { edit: ['editRecurring', r.id] });
}
function later() {
  if (!state.plans.length) return `<section>${empty('🧾', 'No pay later yet', 'Add what you bought on SPayLater, LazPayLater, GGives, Home Credit, Atome, or a card installment.', '<button class="btn" data-a="editPlan">Add an item</button>')}</section>`;
  const list = state.plans.map(p => ({ p, i: L.planInfo(state, p), by: splitPlan(p) })).sort((a, b) => ((a.i.next || '9') < (b.i.next || '9') ? -1 : 1));
  const open = list.filter(x => x.i.left), done = list.filter(x => !x.i.left), sum = l => l.reduce((s, x) => s + x.i.remaining, 0);
  const groups = Object.entries(open.reduce((o, x) => ((o[x.by[0]] ??= []).push(x), o), {}));
  const item = dated => ({ p, i, by }) => {
    const late = i.left && i.next < today;
    return `<button class="row" data-a="plan" data-id="${h(p.id)}">${chipOf(catOf(p.categoryId))}<span class="grow"><span class="t">${h(i.left ? by[1] : L.planName(p))}</span><span class="s">${i.left ? `${i.paid} of ${p.count} paid${dated ? `, ${late ? 'was due' : 'due'} ${day(i.next)}` : ''}` : 'Fully paid 🎉'}</span>${i.left ? track(i.paid / p.count * 100) : ''}</span><span class="amt num ${late ? 'bad' : ''}">${money(i.left ? p.amount : p.amount * p.count)}<small>${i.left ? (i.left > 1 ? 'a month' : 'last one') : 'total'}</small></span></button>`;
  };
  const group = ([by, l]) => {
    const to = L.billEnd(state, l.map(x => x.p), today), next = l[0].i.next, dated = !by || l.some(x => x.i.next !== next);
    const bill = l.reduce((s, x) => s + L.planDue(state, x.p, to) * x.p.amount, 0);
    // "Other" items are from different places, so there's no shared bill to pay.
    const head = by ? `<div class="row bill"><span class="grow"><span class="s ${next < today ? 'bad' : ''}">${next < today ? 'Was due' : 'Due'} ${dueWhen(next)}</span><b class="num">${money(bill)}</b></span><button class="btn sm" data-a="payLater" data-id="${to + h(by)}" aria-label="Pay ${h(by)}">Pay</button></div>` : '';
    const more = by ? `<button class="row add" data-a="addItem" data-id="${h(by)}">${svg('plus')}<span>Add an item</span></button>` : '';
    return `<section><div class="sec"><h2>${h(by || (groups.length > 1 ? 'Other' : 'Pay later'))}</h2>${sum(l) !== (by ? bill : l.length === 1 && l[0].p.amount) ? `<span class="muted num">${money(sum(l))} left</span>` : ''}</div><div class="card">${head}${l.map(item(dated)).join('')}${more}</div></section>`;
  };
  return groups.map(group).join('')
    + (done.length ? `<section><div class="sec"><h2>Fully paid</h2></div><div class="card">${done.map(item()).join('')}</div></section>` : '');
}
function utang() {
  if (!state.debts.length) return `<section>${empty('🤝', 'No utang on record', 'Keep track of what you owe people and what they owe you.', '<button class="btn" data-a="editDebt">Add utang</button>')}</section>`;
  const list = state.debts.map(d => ({ d, left: L.debtLeft(state, d) })).sort((a, b) => ((a.d.due || '9') < (b.d.due || '9') ? -1 : 1));
  const item = ({ d, left }) => {
    const paid = d.amount - left, open = left > 0, late = open && d.due && d.due < today;
    const sub = [open && paid ? `${money(paid)} of ${money(d.amount)} paid` : '', d.note].filter(Boolean).join(', ') || `Since ${day(d.date)}`;
    return `<button class="row" data-a="debt" data-id="${h(d.id)}">${emoji(d.dir === 'owe' ? '🫴' : '🫶')}<span class="grow"><span class="t">${h(d.person)}</span><span class="s">${h(sub)}</span>${open && paid ? track(paid / d.amount * 100) : ''}</span><span class="amt num ${late ? 'bad' : ''}">${money(open ? left : d.amount)}<small>${!open ? (d.dir === 'owe' ? 'you paid' : 'paid you') : d.due ? (late ? 'was due ' : 'due ') + day(d.due) : paid ? 'left' : ''}</small></span></button>`;
  };
  const block = (dir, title) => {
    const l = list.filter(x => x.d.dir === dir && x.left > 0);
    return l.length ? `<section><div class="sec"><h2>${title}</h2>${l.length > 1 ? `<span class="muted num">${money(l.reduce((s, x) => s + x.left, 0))} left</span>` : ''}</div><div class="card">${l.map(item).join('')}</div></section>` : '';
  };
  const done = list.filter(x => x.left <= 0);
  return block('owe', 'You owe') + block('owed', 'They owe you') + (done.length ? `<section><div class="sec"><h2>Settled</h2></div><div class="card">${done.map(item).join('')}</div></section>` : '');
}

// ---------- Accounts ----------
const estInterest = a => L.dailyInterest(L.balance(state, a), a.interest.rates.at(-1));
function accountsView() {
  const list = accounts();
  const add = '<button class="btn wide" data-a="editAccount">Add an account</button>';
  if (!list.length) return `<div class="top"><h1>Accounts</h1></div>${empty('🏦', 'No accounts yet', 'Add cash, MariBank, GCash, and your credit cards.', add)}`;
  const own = list.filter(isAsset), cards = list.filter(a => a.type === 'card');
  const have = own.reduce((s, a) => s + L.balance(state, a), 0);
  const owe = cards.reduce((s, a) => s + Math.max(0, -L.balance(state, a)), 0) + state.plans.reduce((s, p) => s + L.planInfo(state, p).remaining, 0) + state.debts.reduce((s, d) => s + (d.dir === 'owe' ? Math.max(0, L.debtLeft(state, d)) : 0), 0);
  const cardBox = a => {
    const c = L.cardInfo(state, a, today);
    return `<div class="card" style="margin-bottom:10px">${row('account', a.id, accChip(a), a.name, c.status === 'clear' ? `Nothing due, next statement ${day(c.nextStatement)}` : c.status === 'overdue' ? `Overdue since ${day(c.due)}` : `Due ${day(c.due)}${L.diffDays(today, c.due) <= 14 ? ` (${when(c.due)})` : ''}`, money(c.remaining), 'to pay', c.status === 'overdue' ? 'bad' : '')}
      <div class="row"><span class="grow s num">${money(c.unbilled)} not yet billed. Next statement ${day(c.nextStatement)}.</span>${c.owed > 0 ? `<button class="btn sm soft" data-a="payCard" data-id="${h(a.id)}">Pay</button>` : ''}</div></div>`;
  };
  return `<div class="top"><h1>Accounts</h1><div>${iconBtn('plus', 'editAccount', '', 'Add an account')}</div></div>
    <div class="card pad facts num"><div><span class="muted">You have</span><br><b style="font-size:22px">${money(have)}</b></div><div><span class="muted">You owe</span><br><b style="font-size:22px">${money(owe)}</b></div></div>
    ${own.length ? `<section><div class="sec"><h2>Cash and banks</h2></div><div class="card">${own.map(a => row('account', a.id, accChip(a), a.name, '', money(L.balance(state, a)), '', L.balance(state, a) < 0 ? 'bad' : '')).join('')}</div></section>` : ''}
    ${cards.length ? `<section><div class="sec"><h2>Credit cards</h2></div>${cards.map(cardBox).join('')}</section>` : ''}`;
}

// ---------- Render ----------
function render() {
  view.innerHTML = { home, spending, bills, accounts: accountsView, settings, categories }[ui.tab]();
  const at = ['settings', 'categories'].includes(ui.tab) ? 'home' : ui.tab;
  const b = (k, l) => `<button data-a="tab" data-id="${k}" ${at === k ? 'aria-current="page"' : ''}>${svg(k)}${l}</button>`;
  $('#nav').innerHTML = `<div>${b('home', 'Home')}${b('spending', 'Spending')}<button class="add" data-a="add" aria-label="Add expense, income, or transfer">${svg('plus')}</button>${b('bills', 'Bills')}${b('accounts', 'Accounts')}</div>`;
}
// Going into Settings slides in from the right, and back from the left.
const DEPTH = { settings: 1, categories: 2 };
let entering;
function go(tab) {
  const d = Math.sign((DEPTH[tab] || 0) - (DEPTH[ui.tab] || 0));
  ui.tab = tab; render(); scrollTo(0, 0);
  move(view, [{ opacity: 0, transform: d ? `translateX(${d * 28}px)` : 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 220);
  document.body.classList.add('enter');
  clearTimeout(entering); entering = setTimeout(() => document.body.classList.remove('enter'), 600);
}

// ---------- Sheets ----------
function show(title, body, { save, edit } = {}) {
  const other = sheet.open && $('#sheet-title')?.textContent !== title;
  sheet.innerHTML = `<form novalidate><div class="sheet-top">${save ? '<button type="button" class="link" data-a="close">Cancel</button>' : iconBtn('x', 'close', '', 'Close')}<h2 id="sheet-title" tabindex="-1" autofocus>${h(title)}</h2>${save ? `<button class="btn sm">${save}</button>` : edit ? iconBtn('edit', ...edit, 'Edit') : '<span></span>'}</div><div class="body">${body}</div></form>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  if (other) move(sheet.querySelector('.body'), [{ opacity: 0 }, { opacity: 1 }], 180);
}
// Closes at once, so whatever comes next isn't held up, while what was in the
// drawer slides away in a stand-in.
function close() {
  if (!sheet.open) return;
  const box = sheet.getBoundingClientRect(), top = sheet.scrollTop, form = sheet.firstElementChild;
  sheet.close();
  if (calm.matches || !form) return;
  const ghost = Object.assign(document.createElement('div'), { className: 'leaving', inert: true }), panel = document.createElement('div');
  ghost.setAttribute('aria-hidden', 'true');
  panel.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px;height:${box.height}px`;
  panel.append(form); ghost.append(panel); document.body.append(ghost);
  panel.scrollTop = top;
  move(ghost, [{ backgroundColor: 'rgb(0 0 0 / .55)' }, { backgroundColor: 'rgb(0 0 0 / 0)' }], 200, { fill: 'forwards' });
  move(panel, [{ transform: 'none' }, { transform: `translateY(${innerHeight - box.top}px)` }], 200, { easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  setTimeout(() => ghost.remove(), 200);
}
sheet.addEventListener('cancel', e => { if (e.target === sheet) { e.preventDefault(); close(); } });
// Drawers sit at the bottom, so they move up when the keyboard opens.
const vv = window.visualViewport;
function lift() {
  const open = vv.scale < 1.01 && innerHeight - vv.height > 80;
  sheet.style.marginBottom = open ? Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px' : '';
  sheet.style.maxHeight = open ? vv.height - 12 + 'px' : '';
}
vv?.addEventListener('resize', lift); vv?.addEventListener('scroll', lift);

let form = null;
const opt = list => list.map(a => [a.id, accName(a), accChip(a)]);
// Accounts are pills everywhere, unless there are too many to show at once.
const accType = list => (list.length > 6 ? 'select' : 'pills');
function fieldHtml(f, v) {
  const val = v[f.k] ?? '', id = 'f-' + f.k, radios = (cls, inner) => `<fieldset class="field pick" data-f="${f.k}"><legend class="${f.quiet ? 'vh' : ''}">${f.label}</legend><div class="${cls}">${f.opts.map(([k, l, e]) => `<label><input type="radio" name="${f.k}" value="${h(k)}" ${String(val) === String(k) ? 'checked' : ''}>${inner(l, e)}</label>`).join('')}</div>`;
  const tail = `${f.hint ? `<p class="hint">${f.hint}</p>` : ''}<p class="err" id="${id}-e" role="alert"></p>`;
  if (f.type === 'seg' || f.type === 'pills') return radios(f.type, (l, e) => (e || '') + h(l)) + tail + '</fieldset>';
  if (f.type === 'checks') return `<fieldset class="field" data-f="${f.k}"><legend>${f.label}</legend><div class="card">${f.opts.map(o => `<label class="row check">${o.chip}<span class="grow"><span class="t">${h(o.t)}</span><span class="s">${h(o.s)}</span></span><span class="amt num">${money(o.amount)}</span><input type="checkbox" name="${f.k}:${h(o.id)}" checked></label>`).join('')}</div>${tail}</fieldset>`;
  if (f.type === 'cats') return catField(f, val);
  if (f.type === 'icon') return iconField(f, val);
  if (f.type === 'html') return `<div class="field" data-f="${f.k}">${f.html}</div>`;
  const input = f.type === 'select'
    ? `<select id="${id}" name="${f.k}">${f.opts.map(([k, l]) => `<option value="${h(k)}" ${String(val) === String(k) ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>`
    : `<input id="${id}" name="${f.k}" value="${h(f.type === 'money' ? toInput(v[f.k]) : val)}" placeholder="${h(f.ph ?? (f.type === 'money' ? '0.00' : ''))}" autocomplete="off" aria-describedby="${id}-e" ${f.type === 'time' ? 'type="time"' : f.type === 'date' ? `type="date" ${f.max ? `max="${f.max}"` : ''}` : f.type === 'money' ? 'type="text" inputmode="decimal"' : f.type === 'num' ? 'type="text" inputmode="numeric"' : f.type === 'dec' ? 'type="text" inputmode="decimal"' : 'type="text" maxlength="${f.len || 80}"'}>`;
  return `<div class="field" data-f="${f.k}"><label for="${id}" class="${f.quiet ? 'vh' : ''}">${f.label}</label>${f.big ? `<div><label class="money-box"><span aria-hidden="true">₱</span>${input}</label></div>` : input}${tail}</div>`;
}
function iconField(f, val) {
  const pick = (id, label, inner) => `<button type="button" data-a="icon" data-id="${id}" aria-label="${label}">${inner}</button>`;
  const cat = f.k === 'icon', logo = src => `<span class="chip logo"><img src="${src}" alt=""></span>`;
  return `<div class="field" data-f="${f.k}"><input type="hidden" id="f-${f.k}" name="${f.k}" value="${h(val)}">
    <button type="button" class="card row" id="icon-open" data-a="iconOpen" aria-expanded="false" aria-controls="icon-panel"><span id="icon-now"></span><span class="grow"><span class="t">Icon</span><span class="s" id="icon-note"></span></span>${svg('down')}</button>
    <div class="card pad" id="icon-panel" hidden>
      <button type="button" class="btn soft wide" data-a="iconUpload">Upload an image</button><input type="file" id="icon-file" accept="image/*" hidden>
      ${cat ? `<h3>Emoji</h3><input id="icon-emoji" aria-label="Type any emoji" placeholder="Type any emoji" autocomplete="off"><div class="icons">${CAT_EMOJI.map(e => pick(e, e, emoji(e))).join('')}</div>
      <h3>Apps</h3><div class="icons">${Object.entries(APPS).map(([k, a]) => pick('app:' + k, h(a[0]), logo(`icons/apps/${k}.png`))).join('')}</div>`
    : `<h3>Banks</h3><div class="icons">${Object.entries(BANKS).map(([k, b]) => pick(k, b[0], logo(`icons/banks/${k}.png`))).join('')}</div>
      <h3>Icons</h3><div class="icons">${EMOJI.map(e => pick('emoji:' + e, e, emoji(e))).join('')}</div>`}
      <button type="button" class="link" data-a="icon" data-id="">Match the ${cat ? '' : 'account '}name</button>
    </div><p class="err" id="f-${f.k}-e" role="alert"></p></div>`;
}
const iconEl = () => $('#f-logo') || $('#f-icon');
function refreshIcon() {
  const el = iconEl(); if (!el) return;
  const v = { ...form.v, ...raw() }, i = el.value;
  if (el.id === 'f-icon') {
    const [name, own] = splitIcon(names(v.name || '')[0] || ''), shown = iconOf({ id: 'new', name, icon: i || own, parentId: v.parentId });
    $('#icon-now').innerHTML = iconChip(shown);
    $('#icon-note').textContent = isPicture(i) ? 'Your image' : i.startsWith('app:') ? APPS[i.slice(4)]?.[0] || '' : i ? 'Chosen by you' : 'Matched from the name';
  } else {
    $('#icon-now').innerHTML = accChip({ name: v.name || '', type: v.type, logo: i });
    $('#icon-note').textContent = isPicture(i) ? 'Your image' : BANKS[i]?.[0] || (i ? 'Chosen by you' : 'Matched from the name');
  }
  for (const b of sheet.querySelectorAll('[data-a=icon]')) b.setAttribute('aria-pressed', b.dataset.id === i);
}
function setIcon(icon) {
  const el = iconEl(), name = $('#f-name');
  if (!el) return; // the drawer was closed while a picture was still loading
  el.value = icon; $(`#${el.id}-e`).textContent = '';
  // Picking an app first fills in its name too.
  if (el.id === 'f-icon' && icon.startsWith('app:') && !name.value.trim()) name.value = APPS[icon.slice(4)][0];
  openIcons(false); refreshIcon();
  $('#icon-open').focus();
}
// The phone's own emoji keyboard: the last emoji typed becomes the icon.
function typeEmoji(el) {
  const e = [...new Intl.Segmenter().segment(el.value.trim())].at(-1)?.segment || '';
  if (!e) return;
  const ok = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(e);
  $('#f-icon-e').textContent = ok ? '' : 'Use the emoji key on your keyboard.';
  if (ok) { el.value = ''; setIcon(e); }
}
function openIcons(on) { $('#icon-panel').hidden = !on; $('#icon-open').setAttribute('aria-expanded', on); }
// Shrinks any picture to a small square, so it saves quickly and fits in backups.
async function uploadIcon(file) {
  try {
    const img = await createImageBitmap(file), n = 180, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d');
    // Near-square pictures fill the icon. Wide or tall logos are fitted whole, on white.
    const ratio = Math.max(img.width, img.height) / Math.min(img.width, img.height), fill = ratio <= 1.5;
    const k = fill ? n / Math.min(img.width, img.height) : (n - 16) / Math.max(img.width, img.height), w = img.width * k, t = img.height * k;
    g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (n - w) / 2, (n - t) / 2, w, t);
    const png = c.toDataURL('image/png');
    setIcon(png.length < 40000 ? png : c.toDataURL('image/jpeg', 0.88));
  } catch { if (iconEl()) $(`#${iconEl().id}-e`).textContent = "That image couldn't be opened. Try a JPG or PNG, or a screenshot of it."; }
}
// Category picker: a grid that folds into one row once a category is chosen, with
// its subcategories below. Tapping a chosen subcategory again clears it.
// New ones can be added right here, without losing what's typed in the form.
const adder = (id, k, sub) => `<div class="adder" id="${id}" hidden><input class="em" placeholder="🙂" aria-label="Emoji, optional" autocomplete="off"><input class="nm" maxlength="40" placeholder="${sub ? 'Subcategory name' : 'Category name'}" aria-label="${sub ? 'Subcategory name' : 'Category name'}" autocomplete="off"><button type="button" class="btn sm" data-a="saveCat" data-k="${k}" data-sub="${sub ? 1 : ''}">Add</button></div>`;
function catField(f, val) {
  const cur = byId('categories', val), top = parentOf(cur) || cur, list = cats(f.cat);
  if (top?.archived) list.push(top);
  return `<fieldset class="field pick" data-f="${f.k}"><legend>Category</legend><div class="card">
    <div class="cat-grid" ${top ? 'hidden' : ''}><div class="cats">${list.map(c => `<label><input type="radio" name="${f.k}" value="${h(c.id)}" ${c === top ? 'checked' : ''}>${chipOf(c)}<span>${h(c.name)}</span></label>`).join('')}<button type="button" data-a="openAdder" data-id="add-${f.k}"><span class="chip">${svg('plus')}</span><span>New</span></button></div>${adder('add-' + f.k, f.k)}</div>
    <div class="cat-now" ${top ? '' : 'hidden'}></div></div><p class="err" id="f-${f.k}-e" role="alert"></p></fieldset>`;
}
function refreshSubs(f) {
  const box = sheet.querySelector(`[data-f="${f.k}"] .cat-now`), c = byId('categories', raw()[f.k]);
  if (!c || box.dataset.top === c.id) return;
  box.dataset.top = c.id;
  const val = form.v[f.k], subs = subsOf(c.id), cur = byId('categories', val);
  if (cur?.archived && cur.parentId === c.id) subs.push(cur);
  box.innerHTML = `<button type="button" class="row" data-a="openCats" data-id="${f.k}" aria-label="Category: ${h(c.name)}. Change">${chipOf(c)}<span class="grow"><span class="t">${h(c.name)}</span></span>${svg('down')}</button>
    <div class="cat-subs"><div class="pills" role="group" aria-label="${h(c.name)} subcategory, optional">${subs.map(x => `<label><input type="checkbox" name="${f.k}Sub" value="${h(x.id)}" ${x.id === val ? 'checked' : ''}>${withIcon(x)}</label>`).join('')}<button type="button" data-a="openAdder" data-id="addsub-${f.k}">+ ${subs.length ? 'New' : 'Add subcategory'}</button></div>${adder('addsub-' + f.k, f.k, true)}</div>`;
}
function openCats(k, on) {
  const box = sheet.querySelector(`[data-f="${k}"]`);
  box.querySelector('.cat-grid').hidden = !on; box.querySelector('.cat-now').hidden = on;
  (on ? box.querySelector('.cats :checked') : box.querySelector('.cat-now button'))?.focus({ preventScroll: true });
}
function openAdder(id) {
  const box = $('#' + id); box.hidden = !box.hidden;
  if (!box.hidden) box.querySelector('.nm').focus();
}
const oneEmoji = s => [...new Intl.Segmenter().segment(s.trim())][0]?.segment || '';
// Adds a category, or returns the one that already has that name.
function addCategory(type, name, icon, parentId) {
  const same = state.categories.find(c => c.type === type && !c.archived && (c.parentId || '') === (parentId || '') && c.name.toLowerCase() === name.toLowerCase());
  if (same) return same;
  const c = { id: L.uid(), type, name, icon, ...(parentId ? { parentId } : {}) };
  state.categories.push(c);
  return c;
}
function saveCat(k, sub) {
  const box = $((sub ? '#addsub-' : '#add-') + k), f = form.flat.find(x => x.k === k), name = box.querySelector('.nm').value.trim();
  if (!name) return box.querySelector('.nm').focus();
  form.v[k] = addCategory(f.cat, name, oneEmoji(box.querySelector('.em').value), sub && raw()[k]).id;
  undoJson = null; persist();
  sheet.querySelector(`[data-f="${k}"]`).outerHTML = catField(f, form.v[k]);
  refreshForm();
}

function openForm(o) {
  form = o;
  const body = o.fields.map(f => (Array.isArray(f) ? `<div class="two">${f.map(x => fieldHtml(x, o.v)).join('')}</div>` : fieldHtml(f, o.v))).join('');
  show(o.title, body + (o.danger ? `<button type="button" class="btn danger wide" data-a="danger">${o.danger.label}</button>` : ''), { save: 'Save' });
  form.flat = o.fields.flat();
  refreshForm();
  if (o.focus) $('#f-' + o.focus)?.focus();
}
const raw = () => Object.fromEntries(new FormData(sheet.querySelector('form')));
function refreshForm() {
  const v = raw();
  for (const f of form.flat) if (f.when) sheet.querySelector(`[data-f="${f.k}"]`).hidden = !f.when(v);
  for (const f of form.flat) if (f.type === 'cats') refreshSubs(f);
  for (const el of sheet.querySelectorAll('.money-box input')) el.style.width = Math.max(1, [...el.value].reduce((n, x) => n + (/[.,]/.test(x) ? .5 : 1), 0)) + .1 + 'ch';
  refreshIcon();
  form.refresh?.(v);
}
function submitForm() {
  // A new category that was typed but not added yet still counts.
  for (const b of sheet.querySelectorAll('.adder:not([hidden])')) {
    const d = b.querySelector('button').dataset;
    if (b.isConnected && !b.closest('fieldset').hidden && b.querySelector('.nm').value.trim()) saveCat(d.k, d.sub);
  }
  const r = raw(), v = {}, errs = {};
  for (const f of form.flat) {
    if (f.type === 'html') continue;
    const hidden = f.when && !f.when(r), s = ((f.type === 'cats' && r[f.k + 'Sub']) || r[f.k] || '').trim();
    if (hidden) { v[f.k] = null; continue; }
    v[f.k] = s;
    if (f.type === 'checks') {
      v[f.k] = f.opts.map(o => o.id).filter(id => r[`${f.k}:${id}`]);
      if (!v[f.k].length) errs[f.k] = 'Choose at least one.';
    } else if (f.type === 'money') {
      v[f.k] = s === '' ? null : L.parseMoney(s);
      if (s !== '' && v[f.k] === null) errs[f.k] = 'Use numbers only, like 1250.50.';
      else if (v[f.k] < 0 && !f.neg) errs[f.k] = "This can't be negative.";
      else if (Math.abs(v[f.k]) > 1e13) errs[f.k] = 'That amount is too large.';
      else if (f.req && !v[f.k]) errs[f.k] = 'Enter an amount.';
      else if (v[f.k] === null && f.need) errs[f.k] = 'Enter an amount. 0 is fine.';
    } else if (f.type === 'num' || f.type === 'dec') {
      const ok = f.type === 'num' ? /^\d+$/.test(s) : /^\d+(\.\d+)?$/.test(s);
      if (!ok || +s < f.min || +s > f.max) errs[f.k] = `Enter a number from ${f.min} to ${f.max}.`;
      v[f.k] = +s;
    } else if (f.type === 'date') {
      if (!s && !f.optional) errs[f.k] = 'Pick a date.';
      else if (s && f.max && s > f.max) errs[f.k] = "This can't be in the future.";
      if (!s) v[f.k] = null;
    } else if (!s && !f.optional) errs[f.k] = f.type === 'text' ? 'Enter a name.' : 'Choose one.';
  }
  Object.assign(errs, Object.keys(errs).length ? {} : form.check?.(v));
  for (const f of form.flat) {
    const e = $(`#f-${f.k}-e`); if (!e) continue;
    e.textContent = errs[f.k] || '';
    $('#f-' + f.k)?.setAttribute('aria-invalid', !!errs[f.k]);
  }
  const bad = form.flat.find(f => errs[f.k]);
  if (bad) {
    const box = sheet.querySelector(`[data-f="${bad.k}"]`);
    box.scrollIntoView({ block: 'center' });
    box.querySelector('input,select')?.focus({ preventScroll: true });
    return;
  }
  const f = form;
  close();
  f.save(v);
}

// Add or edit an expense, income, or transfer.
function txForm(t = {}, preset = {}) {
  if (!accounts().length) { accountForm(); return toast('Add an account first.'); }
  const edit = !!t.id;
  const keep = id => a => !a.archived || a.id === id;
  const all = state.accounts.filter(keep(t.accountId)), from = all.filter(isAsset), to = state.accounts.filter(keep(t.toAccountId));
  const last = all.some(a => a.id === state.settings.lastAccount) ? state.settings.lastAccount : all[0].id;
  const fee = edit && state.tx.find(x => x.feeOf === t.id);
  const v = { kind: 'expense', date: today, time: L.clock(), accountId: last, inAccount: from[0]?.id, fromId: from[0]?.id, toId: to.find(a => a.id !== from[0]?.id)?.id, count: 3, first: L.addMonths(today, 1), provider: PROVIDERS.find(x => !state.plans.some(p => splitPlan(p)[0] === x)) || '', ...preset };
  if (edit) Object.assign(v, { kind: t.type, amount: t.amount, date: t.date, time: L.timeOf(t), name: nameOf(t), note: noteOf(t), accountId: t.accountId, inAccount: t.accountId, fromId: t.accountId, toId: t.toAccountId, cat: t.categoryId, catIn: t.categoryId, fee: fee?.amount });
  let timeSet = edit, eachSet = false;
  // Pay later accounts sit next to the real ones; the value is "later:" and the name.
  const buy = !edit && !preset.lock, mine = [...new Set(state.plans.map(x => splitPlan(x)[0]).filter(Boolean))], others = PROVIDERS.filter(x => !mine.includes(x));
  const laters = buy ? [...mine.map(x => ['later:' + x, x, emoji('🛍️')]), ['later:', mine.length ? 'Other pay later' : 'Pay later', emoji('🧾')]] : [];
  const isLater = r => is('expense')(r) && !!r.accountId?.startsWith('later:'), isNew = r => isLater(r) && r.accountId === 'later:';
  const laterName = r => (r.accountId === 'later:' ? r.provider || r.other?.trim() || '' : r.accountId.slice(6));
  const real = f => r => !isLater(r) && (!f || f(r));
  const is = k => r => (r.kind || v.kind) === k;
  const kinds = [['expense', 'Expense'], ['income', 'Income'], ...(from.length && state.accounts.length > 1 ? [['transfer', 'Transfer']] : [])];
  const accField = (k, label, list, w) => ({ k, label, type: accType(list), opts: [...opt(list), ...(k === 'accountId' ? laters : [])], when: w });
  openForm({
    title: preset.title || (edit ? 'Edit' : 'Add'), v, focus: edit ? null : preset.lock ? 'amount' : 'name',
    fields: [
      ...(preset.lock ? [] : [{ k: 'kind', label: 'Type', type: 'seg', opts: kinds, quiet: true }]),
      { k: 'name', label: 'Name (optional)', type: 'text', optional: true, ph: 'Jollibee, Grab, Shopee…' },
      { k: 'amount', label: 'Amount in pesos', type: 'money', req: true, big: true, ph: '0', quiet: true },
      { k: 'cat', label: 'Category', type: 'cats', cat: 'expense', when: is('expense') },
      { k: 'catIn', label: 'Category', type: 'cats', cat: 'income', when: is('income') },
      accField('accountId', 'Paid with', all, is('expense')),
      ...(buy ? [
        { k: 'provider', label: 'Which one?', type: 'select', optional: true, opts: [...others.map(x => [x, x]), ['', 'Other']], when: isNew },
        { k: 'other', label: 'Its name (optional)', type: 'text', optional: true, ph: 'Tita’s store', when: x => isNew(x) && !x.provider },
        [{ k: 'count', label: 'How many payments', type: 'num', min: 1, max: 120, when: isLater }, { k: 'each', label: 'Each payment', type: 'money', req: true, when: isLater }],
        { k: 'first', label: 'First due date', type: 'date', when: isLater, hint: 'If there is interest, change "Each payment" to the amount your app shows. It counts as spending as you pay it.' },
      ] : []),
      accField('inAccount', 'Goes to', all, is('income')),
      accField('fromId', 'From', from, is('transfer')),
      accField('toId', 'To', to, is('transfer')),
      { k: 'fee', label: 'Transfer fee, if any', type: 'money', when: is('transfer') },
      [{ k: 'date', label: 'Date', type: 'date', max: today, when: real() }, { k: 'time', label: 'Time (optional)', type: 'time', optional: true, when: real() }],
      { k: 'note', label: 'Note (optional)', type: 'text', optional: true, ph: 'Anything to remember', when: real() },
    ],
    // Logging something for another day: leave the time blank unless it's typed in.
    onInput: (name, val, set) => {
      if (name === 'time') timeSet = true;
      if (name === 'date' && !timeSet) set('time', timeFor(val));
      const x = raw();
      if (!isLater(x)) return;
      if (name === 'accountId' || name === 'provider') set('first', laterStart(laterName(x)).first);
      if (name === 'each') eachSet = !!val;
      const total = L.parseMoney(x.amount || ''), n = +x.count;
      if (!eachSet && name !== 'each') set('each', total > 0 && n >= 1 ? toInput(Math.round(total / n)) : '');
    },
    check: r => ((r.kind || v.kind) === 'transfer' && r.fromId === r.toId ? { toId: 'Choose a different account.' } : r.date === L.todayStr() && r.time > L.clock() ? { time: "This can't be in the future." } : {}),
    danger: edit && { label: 'Delete', run: () => removeTx(t) },
    save: r => {
      const kind = r.kind || v.kind;
      if (isLater(r)) {
        const by = laterName(r), n = { id: L.uid(), provider: by, name: r.name || catOf(r.cat).name, amount: r.each, count: r.count, paidBefore: 0, first: r.first, day: +r.first.slice(8), auto: false, accountId: laterStart(by).accountId, categoryId: r.cat };
        ui.bills = 'later'; ui.tab = 'bills';
        commit(() => state.plans.push(n), `Added to ${by || 'pay later'}. First payment ${day(r.first)}.`);
        return scrollTo(0, 0);
      }
      const base = kind === 'expense' ? { accountId: r.accountId, categoryId: r.cat } : kind === 'income' ? { accountId: r.inAccount, categoryId: r.catIn } : { accountId: r.fromId, toAccountId: r.toId };
      commit(() => {
        const n = newTx({ type: kind, amount: r.amount, date: r.date, time: r.time, name: r.name || '', note: r.note || '', ...base });
        if (edit) {
          n.id = t.id;
          if (t.date === r.date) n.created = t.created;
          for (const k of ['recurringId', 'planId', 'times', 'feeOf']) if (t[k] && kind === 'expense') n[k] = t[k];
          state.tx = state.tx.filter(x => x.id !== t.id && x.feeOf !== t.id);
        }
        state.tx.push(n);
        if (r.fee) state.tx.push(newTx({ type: 'expense', amount: r.fee, date: r.date, time: r.time, accountId: r.fromId, categoryId: 'fees', name: 'Transfer fee', feeOf: n.id }));
        if (kind === 'expense') state.settings.lastAccount = r.accountId;
      }, edit ? 'Changes saved' : kind === 'transfer' ? (accOf(r.toId).type === 'card' ? 'Card payment saved' : 'Transfer saved') : `${kind === 'income' ? 'Income' : 'Expense'} saved`);
    },
  });
}
function removeTx(t) {
  close();
  const plan = t.planId && byId('plans', t.planId);
  commit(() => {
    state.tx = state.tx.filter(x => x.id !== t.id && x.feeOf !== t.id);
    if (plan) plan.auto = false; // otherwise it would log itself again right away
  }, plan ? 'Deleted. This plan will now ask first.' : 'Deleted');
}

const dayField = (k, label) => ({ k, label, type: 'num', min: 1, max: 31, ph: '1–31' });
const MARI = { rate: 3.25, limit: 100000000, rateAbove: 3.75, tax: 20 };
function accountForm(a) {
  const r = a?.interest?.rates.at(-1) || MARI;
  const v = a ? { name: a.name, type: a.type, now: a.type === 'card' ? -L.balance(state, a) : L.balance(state, a), logo: a.logo || '', limit: a.limit, statementDay: a.statementDay, dueDay: a.dueDay, earn: a.interest?.on ? 'yes' : 'no', rate: r.rate, tier: r.limit, rateAbove: r.rateAbove, tax: r.tax }
    : { type: 'bank', earn: 'no', rate: r.rate, tier: r.limit, rateAbove: r.rateAbove, tax: r.tax };
  const touched = {}, own = accounts(isAsset);
  // With only one account there's nothing to choose, so it's picked already.
  v.payFrom = (a && payFrom(a)?.id) || (own.length === 1 ? own[0].id : '');
  const card = x => (x.type || v.type) === 'card', saves = x => ['bank', 'ewallet'].includes(x.type || v.type), earns = x => saves(x) && x.earn === 'yes';
  openForm({
    title: a ? 'Edit account' : 'Add account', v,
    fields: [
      ...(a ? [] : [{ k: 'type', label: 'Type', type: 'seg', opts: Object.entries(ACC).map(([k, x]) => [k, k === 'card' ? 'Card' : x[1]]) }]),
      { k: 'name', label: 'Name', type: 'text', ph: 'MariBank, GCash, BPI card' },
      ...(a ? [{ k: 'now', label: a.type === 'card' ? 'Total owed right now' : 'Balance right now', type: 'money', need: true, neg: true }] : []),
      { k: 'logo', type: 'icon', optional: true },
      ...(a ? [] : [{ k: 'opening', label: 'Balance right now', type: 'money', need: true, neg: true, when: x => !card(x), hint: "Expenses you log from before today won't change it." }]),
      [{ ...dayField('statementDay', 'Statement day'), when: card }, { ...dayField('dueDay', 'Due day'), when: card }],
      ...(own.length ? [{ k: 'payFrom', label: 'Pay this card from', type: accType(own), optional: !!a, opts: [...(own.length > 6 ? [['', 'Choose an account']] : []), ...opt(own)], when: card, hint: 'Picked for you when you pay. You can change it each time.' }] : []),
      ...(a ? [] : [{ k: 'openDue', label: 'Left to pay on your last statement', type: 'money', need: true, when: card, hint: "Enter 0 if you've paid it." },
        { k: 'openUnbilled', label: 'New purchases since that statement', type: 'money', need: true, when: card, hint: "Your bank's app may call this unbilled or outstanding." }]),
      { k: 'limit', label: 'Credit limit (optional)', type: 'money', when: card },
      { k: 'earn', label: 'Add daily interest automatically', type: 'seg', opts: [['no', 'No'], ['yes', 'Yes']], when: saves },
      [{ k: 'rate', label: 'Interest per year, %', type: 'dec', min: 0, max: 100, when: earns }, { k: 'tax', label: 'Tax on interest, %', type: 'dec', min: 0, max: 100, when: earns }],
      [{ k: 'tier', label: 'Up to this balance', type: 'money', req: true, when: earns }, { k: 'rateAbove', label: 'Rate above that, %', type: 'dec', min: 0, max: 100, when: earns }],
      { k: 'n', type: 'html', when: earns, html: `<p class="hint">${a ? 'A new rate applies from today. Past interest stays the same.' : "Filled in with MariBank's published rates. Check your bank's app, because rates change."}</p>` },
    ],
    // Typing a known name fills in the type and interest, until you set them yourself.
    onInput: (name, val, set) => {
      if (name === 'type' || name === 'earn') touched[name] = true;
      if (name !== 'name' || a) return;
      if (!touched.type) set('type', /^\s*cash\s*$/i.test(val) ? 'cash' : /g-?cash|\bmaya\b/i.test(val) ? 'ewallet' : 'bank');
      if (!touched.earn) set('earn', BANKS.maribank[1].test(val) ? 'yes' : 'no');
    },
    check: x => (card(x) && x.statementDay === x.dueDay ? { dueDay: 'This should differ from the statement day.' } : {}),
    danger: a && { label: 'Remove account', run: () => removeAccount(a) },
    save: x => commit(() => {
      const type = x.type || v.type;
      const n = a || { id: L.uid(), type, openDate: today, opening: x.opening || 0 };
      n.name = x.name;
      n.logo = x.logo || '';
      if (type === 'card') {
        Object.assign(n, { statementDay: x.statementDay, dueDay: x.dueDay, limit: x.limit });
        if (x.payFrom) n.payFrom = x.payFrom;
        if (!a) Object.assign(n, { openDue: x.openDue, openUnbilled: x.openUnbilled, unbilledDate: L.lastStatement(x.statementDay, today) === today ? L.addDays(today, 1) : today });
      } else if (earns(x)) {
        const nr = { from: a ? today : L.addDays(today, 1), rate: x.rate, limit: x.tier, rateAbove: x.rateAbove, tax: x.tax };
        if (!n.interest?.on) n.interest = { on: true, start: L.addDays(today, 1), rates: [nr] };
        else if (['rate', 'limit', 'rateAbove', 'tax'].some(k => nr[k] !== r[k])) n.interest.rates = [...n.interest.rates.filter(q => q.from < nr.from), nr];
      } else if (n.interest) n.interest.on = false;
      if (!a) state.accounts.push(n);
      else if (x.now !== v.now) correctBalance(a, x.now, type === 'card' && L.cardInfo(state, a, today).statement === today);
    }, a ? 'Changes saved' : `${x.name} added`),
  });
}
function removeAccount(a) {
  const used = [...state.recurring, ...state.plans.filter(p => L.planInfo(state, p).left)].filter(x => x.accountId === a.id);
  if (used.length) return show("Can't remove yet", `<p>${h(a.name)} is still used by ${h(used.map(x => x.name).join(', '))}. Move ${used.length === 1 ? 'it' : 'them'} to another account in Bills first.</p>`);
  close();
  commit(() => { a.archived = true; if (a.interest) a.interest.on = false; }, `${a.name} removed. Its history stays.`);
}

function accountSheet(a) {
  const list = state.tx.filter(t => t.accountId === a.id || t.toAccountId === a.id).sort(newest);
  const figure = (label, amount, bad) => `<div class="figure"><span class="muted">${label}</span><b class="num ${bad ? 'bad' : ''}">${money(amount)}</b><button type="button" class="btn sm soft" data-a="correct" data-id="${h(a.id)}">Correct balance</button></div>`;
  let top;
  if (a.type === 'card') {
    const c = L.cardInfo(state, a, today);
    const f = (l, x) => `<div><dt>${l}</dt><dd>${x}</dd></div>`;
    top = `${figure(c.status === 'clear' ? 'Nothing to pay right now' : c.status === 'overdue' ? `Overdue since ${day(c.due)}` : `To pay by ${day(c.due)}`, c.remaining, c.status === 'overdue')}
      <dl class="card pad facts num">${f('Statement date', day(c.statement))}${f('Statement total', money(c.billed))}${f('Not yet billed', money(c.unbilled))}${f('Next statement', day(c.nextStatement))}${c.available != null ? f('Total owed', money(c.owed)) + f('Credit left', money(c.available)) : ''}</dl>${c.owed > 0 ? `<button type="button" class="btn wide" style="margin-top:14px" data-a="payCard" data-id="${h(a.id)}">Pay</button>` : ''}`;
  } else {
    const m = today.slice(0, 7), got = list.filter(t => t.type === 'interest'), sum = l => l.reduce((s, t) => s + t.amount, 0), r = a.interest?.rates.at(-1);
    top = `${figure('Balance', L.balance(state, a), L.balance(state, a) < 0)}
      ${a.interest?.on ? `<dl class="card pad facts num"><div><dt>Interest this month</dt><dd class="good">${money(sum(got.filter(t => t.date.startsWith(m))), true)}</dd></div><div><dt>All interest so far</dt><dd class="good">${money(sum(got), true)}</dd></div><div><dt>Rate, before ${r.tax}% tax</dt><dd>${r.rate}% a year</dd></div><div><dt>Next credit</dt><dd>${money(estInterest(a), true)} tomorrow</dd></div></dl>` : ''}`;
  }
  show(accName(a), top + (list.length ? `<section><div class="sec"><h2>Latest</h2></div><div class="card">${list.slice(0, 40).map(t => txRow(t, { date: true, here: a.id })).join('')}</div></section>` : ''), { edit: ['editAccount', a.id] });
}
// Makes an account land on the balance typed in. For cards, `statement` sets what
// was billed on the last statement; otherwise it's everything owed right now.
function correctBalance(a, amount, statement) {
  const card = a.type === 'card', date = statement ? L.cardInfo(state, a, today).statement : today;
  if (statement) state.tx = state.tx.filter(x => !(x.type === 'adjust' && x.endOfDay && x.accountId === a.id && x.date === date));
  state.tx.push(newTx({ type: 'adjust', accountId: a.id, amount: 0, date, target: card ? -amount : amount, ...(statement && { time: '', endOfDay: true }) }));
}
function adjustForm(a) {
  const card = a.type === 'card', c = card && L.cardInfo(state, a, today);
  // On statement day, everything owed is what was billed, so there's one choice.
  const both = card && c.statement !== today, onBill = x => card && (!both || x.kind === 'statement');
  const now = x => (!card ? L.balance(state, a) : onBill(x) ? c.billed : c.owed);
  openForm({
    title: 'Correct balance', v: { kind: 'now', target: now({ kind: 'now' }) }, focus: 'target',
    fields: [
      ...(both ? [{ k: 'kind', label: 'What to correct', type: 'seg', quiet: true, opts: [['now', 'Total owed now'], ['statement', 'Last statement']] }] : []),
      { k: 'target', label: card ? 'Correct amount' : `What ${h(a.name)} really has`, type: 'money', need: true, neg: true, big: true },
      { k: 'diff', type: 'html', html: '<p class="hint" id="diff" role="status"></p>' },
    ],
    onInput: (name, val, set) => { if (name === 'kind') set('target', toInput(now({ kind: val }))); },
    refresh: x => {
      const n = L.parseMoney(x.target || ''), diff = n === null ? 0 : n - now(x);
      const what = card ? ` ${diff > 0 ? 'to' : 'off'} what you owe${onBill(x) ? ` on your ${day(c.statement)} statement` : ''}` : '';
      $('#diff').textContent = !diff ? 'Type the right amount, and the app records the difference.' : `${diff > 0 ? 'Adds' : 'Takes'} ${money(Math.abs(diff))}${what || (diff > 0 ? '' : ' off')}. This won't count as spending or income.`;
    },
    save: x => (x.target === now(x) ? toast('Nothing to correct') : commit(() => correctBalance(a, x.target, onBill(x)), 'Balance corrected')),
  });
}

// Fields and rules shared by the forms that edit an existing entry.
const whenFields = () => [{ k: 'date', label: 'Date', type: 'date', max: today }, { k: 'time', label: 'Time (optional)', type: 'time', optional: true }];
const inFuture = x => (x.date === L.todayStr() && x.time > L.clock() ? { time: "This can't be in the future." } : null);
const saveEntry = (t, change) => commit(() => {
  if (change.date !== t.date) t.created = L.stamp();
  Object.assign(t, change);
}, 'Changes saved');
function editAdjust(t) {
  const a = accOf(t.accountId), owes = a.type === 'card', card = owes && t.endOfDay;
  openForm({
    title: card ? 'Edit statement total' : 'Edit correction', v: { target: owes ? -t.target : t.target, date: t.date, time: L.timeOf(t) },
    fields: [
      { k: 'target', label: card ? `Total on your ${day(t.date)} statement` : owes ? 'Total owed at that time' : `What ${h(accName(a))} really had`, type: 'money', need: true, neg: true, big: true, hint: 'Anything you logged after this still counts on top.' },
      ...(card ? [] : [whenFields()]),
    ],
    check: x => (card ? {} : x.date < a.openDate ? { date: `You added this account on ${day(a.openDate)}. Pick that day or later.` } : inFuture(x) || {}),
    danger: { label: 'Delete', run: () => removeTx(t) },
    save: x => saveEntry(t, card ? { target: -x.target, date: t.date } : { target: owes ? -x.target : x.target, date: x.date, time: x.time }),
  });
}
function editDebtPayment(t) {
  const d = byId('debts', t.debtId), most = L.debtLeft(state, d) + t.amount;
  const own = state.accounts.filter(a => isAsset(a) && (!a.archived || a.id === t.accountId));
  openForm({
    title: d.dir === 'owe' ? `You paid ${d.person}` : `${d.person} paid you`, v: { amount: t.amount, accountId: t.accountId || '', date: t.date, time: L.timeOf(t) },
    fields: [
      { k: 'amount', label: 'Amount paid', type: 'money', req: true, big: true, quiet: true, hint: `This can be up to ${money(most)}.` },
      { k: 'accountId', label: d.dir === 'owe' ? 'From' : 'Goes to', type: accType(own), optional: true, opts: [...opt(own), ['', "Don't change an account"]] },
      whenFields(),
    ],
    check: x => (x.amount > most ? { amount: `That's more than the ${money(most)} left to pay.` } : inFuture(x) || {}),
    danger: { label: 'Delete', run: () => removeTx(t) },
    save: x => saveEntry(t, { amount: x.amount, accountId: x.accountId || null, date: x.date, time: x.time }),
  });
}

function recurringForm(r) {
  if (!accounts().length) { accountForm(); return toast('Add an account first.'); }
  const v = r ? { ...r, cat: r.categoryId, catIn: r.categoryId, auto: r.auto ? 'yes' : 'no' } : { type: 'expense', cat: 'subs', catIn: 'salary', freq: 'monthly', auto: 'yes', accountId: accounts()[0].id, next: today };
  const out = x => x.type !== 'income';
  openForm({
    title: !r ? 'Add a bill or income' : r.type === 'income' ? 'Edit income' : 'Edit bill', v,
    fields: [
      { k: 'type', label: 'Type', type: 'seg', opts: [['expense', 'Bill or subscription'], ['income', 'Income']] },
      { k: 'name', label: 'Name', type: 'text', ph: 'Netflix, Meralco, Salary' },
      { k: 'amount', label: 'Amount', type: 'money', req: true, hint: 'If it changes each time, enter your usual amount.' },
      { k: 'freq', label: 'Repeats', type: 'seg', opts: [['monthly', 'Monthly'], ['payday', 'Payday'], ['weekly', 'Weekly'], ['yearly', 'Yearly']] },
      { k: 'next', label: 'Next date', type: 'date' },
      { k: 'auto', label: 'On that date', type: 'seg', opts: [['yes', 'Log it for me'], ['no', 'Ask me first']], hint: 'Ask first is best for bills that change, like Meralco or Maynilad.' },
      { k: 'accountId', label: 'Account', type: accType(accounts()), opts: opt(accounts()) },
      { k: 'cat', label: 'Category', type: 'cats', cat: 'expense', when: out },
      { k: 'catIn', label: 'Category', type: 'cats', cat: 'income', when: x => !out(x) },
    ],
    onInput: (name, val, set) => { if (name === 'freq' && val === 'payday' && !r) set('next', L.addDays(L.paydayPeriod(today, state.settings.paydays).end, 1)); },
    check: x => (x.next < L.addDays(today, -400) ? { next: 'Pick a date within the past year.' } : {}),
    danger: r && { label: 'Delete', run: () => { close(); commit(() => { state.recurring = state.recurring.filter(x => x !== r); }, 'Deleted. Past entries stay.'); } },
    save: x => commit(() => {
      const n = r || { id: L.uid() };
      const d = +x.next.slice(8);
      // Keep "the 31st" when only other details of a clamped date were edited.
      const dayKept = r && r.next === x.next ? r.day : d;
      Object.assign(n, { type: x.type, name: x.name, amount: x.amount, freq: x.freq, next: x.next, day: dayKept, auto: x.auto === 'yes', accountId: x.accountId, categoryId: x.cat || x.catIn });
      if (!r) state.recurring.push(n);
    }, r ? 'Changes saved' : `${x.name} added`),
  });
}
function confirmForm(r) {
  openForm({
    title: r.name, v: { amount: r.amount, date: r.next < today ? r.next : today, accountId: r.accountId }, focus: 'amount',
    fields: [
      { k: 'amount', label: r.type === 'income' ? 'Amount received' : 'Amount paid', type: 'money', req: true, big: true },
      { k: 'date', label: 'Date', type: 'date', max: today },
      { k: 'accountId', label: 'Account', type: accType(accounts()), opts: opt(accounts()) },
      { k: 's', type: 'html', html: `<button type="button" class="btn soft wide" data-a="skip" data-id="${h(r.id)}">Skip this one</button>` },
    ],
    save: x => commit(() => {
      state.tx.push({ ...L.recurringTx(r, x.date, x.amount), accountId: x.accountId, time: timeFor(x.date) });
      r.next = L.nextOccurrence(r, r.next, state.settings.paydays);
    }, `${r.name} saved`),
  });
}

// A new item usually joins the account's next bill, paid from the same place.
function laterStart(by) {
  const peer = state.plans.filter(x => by && splitPlan(x)[0] === by).map(x => ({ x, next: L.planInfo(state, x).next })).filter(x => x.next).sort((a, b) => (a.next < b.next ? -1 : 1))[0];
  let first = peer ? peer.next : L.addMonths(today, 1);
  while (first <= today) first = L.addMonths(first, 1, peer.x.day);
  const list = accounts(), pick = list.find(a => a.id === peer?.x.accountId) || (by === 'Card installment' && list.find(a => a.type === 'card')) || list.find(isAsset) || list[0];
  return { first, accountId: pick.id };
}
function planForm(p, to) {
  if (!accounts().length) { accountForm(); return toast('Add an account first.'); }
  const used = state.plans.filter(x => L.planInfo(state, x).left).map(x => splitPlan(x)[0]);
  const [by, bought] = p ? splitPlan(p) : [to || PROVIDERS.find(x => !used.includes(x)) || ''];
  const at = laterStart(to);
  const known = [...new Set([...PROVIDERS, ...state.plans.map(x => splitPlan(x)[0]).filter(Boolean)])];
  const v = p ? { ...p, provider: by, name: bought, auto: p.auto ? 'yes' : 'no' } : { provider: by, paidBefore: 0, ...at, auto: 'no', categoryId: 'shopping' };
  const logged = p ? L.planInfo(state, p).paid - p.paidBefore : 0;
  openForm({
    title: p ? 'Edit item' : to ? `Add to ${to}` : 'Add pay later', v,
    fields: [
      { k: 'provider', label: 'Pay later account', type: 'select', optional: true, opts: [...known.map(x => [x, x]), ['', 'Other']] },
      { k: 'other', label: 'Its name (optional)', type: 'text', optional: true, ph: 'Tita’s store', when: x => !x.provider },
      { k: 'name', label: 'What did you buy?', type: 'text', ph: 'Rice cooker' },
      [{ k: 'amount', label: 'Each payment', type: 'money', req: true }, { k: 'count', label: 'How many payments', type: 'num', min: 1, max: 120, ph: '3' }],
      { k: 'first', label: 'First due date', type: 'date', hint: 'Payments are monthly, on this day.' },
      { k: 'paidBefore', label: 'Already paid before today', type: 'num', min: 0, max: 120 },
      { k: 'accountId', label: 'Pay from', type: accType(accounts()), opts: opt(accounts()), hint: 'For a card installment, choose the card. Each payment is added to its bill.' },
      { k: 'auto', label: 'On the due date', type: 'seg', opts: [['no', 'Ask me first'], ['yes', 'Log it for me']] },
      { k: 'categoryId', label: 'Category', type: 'cats', cat: 'expense' },
    ],
    check: x => (x.paidBefore + logged > x.count ? { paidBefore: `You already have ${plural(logged, 'logged payment')}. That's more than ${x.count} in total.` } : {}),
    danger: p && { label: 'Delete', run: () => { close(); commit(() => { state.plans = state.plans.filter(x => x !== p); }, 'Deleted. Past payments stay.'); } },
    save: ({ other, ...x }) => commit(() => {
      const n = p || { id: L.uid() };
      x.provider ||= other || '';
      const same = p && p.first === x.first;
      Object.assign(n, { ...x, auto: x.auto === 'yes', day: same ? p.day : +x.first.slice(8) });
      if (!p) state.plans.push(n);
    }, p ? 'Changes saved' : `${x.name} added`),
  });
}
function payLaterForm(by, to) {
  const all = state.plans.filter(p => splitPlan(p)[0] === by).map(p => ({ p, i: L.planInfo(state, p), n: L.planDue(state, p, to) })).filter(x => x.i.left).sort((a, b) => (a.i.next < b.i.next ? -1 : 1));
  const bill = all.filter(x => x.n), more = all.some(x => x.i.left > x.n), dated = bill.some(x => x.i.next !== bill[0].i.next);
  const line = (x, n, sub) => ({ id: x.p.id, chip: chipOf(catOf(x.p.categoryId)), t: splitPlan(x.p)[1], s: sub, amount: x.p.amount * n });
  const lists = {
    bill: bill.map(x => line(x, x.n, `${x.n > 1 ? `Payments ${x.i.paid + 1} to ${x.i.paid + x.n}` : `Payment ${x.i.paid + 1}`} of ${x.p.count}${dated ? `, due ${day(x.i.next)}` : ''}`)),
    all: all.map(x => line(x, x.i.left, plural(x.i.left, 'payment') + ' left')),
  };
  const how = x => (x.how === 'all' ? 'all' : 'bill');
  const left = all.reduce((s, x) => s + x.i.remaining, 0);
  openForm({
    title: `Pay ${by}`, v: { how: 'bill', date: today, accountId: bill[0]?.p.accountId },
    fields: [
      { k: 'total', type: 'html', html: '<div class="figure"><span class="muted">You\'re paying</span><b class="num" id="pay-total" aria-live="polite"></b></div>' },
      ...(more ? [{ k: 'how', label: 'What are you paying?', type: 'seg', quiet: true, opts: [['bill', 'This bill'], ['all', 'Everything left']] }] : []),
      { k: 'bill', label: 'Items in this payment', type: 'checks', opts: lists.bill, when: x => how(x) === 'bill' },
      ...(more ? [{ k: 'all', label: 'Items in this payment', type: 'checks', opts: lists.all, when: x => how(x) === 'all' }] : []),
      { k: 'accountId', label: 'Paid from', type: accType(accounts()), opts: opt(accounts()) },
      { k: 'date', label: 'Date', type: 'date', max: today },
    ],
    refresh: x => { $('#pay-total').textContent = money(lists[how(x)].reduce((s, l) => s + (x[`${how(x)}:${l.id}`] ? l.amount : 0), 0)); },
    save: x => {
      const chosen = all.filter(y => x[how(x)].includes(y.p.id)).map(y => [y.p, x.how === 'all' ? y.i.left : y.n]);
      const rest = left - chosen.reduce((s, [p, n]) => s + p.amount * n, 0);
      commit(() => { for (const [p, n] of chosen) state.tx.push({ ...L.planTx(p, x.date, n), accountId: x.accountId, time: timeFor(x.date) }); }, rest ? `Payment saved. ${money(rest)} left.` : `${by} is fully paid 🎉`);
    },
  });
}
function planSheet(p) {
  const i = L.planInfo(state, p);
  const [by, bought] = splitPlan(p);
  show(bought, `<div class="figure"><span class="muted">${i.left ? (by ? `Left to pay on ${h(by)}` : 'Left to pay') : 'Fully paid 🎉'}</span><b class="num">${money(i.left ? i.remaining : p.amount * p.count)}</b><span class="muted">${i.paid} of ${p.count} payments of ${money(p.amount)}</span>${track(i.paid / p.count * 100)}</div>
    ${i.next ? `<p style="text-align:center;margin-bottom:16px">Next payment is due <b>${when(i.next)}</b>${L.diffDays(today, i.next) <= 14 && L.diffDays(today, i.next) >= -1 ? ` (${day(i.next)})` : ''}.</p>` : ''}
    <div class="btns">${i.left ? `<button type="button" class="btn" data-a="payPlan" data-id="${h(p.id)}">Mark ${money(p.amount)} paid</button>` : ''}</div>`, { edit: ['editPlan', p.id] });
}

function debtForm(d) {
  const start = d && state.tx.find(t => t.debtId === d.id && t.role === 'start');
  const own = state.accounts.filter(a => isAsset(a) && (!a.archived || a.id === start?.accountId));
  const v = d ? { ...d, accountId: start?.accountId || '' } : { dir: 'owed', date: today, accountId: '' };
  openForm({
    title: d ? 'Edit utang' : 'Add utang', v,
    fields: [
      { k: 'dir', label: 'Who owes?', type: 'seg', opts: [['owed', 'They owe me'], ['owe', 'I owe them']] },
      { k: 'person', label: 'Person', type: 'text', ph: 'Name' },
      { k: 'amount', label: 'Amount', type: 'money', req: true },
      [{ k: 'date', label: 'Date', type: 'date', max: today }, { k: 'due', label: 'Due (optional)', type: 'date', optional: true }],
      { k: 'accountId', label: 'Account to change', type: accType(own), optional: true, opts: [['', "None, it's already in my balance"], ...opt(own)], hint: 'Choose one if the money is moving now. Utang never counts as spending or income.' },
      { k: 'note', label: 'Note (optional)', type: 'text', optional: true, ph: 'Concert ticket' },
    ],
    check: x => { const paid = d ? d.amount - L.debtLeft(state, d) : 0; return x.amount < paid ? { amount: `${money(paid)} is already paid, so this can't be lower.` } : {}; },
    danger: d && { label: 'Delete', run: () => { close(); commit(() => { state.debts = state.debts.filter(x => x !== d); state.tx = state.tx.filter(t => t.debtId !== d.id); }, 'Deleted, along with its payments'); } },
    save: x => commit(() => {
      const n = d || { id: L.uid() };
      Object.assign(n, { dir: x.dir, person: x.person, amount: x.amount, date: x.date, due: x.due, note: x.note });
      if (!d) state.debts.push(n);
      state.tx = state.tx.filter(t => t !== start);
      for (const t of state.tx) if (t.debtId === n.id && t.role === 'pay') t.sign = x.dir === 'owed' ? 1 : -1;
      if (x.accountId) state.tx.push(newTx({ ...(start && { id: start.id, created: start.created, time: start.date === x.date ? L.timeOf(start) : timeFor(x.date) }), type: 'debt', role: 'start', debtId: n.id, sign: x.dir === 'owed' ? -1 : 1, amount: x.amount, date: x.date, accountId: x.accountId }));
    }, d ? 'Changes saved' : 'Utang added'),
  });
}
function debtSheet(d) {
  const left = L.debtLeft(state, d), pays = state.tx.filter(t => t.debtId === d.id).sort(newest);
  show(d.person, `<div class="figure"><span class="muted">${left <= 0 ? 'Settled' : d.dir === 'owe' ? 'You still owe' : 'Still owes you'}</span><b class="num">${money(Math.max(0, left))}</b>${d.due && left > 0 ? `<span class="${d.due < today ? 'bad' : 'muted'}">Due ${dueWhen(d.due)}</span>` : ''}${left > 0 && left < d.amount ? `${track((d.amount - left) / d.amount * 100)}<span class="muted num">${money(d.amount - left)} of ${money(d.amount)} paid</span>` : ''}</div>
    ${left > 0 ? `<button type="button" class="btn wide" data-a="payDebt" data-id="${h(d.id)}">Record a payment</button>` : ''}
    ${pays.length ? `<section><div class="sec"><h2>History</h2></div><div class="card">${pays.map(t => txRow(t, { date: true })).join('')}</div></section>` : ''}`, { edit: ['editDebt', d.id] });
}
function payDebtForm(d) {
  const left = L.debtLeft(state, d), own = accounts(isAsset);
  openForm({
    title: d.dir === 'owe' ? `Pay back ${d.person}` : `${d.person} paid you`, v: { how: 'all', date: today, accountId: own[0]?.id || '' },
    fields: [
      { k: 'how', label: 'How much?', type: 'seg', opts: [['all', `All ${money(left)}`], ['part', 'Part of it']] },
      { k: 'amount', label: 'Amount paid', type: 'money', req: true, big: true, ph: '0', quiet: true, hint: `Out of ${money(left)} left.`, when: x => x.how === 'part' },
      { k: 'accountId', label: d.dir === 'owe' ? 'From' : 'Goes to', type: accType(own), optional: true, opts: [...opt(own), ['', "Don't change an account"]] },
      { k: 'date', label: 'Date', type: 'date', max: today },
    ],
    onInput: (name, val) => { if (name === 'how' && val === 'part') { refreshForm(); $('#f-amount').focus(); } },
    check: x => (x.amount > left ? { amount: `Only ${money(left)} is left.` } : {}),
    save: x => {
      const amount = x.how === 'all' ? left : x.amount;
      commit(() => state.tx.push(newTx({ type: 'debt', role: 'pay', debtId: d.id, sign: d.dir === 'owe' ? -1 : 1, amount, date: x.date, accountId: x.accountId || null })), amount === left ? 'All settled 🎉' : `Payment saved. ${money(left - amount)} left.`);
    },
  });
}

// ---------- Settings ----------
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// Settings and Categories are pages. Quick edits inside them open in a drawer.
const backTop = (title, to, label, extra = '') => `<div class="top sub"><div class="lead-in">${iconBtn('left', 'tab', to, 'Back to ' + label)}<h1>${title}</h1></div>${extra ? `<div>${extra}</div>` : ''}</div>`;
function settings() {
  const s = state.settings, link = (a, e, t, sub, page) => `<button type="button" class="row${page ? ' go' : ''}" data-a="${page ? 'tab' : a}" data-id="${page ? a : ''}">${emoji(e)}<span class="grow"><span class="t">${t}</span><span class="s">${sub}</span></span>${page ? svg('right') : ''}</button>`;
  const n = state.categories.filter(c => !c.archived && !parentOf(c)).length, subs = state.categories.filter(c => !c.archived && parentOf(c)).length;
  return `${backTop('Settings', 'home', 'Home')}
    <section><div class="card">${link('categories', '🏷️', 'Categories', `${n} categories${subs ? `, ${subs} ${subs === 1 ? 'subcategory' : 'subcategories'}` : ''}`, true)}${link('paydays', '📅', 'Paydays', `The ${ord(s.paydays[0])} and ${ord(s.paydays[1])}`)}</div></section>
    <section><div class="sec"><h2>Home</h2></div><div class="card"><button type="button" class="row" role="switch" aria-checked="${!s.cashOnly}" data-a="cashOnly">${emoji('💳')}<span class="grow"><span class="t wrap">Show credit cards and pay later</span></span><span class="switch" aria-hidden="true"></span></button></div></section>
    <section><div class="sec"><h2>Backup</h2></div><div class="card">${link('backup', '☁️', 'Save a backup', s.lastBackup ? `Last saved ${day(s.lastBackup)}` : 'Not saved yet')}${link('restore', '📥', 'Restore a backup', 'Replaces what is in the app now')}</div>
    <p class="hint">Your data stays on this phone. If you delete the app icon, it goes too, so keep a backup. Backup files are not locked with a password.</p></section>
    <input type="file" id="file" accept=".json,application/json" hidden>`;
}
function paydayForm() {
  const p = state.settings.paydays;
  openForm({
    title: 'Paydays', v: { a: p[0], b: p[1] },
    fields: [[dayField('a', 'First payday'), dayField('b', 'Second payday')], { k: 'n', type: 'html', html: '<p class="hint">In shorter months, a payday on the 30th or 31st moves to the last day.</p>' }],
    check: x => (x.b - x.a < 5 || x.a + 31 - x.b < 5 ? { b: 'Make this later in the month, at least 5 days apart.' } : {}),
    save: x => commit(() => { state.settings.paydays = [x.a, x.b]; }, 'Paydays saved'),
  });
}
function categories() {
  const type = ui.cats, line = c => `<div class="cat"><div class="catrow">${row('editCategory', c.id, chipOf(c), c.name, '', '')}<button type="button" class="icon-btn" data-a="addSub" data-id="${h(c.id)}" aria-label="Add a subcategory to ${h(c.name)}" title="Add a subcategory">${svg('plus')}</button></div>${subsOf(c.id).length ? `<div class="subs">${subsOf(c.id).map(x => `<button type="button" data-a="editCategory" data-id="${h(x.id)}">${withIcon(x)}</button>`).join('')}</div>` : ''}</div>`;
  return `${backTop('Categories', 'settings', 'Settings', iconBtn('plus', 'editCategory', '', 'Add a category'))}
    <div class="seg">${[['expense', 'Spending'], ['income', 'Income']].map(([k, l]) => `<button data-a="catType" data-id="${k}" aria-pressed="${type === k}">${l}</button>`).join('')}</div>
    <div class="card" style="margin-top:14px">${cats(type).map(line).join('')}</div>`;
}
const names = s => [...new Set(s.split(',').map(x => x.trim()).filter(Boolean))];
// Splits "🏓 Pickleball" into its name and icon.
const splitIcon = n => { const e = oneEmoji(n), rest = n.slice(e.length).trim(); return /\p{Extended_Pictographic}/u.test(e) && rest ? [rest, e] : [n, '']; };
const addSubs = (p, text, icon = '') => names(text).map(splitIcon).forEach(([n, e]) => addCategory(p.type, n, e || icon, p.id));
function subForm(p) {
  openForm({
    title: `Add to ${p.name}`, v: { parentId: p.id }, focus: 'name',
    fields: [{ k: 'name', label: 'Subcategory name', type: 'text', len: 200, ph: 'Pickleball, Tennis', hint: 'To add several, put a comma between them, like 🏓 Pickleball, 🎾 Tennis.' },
      { k: 'icon', type: 'icon', optional: true }],
    check: x => (!names(x.name).length ? { name: 'Enter a name.' } : {}),
    save: x => { commit(() => addSubs(p, x.name, x.icon), 'Added'); },
  });
}
function categoryForm(c) {
  const p = parentOf(c), subs = c ? subsOf(c.id) : [];
  // Anything without subcategories of its own can move into another category.
  const homes = c && c.id !== 'fees' && !subs.length ? cats(c.type).filter(x => x !== c) : [];
  openForm({
    title: !c ? 'Add category' : p ? 'Edit subcategory' : 'Edit category', v: c || { type: ui.cats }, focus: c ? null : 'name',
    fields: [
      ...(c ? [] : [{ k: 'type', label: 'Type', type: 'seg', opts: [['expense', 'Spending'], ['income', 'Income']] }]),
      { k: 'name', label: 'Name', type: 'text', ph: 'Hobbies' },
      { k: 'icon', type: 'icon', optional: true },
      ...(c ? [] : [{ k: 'subs', label: 'Subcategories (optional)', type: 'text', optional: true, len: 200, ph: 'Pickleball, Tennis', hint: 'Put a comma between them. You can start each with an emoji.' }]),
      ...(homes.length ? [{ k: 'parentId', label: 'Inside', type: 'select', optional: true, opts: [['', 'Nothing, it\'s a main category'], ...homes.map(x => [x.id, x.name])] }] : []),
    ],
    danger: c && c.id !== 'fees' && (p || cats(c.type).length > 1) && { label: p ? 'Remove subcategory' : 'Remove category', run: () => {
      const gone = [c, ...subs], used = state.recurring.concat(state.plans).filter(x => gone.some(g => g.id === x.categoryId));
      if (used.length) return show("Can't remove yet", `<p>${h(c.name)} is still used by ${h(used.map(x => x.name).join(', '))}. Change ${used.length === 1 ? 'its' : 'their'} category in Bills first.</p>`);
      close(); commit(() => { for (const g of gone) g.archived = true; }, `${c.name} removed. Past entries stay.`);
    } },
    save: x => {
      commit(() => {
        if (!c) { ui.cats = x.type; const n = addCategory(x.type, x.name, x.icon); addSubs(n, x.subs); return; }
        Object.assign(c, { name: x.name, icon: x.icon });
        if (homes.length) { if (x.parentId) c.parentId = x.parentId; else delete c.parentId; }
      }, c ? 'Changes saved' : `${x.name} added`);
    },
  });
}

async function backup() {
  const copy = { ...state, settings: { ...state.settings, lastBackup: today } };
  const file = new File([JSON.stringify(copy)], `mazely-${today}.json`, { type: 'application/json' });
  try {
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  } catch (e) {
    if (e.name !== 'AbortError') toast("Couldn't save the backup. Try again.");
    return;
  }
  state.settings.lastBackup = today;
  persist(); close(); render(); toast('Backup saved');
}
let pending = null;
async function restoreFile(f) {
  pending = L.readBackup(await f.text());
  if (!pending) return show("Can't read that file", '<p>Choose a file named like mazely-2026-12-27.json that was saved from this app.</p>');
  show('Restore this backup?', `<p>It has ${plural(pending.accounts.length, 'account')} and ${plural(pending.tx.filter(t => t.type !== 'interest').length, 'entry').replace('entrys', 'entries')}. It will replace everything in the app now.</p><div class="btns" style="margin-top:18px"><button type="button" class="btn danger" data-a="doRestore">Replace my data</button></div>`);
}

// ---------- Actions ----------
const actions = {
  tab: d => { ui.f = {}; ui.filters = false; ui.search = ''; ui.limit = 80; if (d.id === 'spending') { ui.view = 'summary'; ui.anchor = today; } go(d.id); },
  add: () => txForm(), close,
  undo: () => { if (undoJson) { state = JSON.parse(undoJson); undoJson = null; L.settle(state, today); persist(); render(); toast('Undone'); } },
  cashOnly: () => { state.settings.cashOnly = !state.settings.cashOnly; persist(); $('[data-a=cashOnly]').setAttribute('aria-checked', !state.settings.cashOnly); },
  openLater: () => { ui.bills = 'later'; go('bills'); },
  hide: () => { state.settings.hide = !state.settings.hide; persist(); render(); },
  view: d => { ui.view = d.id; ui.f = {}; ui.filters = false; ui.search = ''; render(); },
  pick: d => { ui.anchor = d.id; render(); },
  shift: d => { const p = L.monthPeriod(ui.anchor); ui.anchor = L.addDays(+d.id < 0 ? p.start : p.end, +d.id); render(); },
  bills: d => { ui.bills = d.id; render(); },
  transactions: () => { ui.view = 'all'; ui.f = {}; ui.filters = false; ui.search = ''; ui.limit = 80; go('spending'); },
  filters: () => { ui.filters = !ui.filters; render(); $('[data-a=filters]').focus(); },
  unfilter: d => { delete ui.f[d.id]; ui.limit = 80; render(); },
  seeCat: d => { ui.view = 'all'; ui.filters = false; ui.search = ''; ui.f = { cat: d.id, when: d.start + '|' + d.end }; go('spending'); },
  clearFilters: () => { ui.f = {}; ui.search = ''; ui.limit = 80; render(); },
  more: () => { ui.limit += 100; $('#list').innerHTML = txList(); },
  tx: d => {
    const t = byId('tx', d.id);
    if (['expense', 'income', 'transfer'].includes(t.type)) return txForm(t);
    if (t.type === 'adjust') return editAdjust(t);
    // The first entry of an utang is the loan itself, so it's edited there.
    return t.role === 'start' ? debtForm(byId('debts', t.debtId)) : editDebtPayment(t);
  },
  danger: () => form.danger.run(),
  account: d => accountSheet(byId('accounts', d.id)),
  editAccount: d => accountForm(d.id && byId('accounts', d.id)),
  correct: d => adjustForm(byId('accounts', d.id)),
  payCard: d => {
    const a = byId('accounts', d.id), c = L.cardInfo(state, a, today), from = accounts(isAsset);
    if (!from.length) { accountForm(); return toast('Add the account you pay from first.'); }
    txForm({}, { kind: 'transfer', lock: true, title: `Pay ${a.name}`, amount: c.remaining || c.owed, fromId: (payFrom(a) || from[0]).id, toId: a.id });
  },
  editRecurring: d => recurringForm(d.id && byId('recurring', d.id)),
  bill: d => billSheet(byId('recurring', d.id)),
  confirm: d => confirmForm(byId('recurring', d.id)),
  skip: d => { const r = byId('recurring', d.id); close(); commit(() => { r.next = L.nextOccurrence(r, r.next, state.settings.paydays); }, 'Skipped'); },
  plan: d => planSheet(byId('plans', d.id)), editPlan: d => planForm(d.id && byId('plans', d.id)),
  payLater: d => payLaterForm(d.id.slice(10), d.id.slice(0, 10)), addItem: d => planForm(null, d.id),
  payPlan: d => { const p = byId('plans', d.id); close(); commit(() => state.tx.push({ ...L.planTx(p, today), time: timeFor(today) }), L.planInfo(state, p).left === 1 ? 'Last payment done 🎉' : 'Payment saved'); },
  debt: d => debtSheet(byId('debts', d.id)), editDebt: d => debtForm(d.id && byId('debts', d.id)), payDebt: d => payDebtForm(byId('debts', d.id)),
  iconOpen: () => openIcons($('#icon-panel').hidden), icon: d => setIcon(d.id), iconUpload: () => $('#icon-file').click(),
  settings: () => go('settings'), catType: d => { ui.cats = d.id; render(); }, paydays: paydayForm, editCategory: d => categoryForm(d.id && byId('categories', d.id)), addSub: d => subForm(byId('categories', d.id)),
  openCats: d => openCats(d.id, true), openAdder: d => openAdder(d.id), saveCat: d => saveCat(d.k, d.sub),
  backup, restore: () => $('#file').click(),
  doRestore: () => { close(); const p = pending; commit(() => { state = p; }, 'Backup restored'); },
};
document.addEventListener('click', e => {
  if (e.target === sheet) return close();
  const b = e.target.closest('[data-a]');
  if (b) smooth(() => actions[b.dataset.a](b.dataset));
});
// Fold the grid after a tap. The tap reaches the label first, then picks the category.
sheet.addEventListener('click', e => { const l = e.target.tagName !== 'INPUT' && e.target.closest('.cats label'); if (l) setTimeout(() => l.isConnected && smooth(() => openCats(l.closest('[data-f]').dataset.f, false))); });
// Enter in the "new category" box adds it instead of saving the whole form.
// Return on a transaction's name goes on to the amount instead of saving.
sheet.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.id === 'f-name' && $('#f-amount') && !$('#f-amount').value) { e.preventDefault(); $('#f-amount').focus(); } });
sheet.addEventListener('keydown', e => { const b = e.key === 'Enter' && !e.isComposing && e.target.closest('.adder'); if (b && e.target.tagName === 'INPUT') { e.preventDefault(); b.querySelector('button').click(); } });
sheet.addEventListener('submit', e => { e.preventDefault(); submitForm(); });
sheet.addEventListener('input', e => {
  if (e.target.id === 'icon-emoji' && !e.isComposing) return typeEmoji(e.target);
  if (!form || !e.target.name) return;
  if (e.target.type === 'checkbox') for (const x of sheet.querySelectorAll(`[name="${e.target.name}"]`)) if (x !== e.target) x.checked = false;
  smooth(() => {
    form.onInput?.(e.target.name, e.target.value, (k, val) => {
      const el = sheet.querySelector('form').elements[k];
      if (el) el.value = val;
    });
    refreshForm();
  });
});
sheet.addEventListener('change', e => { if (e.target.id === 'icon-file' && e.target.files[0]) { uploadIcon(e.target.files[0]); e.target.value = ''; } });
view.addEventListener('change', e => { if (e.target.id === 'file' && e.target.files[0]) { restoreFile(e.target.files[0]); e.target.value = ''; } });
document.addEventListener('input', e => { if (e.target.id === 'search') { ui.search = e.target.value; $('#list').innerHTML = txList(); } });

document.addEventListener('change', e => {
  const k = e.target.dataset.by;
  if (!k) return;
  ui.f[k] = e.target.value; ui.limit = 80;
  render();
  $('#by-' + k).focus();
});

// Catch up on interest and bills when the app is opened again on a new day.
function wake() {
  const now = L.todayStr();
  if (document.hidden || now === today || sheet.open) return;
  today = now; ui.anchor = now;
  L.settle(state, today); persist(); render();
}
document.addEventListener('visibilitychange', wake);
sheet.addEventListener('close', wake);
setInterval(wake, 60000);

try {
  state = (await load()) || L.freshState();
  L.settle(state, today);
  render();
  if (state.accounts.length) persist();
  navigator.storage?.persist?.();
} catch (e) {
  console.error(e);
  view.innerHTML = '<div class="empty"><h3>mazely couldn\'t open your data</h3><p class="muted">Close the app and open it again. If you use Private Browsing, switch to a normal tab.</p></div>';
}

// Updates: look for a new version whenever the app is opened, and switch to it
// as soon as nothing is being typed.
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, hadOne = !!sw.controller;
  let ready = false;
  const refresh = async () => {
    if (!ready || sheet.open) return;
    await saving.catch(() => {});
    location.reload();
  };
  sw.addEventListener('controllerchange', () => { ready = hadOne; refresh(); });
  sheet.addEventListener('close', () => setTimeout(refresh, 300));
  sw.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(console.error);
}

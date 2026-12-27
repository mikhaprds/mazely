// Spending: a month's summary by category, and the full list of transactions.
import * as L from '../logic.js';
import { $, esc } from '../ui/dom.js';
import { resetFilters, state, today, ui } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { money, monthYear, plural, shortMoney, shortMonth, shortMonthYear, toInput } from '../ui/format.js';
import { accName, accOf, byId, catOf, newest, parentOf, sum } from '../ui/lookups.js';
import { catChip, iconBtn, iconOf, iconSrc, ring, svg } from '../ui/icons.js';
import { openArrow, byDay, card, empty, section, segmented } from '../ui/parts.js';

export function spendingScreen() {
  const tabs = segmented('view', [['summary', 'Summary'], ['all', 'Transactions']], ui.view);
  return `<div class="top"><h1>Spending</h1></div>${tabs}${ui.view === 'summary' ? summary() : transactions()}`;
}

// ---------- Summary ----------
function summary() {
  const month = L.monthPeriod(ui.anchor), totals = L.totals(state, month.start, month.end);
  const figure = (label, amount) => `<div><span>${label}</span><b>${money(amount)}</b></div>`;
  return `<div class="period"><button class="icon-btn" data-a="shift" data-id="-1" aria-label="Earlier">${svg('left')}</button><span>${monthYear(month.start)}</span><button class="icon-btn" data-a="shift" data-id="1" aria-label="Later" ${month.end >= today ? 'disabled' : ''}>${svg('right')}</button></div>
    <div class="card pad">${monthBars(month)}<div class="two num figures">${figure('Spent', totals.spent)}${figure('Money in', totals.income + totals.interest)}</div></div>
    ${section('By category', totals.spent ? categoryList(totals, month) : empty('🧺', 'Nothing spent here yet', 'Tap the plus button to log an expense.'), iconBtn('edit', 'categories', '', 'Edit categories'))}`;
}
// Six months ending at the current one, or at the chosen one if it's older.
function monthBars(chosen) {
  let month = L.monthPeriod(today);
  const months = [month];
  while (months.length < 6 || months.at(-1).start > chosen.start) {
    month = L.monthPeriod(L.addDays(month.start, -1));
    months.push(month);
  }
  const bars = months.slice(-6).reverse().map(m => ({ start: m.start, spent: L.totals(state, m.start, m.end).spent }));
  const most = Math.max(1, ...bars.map(b => b.spent));
  const bar = ({ start, spent }) => `<button data-a="pick" data-id="${start}" aria-pressed="${start === chosen.start}" aria-label="${monthYear(start)}: ${money(spent)} spent"><span class="num">${spent ? shortMoney(spent) : ''}</span><i style="height:${spent / most * 100}px"></i><span>${shortMonth(start)}</span></button>`;
  return `<div class="bars">${bars.map(bar).join('')}</div>`;
}
// Categories from most to least spent. Each ring starts where the one above ended, so
// together they make a full circle. Tapping one shows its
// transactions. The arrow opens its subcategories.
function categoryList(totals, month) {
  const list = L.groupCats(totals.byCat, state.categories);
  let start = 0;
  const link = id => `data-a="seeCat" data-id="${esc(id)}" data-start="${month.start}" data-end="${month.end}"`;
  const subRow = s => `<button ${link(s.id)}><span class="with">${catChip(catOf(s.id))}<span>${esc(catOf(s.id).name)}</span></span><span class="num">${money(s.sum)}</span></button>`;
  return card(list.map(({ id, sum: spent, own, subs }) => {
    const category = catOf(id);
    const other = own ? `<div><span>Other</span><span class="num">${money(own)}</span></div>` : '';
    const share = spent / totals.spent, percent = share < .01 ? '&lt;1%' : `${Math.round(share * 100)}%`;
    const icon = ring(catChip(category), share, { start, label: 'of spending' });
    start += share;
    const open = ui.openCats.includes(id);
    const arrow = subs.length ? openArrow(category, open) : '';
    return `<div class="cat"><div class="head"><button class="row" ${link(id)}>${icon}<span class="grow"><span class="t">${esc(category.name)}</span><span class="s num">${percent}</span></span><span class="amt num">${money(spent)}</span></button>${arrow}</div>${subs.length ? `<div class="fold"><div><div class="sublist">${subs.map(subRow).join('')}${other}</div></div></div>` : ''}</div>`;
  }).join(''));
}

// ---------- All transactions ----------
const TYPES = {
  expense: 'Expenses',
  income: 'Income',
  interest: 'Interest',
  transfer: 'Transfers and card payments',
  debt: 'Utang',
  adjust: 'Balance corrections',
};

// Dropdown lists can only hold text, so logos and pictures are left out there.
const asText = c => (iconSrc(iconOf(c)) ? '' : iconOf(c) + ' ') + c.name;
function monthOptions() {
  const months = [...new Set(state.tx.map(t => t.date.slice(0, 7)))].sort().reverse();
  return months.map(m => {
    const { start, end } = L.monthPeriod(m + '-01');
    return [`${start}|${end}`, shortMonthYear(start)];
  });
}
// Categories in use, plus removed ones that still have transactions.
function categoryOptions(type) {
  const used = new Set(state.tx.map(t => t.categoryId));
  const subsOf = c => state.categories.filter(x => x.parentId === c.id);
  const shown = c => !c.archived || used.has(c.id) || subsOf(c).some(x => used.has(x.id));
  return state.categories
    .filter(c => c.type === type && !parentOf(c) && shown(c))
    .flatMap(c => [[c.id, asText(c)], ...subsOf(c).filter(shown).map(x => [x.id, `↳ ${asText(x)}`])]);
}
// Each filter's options are in groups: [[group title or '', options], …]
const filterList = () => [
  { key: 'when', label: 'Month', any: 'Any month', groups: [['', monthOptions()]] },
  { key: 'cat', label: 'Category', any: 'Any category', groups: [['Spending', categoryOptions('expense')], ['Income', categoryOptions('income')]] },
  { key: 'acc', label: 'Account', any: 'Any account', groups: [['', state.accounts.map(a => [a.id, accName(a)])]] },
  { key: 'type', label: 'Type', any: 'Any type', groups: [['', Object.entries(TYPES)]] },
];

function filterRow({ key, label, any, groups }) {
  const options = list => list.map(([value, text]) => `<option value="${esc(value)}" ${ui.f[key] === value ? 'selected' : ''}>${esc(text)}</option>`).join('');
  const all = groups.map(([title, list]) => (title ? `<optgroup label="${title}">${options(list)}</optgroup>` : options(list))).join('');
  return `<label class="frow"><span>${label}</span><select id="by-${key}" data-by="${key}"><option value="">${any}</option>${all}</select></label>`;
}
function filterTag({ key, groups }) {
  const chosen = groups.flatMap(([, list]) => list).find(([value]) => value === ui.f[key]);
  const label = chosen?.[1].replace('↳ ', '') || 'Filter';
  return `<button data-a="unfilter" data-id="${key}" aria-label="Remove filter: ${esc(label)}">${esc(label)}${svg('x')}</button>`;
}
function transactions() {
  const filters = filterList(), on = filters.filter(f => ui.f[f.key]);
  return `<div class="find"><label class="search-box">${svg('search')}<input type="search" id="search" aria-label="Search transactions" placeholder="Search" autocomplete="off" value="${esc(ui.search)}"></label><button data-a="filters" aria-expanded="${!!ui.filters}" aria-controls="filters">${svg('sliders')}Filter</button></div>
    <div class="card" id="filters" ${ui.filters ? '' : 'hidden'}>${filters.map(filterRow).join('')}</div>
    ${on.length && !ui.filters ? `<div class="tags">${on.map(filterTag).join('')}</div>` : ''}
    <div id="list">${transactionList()}</div>`;
}

function matchesFilters(t) {
  const { when, cat, acc, type } = ui.f, [start, end] = (when || '|').split('|');
  if (start && (t.date < start || t.date > end)) return false;
  if (cat && t.categoryId !== cat && !(t.categoryId && catOf(t.categoryId).parentId === cat)) return false;
  if (acc && t.accountId !== acc && t.toAccountId !== acc) return false;
  return !type || t.type === type;
}
function matchesSearch(t, text) {
  const category = catOf(t.categoryId);
  const words = [
    t.name, t.note, TYPES[t.type], toInput(t.amount),
    t.categoryId && category.name, parentOf(category)?.name,
    t.accountId && accName(accOf(t.accountId)), t.toAccountId && accName(accOf(t.toAccountId)),
    byId('debts', t.debtId)?.person,
  ];
  return words.some(word => word && String(word).toLowerCase().includes(text));
}
// Daily interest is one entry per account each month, on the latest day it was
// added, so it doesn't bury everything else.
function mergeInterest(list) {
  const merged = {}, out = [];
  for (const t of list) {
    if (t.type !== 'interest') { out.push(t); continue; }
    const key = t.date.slice(0, 7) + '|' + t.accountId;
    if (!merged[key]) out.push(merged[key] = { ...t, amount: 0, days: 0 });
    merged[key].amount += t.amount;
    merged[key].days++;
  }
  return out;
}
function foundTotals(list) {
  const total = (...types) => sum(list, t => (types.includes(t.type) ? t.amount : 0));
  const spent = total('expense'), cameIn = total('income', 'interest');
  const parts = [
    spent && `<span>Spent <b>${money(spent)}</b></span>`,
    cameIn && `<span>Money in <b>${money(cameIn)}</b></span>`,
    !spent && !cameIn && `<span>${plural(list.length, 'transaction')}</span>`,
  ].filter(Boolean).join('');
  return `<div class="card pad found"><div class="num">${parts}</div><button class="link" data-a="clearFilters">Clear</button></div>`;
}
function transactionList() {
  const text = ui.search.trim().toLowerCase(), filtering = text || Object.values(ui.f).some(Boolean);
  let list = state.tx.filter(matchesFilters).sort(newest);
  if (text) list = list.filter(t => matchesSearch(t, text));
  if (!list.length) {
    const clear = '<button class="btn soft" data-a="clearFilters">Clear filters</button>';
    return `<section>${filtering ? empty('🔎', 'No matches', 'Try fewer filters or a different search.', clear) : empty('🧾', 'No transactions yet', 'Everything you log will show up here.')}</section>`;
  }
  const entries = mergeInterest(list), shown = entries.slice(0, ui.limit);
  const months = [...new Set(shown.map(t => t.date.slice(0, 7)))];
  const monthBlock = m => section(monthYear(m + '-01'), byDay(shown.filter(t => t.date.startsWith(m)), true));
  const more = entries.length > ui.limit ? '<button class="btn soft wide" style="margin-top:16px" data-a="more">Show older</button>' : '';
  return (filtering ? foundTotals(list) : '') + months.map(monthBlock).join('') + more;
}
const refreshList = () => { $('#list').innerHTML = transactionList(); };

// ---------- Actions ----------
function openTransactions(filters = {}) {
  ui.listFrom = ui.tab;
  ui.summaryY = scrollY;
  resetFilters();
  ui.view = 'all';
  ui.f = filters;
  go('spending');
}
export const spendingActions = {
  view: d => {
    const goingBack = d.id === 'summary' && ui.view === 'all' && ui.listFrom === 'spending';
    resetFilters();
    if (d.id === 'all') ui.listFrom = '';
    ui.view = d.id;
    render();
    scrollTo(0, goingBack ? ui.summaryY : 0);
  },
  pick: d => {
    ui.anchor = d.id;
    render();
  },
  shift: d => {
    const month = L.monthPeriod(ui.anchor);
    ui.anchor = d.id < 0 ? L.addDays(month.start, -1) : L.addDays(month.end, 1);
    render();
  },
  transactions: () => openTransactions(),
  openCat: d => {
    // The Categories page has arrows too, and remembers its own.
    const list = ui.tab === 'categories' ? 'openSubs' : 'openCats', open = !ui[list].includes(d.id);
    ui[list] = open ? [...ui[list], d.id] : ui[list].filter(id => id !== d.id);
    // Changed in place, so it can slide open.
    $(`[data-a=openCat][data-id="${CSS.escape(d.id)}"]`).setAttribute('aria-expanded', open);
  },
  seeCat: d => openTransactions({ cat: d.id, when: `${d.start}|${d.end}` }),
  filters: () => {
    ui.filters = !ui.filters;
    render();
    $('[data-a=filters]').focus();
  },
  unfilter: d => {
    delete ui.f[d.id];
    ui.limit = 80;
    render();
  },
  clearFilters: () => {
    Object.assign(ui, { f: {}, search: '', limit: 80 });
    render();
  },
  more: () => {
    ui.limit += 100;
    refreshList();
  },
};
document.addEventListener('input', e => {
  if (e.target.id !== 'search') return;
  ui.search = e.target.value;
  refreshList();
});
document.addEventListener('change', e => {
  const key = e.target.dataset.by;
  if (!key) return;
  ui.f[key] = e.target.value;
  ui.limit = 80;
  render();
  $('#by-' + key).focus();
});

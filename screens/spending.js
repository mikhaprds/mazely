// Summary: a month by category, and the full list of transactions. (It's called `spending` in
// the code, its name in older versions.)
import * as L from '../logic.js';
import { $, esc, view } from '../ui/dom.js';
import { resetFilters, state, today, ui } from '../ui/state.js';
import { comeIn, redraw } from '../ui/redraw.js';
import { go, render } from '../ui/router.js';
import { day, money, monthYear, plural, shortMoney, shortMonth, shortMonthYear, signed, toInput, weekday } from '../ui/format.js';
import { accName, accOf, byId, catOf, newest, parentOf, sum } from '../ui/lookups.js';
import { catChip, colorOf, iconOf, iconSrc, ring, svg } from '../ui/icons.js';
import { byDay, card, empty, section, segmented, subHeader } from '../ui/parts.js';
import { calendar, donut } from '../ui/charts.js';
import { GLIDE, move } from '../ui/motion.js';

export function spendingScreen() {
  const all = ui.view === 'all';
  const tabs = segmented('view', [['summary', 'Overview'], ['all', 'Transactions']], ui.view);
  const filter = `<button class="icon-btn tool" data-a="filters" aria-expanded="${!!ui.filters}" aria-label="Filter">${svg('sliders')}</button>`;
  const tools = all ? `<button class="icon-btn tool" data-a="search" aria-label="Search">${svg('search')}</button>${filter}` : '';
  // The search field takes the title's place while it's open.
  const search = () => `<div class="top finding"><label class="search-box">${svg('search')}<input type="search" id="search" aria-label="Search transactions" placeholder="Search all months" autocomplete="off" enterkeyhint="search" value="${esc(ui.search)}"><button type="button" class="arrow" data-a="search" aria-label="Close search">${svg('x')}</button></label><div>${filter}</div></div>`;
  const header = all && ui.finding ? search() : all && ui.listFrom === 'budget' ? subHeader('Summary', '', 'the budget', tools, 'backToBudget') : `<div class="top"><h1>Summary</h1><div>${tools}</div></div>`;
  return header + tabs + (all ? transactions() : summary());
}

// The month, with arrows to the ones before and after it.
const monthPicker = (month, { first = false, last = month.end >= today } = {}) => `<div class="period"><button class="icon-btn" data-a="shift" data-id="-1" aria-label="Earlier" ${first ? 'disabled' : ''}>${svg('left')}</button><span>${monthYear(month.start)}</span><button class="icon-btn" data-a="shift" data-id="1" aria-label="Later" ${last ? 'disabled' : ''}>${svg('right')}</button></div>`;

// ---------- Overview ----------
// Outgoing is what was spent, and Incoming is what came in, each with its total for the month.
// Monthly has a bar for each month. Daily has a calendar, and everything under it is for the
// day chosen there.
const incoming = () => ui.flow === 'in';
const totalOf = totals => (incoming() ? totals.income + totals.interest : totals.spent);
const catsOf = totals => L.groupCats(incoming() ? totals.inByCat : totals.byCat, state.categories);
// With a plus if it came in, or a minus if it was spent.
const flowMoney = amount => money(incoming() ? amount : -amount, true);
function summary() {
  const month = L.monthPeriod(ui.anchor), daily = ui.span === 'day', inMonth = L.totals(state, month.start, month.end);
  const byDate = daily && L.amountByDay(state, month.start, month.end, incoming()), date = daily && chosenDay(month, byDate);
  const { start, end } = daily ? { start: date, end: date } : month, totals = daily ? L.totals(state, start, end) : inMonth, total = totalOf(totals);
  const tab = (id, label, amount) => `<button type="button" data-a="flow" data-id="${id}" aria-pressed="${ui.flow === id}"><span>${label}</span>${signed(amount)}</button>`;
  const tabs = `<div class="flow num">${tab('out', 'Outgoing', -inMonth.spent)}${tab('in', 'Incoming', inMonth.income + inMonth.interest)}</div>`;
  const head = `<div class="by"><b>${daily ? 'By day' : 'By month'}</b><button class="link" data-a="span" data-id="${daily ? 'month' : 'day'}">${daily ? 'See monthly' : 'See daily'}</button></div>`;
  const onDay = daily && `<div class="on-day"><b>${date === today ? 'Today' : weekday(date)}</b>${total ? signed(incoming() ? total : -total) : ''}</div>`;
  return `${monthPicker(month)}
    <div class="card pad summary">${tabs}${head}${daily ? calendar(month, byDate, date, incoming()) + onDay : monthBars(month)}</div>
    ${section('By category', total ? categoryList(totals, { start, end }) : nothing(daily && date))}`;
}
// `date` is the chosen day, if it's by day.
function nothing(date) {
  const when = date === today ? 'today' : 'on this day';
  if (incoming()) return date ? empty('🌤️', `Nothing came in ${when}`, 'Darker days in the calendar had more coming in.') : empty('🪙', 'Nothing came in yet', 'Tap the plus button to log income.');
  return date ? empty('🌤️', `Nothing spent ${when}`, 'Darker days in the calendar had more spending.') : empty('🧺', 'Nothing spent here yet', 'Tap the plus button to log an expense.');
}
// Today at first. In an older month, the last day with any.
function chosenDay({ start, end }, byDate) {
  const inMonth = date => date >= start && date <= end;
  if (inMonth(ui.day)) return ui.day;
  return inMonth(today) ? today : Object.keys(byDate).sort().at(-1) || end;
}
// Six months ending at the current one, or at the chosen one if it's older.
function monthBars(chosen) {
  let month = L.monthPeriod(today);
  const months = [month];
  while (months.length < 6 || months.at(-1).start > chosen.start) {
    month = L.monthPeriod(L.addDays(month.start, -1));
    months.push(month);
  }
  const bars = months.slice(-6).reverse().map(m => ({ start: m.start, amount: totalOf(L.totals(state, m.start, m.end)) }));
  const most = Math.max(1, ...bars.map(b => b.amount));
  const bar = ({ start, amount }) => `<button data-a="pick" data-id="${start}" aria-pressed="${start === chosen.start}" aria-label="${monthYear(start)}: ${money(amount)} ${incoming() ? 'came in' : 'spent'}"><span class="num">${amount ? shortMoney(amount) : ''}</span><i style="height:${amount / most * 100}px"></i><span>${shortMonth(start)}</span></button>`;
  return `<div class="bars">${bars.map(bar).join('')}</div>`;
}
// Categories from the most to the least, under a chart of the same thing. Each ring starts where
// the one above ended, like the slices do. Subcategories are always shown.
// Tapping one leaves only that category, with its transactions under it, until it's closed. It
// stays at the top of the screen while they scroll.
function categoryList(totals, { start, end }) {
  const list = catsOf(totals), all = totalOf(totals), open = openedCat(totals);
  const link = id => `data-a="seeCat" data-id="${esc(id)}"`, pressed = id => (open ? `aria-pressed="${id === ui.seenCat}"` : '');
  const line = (category, name, amount) => `<span class="with">${catChip(category)}<span>${esc(name)}</span></span><span class="num">${flowMoney(amount)}</span>`;
  // What isn't in a subcategory has the main category's icon.
  const subLines = c => c.subs.length && `<div class="sublist">${c.subs.map(s => `<button ${link(s.id)} ${pressed(s.id)}>${line(catOf(s.id), catOf(s.id).name, s.sum)}</button>`).join('')}${c.own ? `<div>${line(catOf(c.id), 'Other', c.own)}</div>` : ''}</div>`;
  let from = 0;
  const rows = list.map(c => {
    const category = catOf(c.id), share = c.sum / all, percent = share < .01 ? '&lt;1%' : `${Math.round(share * 100)}%`;
    const icon = ring(catChip(category), share, { start: from, label: incoming() ? 'of money in' : 'of spending', color: colorOf(category) });
    from += share;
    return `<button class="row" ${link(c.id)} ${pressed(c.id)}>${icon}<span class="grow"><span class="t">${esc(category.name)}</span><span class="s num">${percent}</span></span><span class="amt num">${flowMoney(c.sum)}</span></button>`;
  });
  const chart = donut(list.map(c => ({ share: c.sum / all, chip: catChip(catOf(c.id)), color: colorOf(catOf(c.id)), attrs: link(c.id), off: open && c.id !== open.id })));
  if (!open) return card(chart + list.map((c, i) => `<div class="cat">${rows[i]}${subLines(c) || ''}</div>`).join(''));
  const found = state.tx.filter(t => (incoming() ? L.cameIn(t) : t.type === 'expense') && !t.skip && t.date >= start && t.date <= end && [t.categoryId, catOf(t.categoryId).parentId].includes(ui.seenCat)).sort(newest);
  const close = `<button type="button" class="arrow" data-a="closeCat" aria-label="Close, and show all categories">${svg('x')}</button>`;
  return card(chart) + `<div class="chosen"><div class="pin"><div class="card"><div class="cat"><div class="head">${rows[list.findIndex(c => c.id === open.id)]}${close}</div></div></div></div>
    ${open.subs.length ? `<div class="card branch">${subLines(open)}</div>` : ''}<div class="lip"></div><div class="under">${byDay(found)}</div></div>`;
}
// The category that's open, with its totals. None if nothing in it is left.
const openedCat = totals => ui.seenCat && catsOf(totals).find(c => c.id === ui.seenCat || c.subs.some(s => s.id === ui.seenCat));
// The category and its subcategories glide from where they were tapped to the top, and back to
// their place when it's closed. The page itself is moved at once, so only they travel.
function showCat(id) {
  const mainId = parentOf(catOf(id || ui.seenCat))?.id || id || ui.seenCat, opening = !ui.seenCat;
  const rowOf = () => view.querySelector(`.cat .row[data-id="${CSS.escape(mainId)}"]`);
  const topOf = element => element.getBoundingClientRect().top;
  if (opening) ui.catsY = scrollY;
  const before = topOf(rowOf()), y = scrollY;
  ui.seenCat = id;
  render();
  const pin = $('.pin');
  if (pin) {
    const pinned = scrollY + topOf($('.chosen')) - parseFloat(getComputedStyle(pin).top);
    scrollTo(0, opening ? pinned : Math.min(y, pinned));
  } else scrollTo(0, ui.catsY);
  const row = rowOf(), cat = row.closest('.cat'), distance = before - topOf(row);
  // From far off the screen, it comes from just outside it.
  const from = Math.max(-120, Math.min(innerHeight, distance));
  if (Math.abs(from) > 1) for (const part of pin ? [pin.firstElementChild, $('.branch')] : [cat]) move(part, [{ transform: `translateY(${from}px)` }, { transform: 'none' }], 500, { easing: GLIDE });
  if (pin) return move($('.under'), [{ opacity: 0, transform: opening ? 'translateY(24px)' : 'none' }, { opacity: 1, transform: 'none' }], opening ? 500 : 200, { easing: GLIDE });
  for (const other of view.querySelectorAll('.donut, .cat')) if (other !== cat) move(other, [{ opacity: 0 }, { opacity: 1 }], 320);
}

// ---------- All transactions ----------
// One month at a time, until something is typed or a filter is chosen. That looks through every
// month, so the month and its arrows make room for what's found.
const everyMonth = () => !!ui.search.trim() || Object.values(ui.f).some(Boolean);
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
  const options = months.map(m => {
    const { start, end } = L.monthPeriod(m + '-01');
    return [`${start}|${end}`, shortMonthYear(start)];
  });
  // One day from the daily summary, or a budget's dates.
  const { when } = ui.f, [start, end] = (when || '|').split('|');
  if (when && !options.some(([value]) => value === when)) options.unshift([when, start === end ? day(start) : `${day(start)} – ${day(end)}`]);
  return options;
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
  ...(state.budgets.length ? [{ key: 'budget', label: 'Budget', any: 'Any budget', groups: [['', state.budgets.map(b => [b.id, b.name])]] }] : []),
  ...(state.goals.length ? [{ key: 'goal', label: 'Goal', any: 'Any goal', groups: [['', state.goals.map(g => [g.id, g.name])]] }] : []),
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
  const month = L.monthPeriod(ui.anchor);
  const ends = { first: !state.tx.some(t => t.date < month.start), last: month.end >= today && !state.tx.some(t => t.date > month.end) };
  return `<div id="month" ${everyMonth() ? 'hidden' : ''}>${monthPicker(month, ends)}</div>
    <div class="card" id="filters" ${ui.filters ? '' : 'hidden'}>${filters.map(filterRow).join('')}</div>
    ${on.length && !ui.filters ? `<div class="tags">${on.map(filterTag).join('')}</div>` : ''}
    <div id="list">${transactionList()}</div>`;
}

function matchesFilters(t) {
  const { when, cat, acc, type, budget, goal } = ui.f, [start, end] = (when || '|').split('|');
  if (budget && !L.inBudget(state, byId('budgets', budget) || {}, t)) return false;
  if (goal && t.goalId !== goal) return false;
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
function foundTotals(list) {
  const total = (...types) => sum(list, t => (types.includes(t.type) && !t.skip ? t.amount : 0));
  const spent = total('expense'), cameIn = total('income', 'interest');
  const parts = [
    spent && `<span>Outgoing ${signed(-spent)}</span>`,
    cameIn && `<span>Incoming ${signed(cameIn)}</span>`,
    !spent && !cameIn && `<span>${plural(list.length, 'transaction')}</span>`,
  ].filter(Boolean).join('');
  return `<div class="card pad found"><div class="num">${parts}</div><button class="link" data-a="clearFilters">Clear</button></div>`;
}
const more = entries => (entries.length > ui.limit ? '<button class="btn soft wide" style="margin-top:16px" data-a="more">Show older</button>' : '');
function transactionList() {
  const text = ui.search.trim().toLowerCase(), all = everyMonth(), { start, end } = L.monthPeriod(ui.anchor);
  let list = state.tx.filter(t => (all || (t.date >= start && t.date <= end)) && matchesFilters(t)).sort(newest);
  if (text) list = list.filter(t => matchesSearch(t, text));
  if (!list.length) {
    const clear = '<button class="btn soft" data-a="clearFilters">Clear filters</button>';
    if (!all && state.tx.length) return `<section>${empty('🧾', 'Nothing this month', 'The arrows go to other months.')}</section>`;
    return `<section>${all ? empty('🔎', 'No matches', 'Try fewer filters or a different search.', clear) : empty('🧾', 'No transactions yet', 'Everything you log will show up here.')}</section>`;
  }
  const shown = list.slice(0, ui.limit);
  // The month's name is already over the list when there's only one.
  if (!all) return `<div class="month">${byDay(shown, list)}</div>${more(list)}`;
  const months = [...new Set(shown.map(t => t.date.slice(0, 7)))];
  const monthBlock = m => section(monthYear(m + '-01'), byDay(shown.filter(t => t.date.startsWith(m)), list));
  return foundTotals(list) + months.map(monthBlock).join('') + more(list);
}
function refreshList() {
  const list = $('#list'), month = $('#month'), all = everyMonth();
  list.innerHTML = transactionList();
  if (month.hidden === all) return;
  month.hidden = all;
  move(list, [{ opacity: 0 }, { opacity: 1 }]);
}
// The search field grows out of the Search button, and shrinks back into it.
const SMALL = { clipPath: 'inset(0 0 0 calc(100% - 40px) round 20px)' }, FULL = { clipPath: 'inset(0 0 0 0 round 20px)' };
function openSearch() {
  ui.finding = true;
  render();
  $('#search').focus();
  move($('.search-box'), [SMALL, FULL], 320, { easing: GLIDE });
}
function closeSearch() {
  const done = () => {
    if (!ui.finding) return;
    Object.assign(ui, { finding: false, search: '', limit: 80 });
    render();
    $('[data-a=search]')?.focus({ preventScroll: true });
    move($('.top h1'), [{ opacity: 0 }, { opacity: 1 }]);
  };
  $('#search').blur();
  if (move($('.search-box'), [FULL, SMALL], 200, { easing: GLIDE, fill: 'forwards' })) setTimeout(done, 200);
  else done();
}

// ---------- Actions ----------
// What's different in another month. The chart and the arrows stay where they are.
const MONTH = '.period span, .calendar, .on-day, .flow b, .summary ~ *, #list';
function openTransactions(filters = {}) {
  ui.listFrom = ui.tab;
  ui.listFromY = scrollY;
  resetFilters();
  ui.view = 'all';
  ui.f = filters;
  go('spending');
}
export const spendingActions = {
  backToBudget: () => go('budget', ui.listFromY),
  view: d => {
    resetFilters();
    if (d.id === 'all') ui.listFrom = '';
    else if (ui.anchor > today) ui.anchor = today;
    Object.assign(ui, { view: d.id, seenCat: '' });
    render();
    scrollTo(0, 0);
    comeIn('.seg ~ *', d.id === 'all' ? 1 : -1);
  },
  pick: d => {
    const side = Math.sign(d.id.localeCompare(L.monthPeriod(ui.anchor).start));
    Object.assign(ui, { anchor: d.id, seenCat: '' });
    render();
    if (side) comeIn(MONTH, side);
  },
  shift: d => {
    const month = L.monthPeriod(ui.anchor);
    ui.anchor = d.id < 0 ? L.addDays(month.start, -1) : L.addDays(month.end, 1);
    Object.assign(ui, { seenCat: '', limit: 80 });
    render();
    comeIn(MONTH, +d.id);
    // Drawing it again takes the focus off the arrow.
    $(`[data-a=shift][data-id="${d.id}"]`)?.focus({ preventScroll: true });
  },
  // From Home, at the latest month with anything in it.
  transactions: () => {
    ui.anchor = state.tx.reduce((last, t) => (t.date <= today && t.date > last ? t.date : last), '') || today;
    openTransactions();
  },
  search: () => (ui.finding ? closeSearch() : openSearch()),
  // Tapping it again closes it, or goes from a subcategory to all of its category.
  seeCat: d => showCat(ui.seenCat === d.id ? catOf(d.id).parentId || '' : d.id),
  closeCat: () => showCat(''),
  flow: d => {
    if (d.id === ui.flow) return;
    Object.assign(ui, { flow: d.id, seenCat: '' });
    render();
    comeIn('.flow ~ *, .summary ~ *', d.id === 'in' ? 1 : -1);
    $(`[data-a=flow][data-id=${d.id}]`)?.focus({ preventScroll: true });
  },
  span: d => {
    Object.assign(ui, { span: d.id, seenCat: '' });
    render();
    comeIn('.summary, .summary ~ *');
    $(`[data-a=span][data-id=${d.id}]`)?.focus({ preventScroll: true });
  },
  seeDay: d => {
    const side = Math.sign(d.id.localeCompare(view.querySelector('.calendar [aria-pressed=true]')?.dataset.id || d.id));
    Object.assign(ui, { day: d.id, seenCat: '' });
    render();
    if (side) comeIn('.on-day, .summary ~ *', side);
    $(`[data-a=seeDay][data-id="${d.id}"]`)?.focus({ preventScroll: true });
  },
  seeBudgetCat: d => openTransactions({ cat: d.id, when: d.when, budget: d.budget }),
  filters: () => {
    ui.filters = !ui.filters;
    render();
    move($('#filters:not([hidden])'), [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }]);
    $('[data-a=filters]').focus();
  },
  unfilter: d => {
    delete ui.f[d.id];
    ui.limit = 80;
    redraw();
  },
  clearFilters: () => {
    resetFilters();
    redraw();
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
// The keyboard's Search button puts it away, so what's found can be seen.
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.id === 'search') e.target.blur(); });
document.addEventListener('change', e => {
  const key = e.target.dataset.by;
  if (!key) return;
  ui.f[key] = e.target.value;
  ui.limit = 80;
  render();
  $('#by-' + key).focus();
});

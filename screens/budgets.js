// Budgets: how much to spend in a month, a week, between paydays, or on one thing. The list is
// a page of its own, and each one has a page.
import * as L from '../logic.js';
import { esc } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { comeIn, redraw } from '../ui/redraw.js';
import { open } from '../ui/router.js';
import { day, money, plural, shortMoney, shortMonth, weekday } from '../ui/format.js';
import { accName, accounts, byId, catOf, mainCats, newest } from '../ui/lookups.js';
import { accChip, catChip, iconBtn, iconChip, iconOf, svg } from '../ui/icons.js';
import { card, empty, figure, muted, section, subHeader, track, txRow } from '../ui/parts.js';
import { lineChart } from '../ui/charts.js';
import { close } from '../ui/sheet.js';
import { openForm } from '../ui/form.js';

const PERIODS = [['monthly', 'Monthly'], ['payday', 'Every payday'], ['weekly', 'Weekly'], ['yearly', 'Yearly'], ['once', 'One time']];
const ended = b => b.period === 'once' && b.end < today;
const dates = ({ start, end }) => `${day(start)} – ${day(end)}`;
export const activeBudgets = () => state.budgets.filter(b => !ended(b));

// ---------- All of them ----------
export function budgetsScreen() {
  // An empty one has its own button instead.
  const header = subHeader('Budgets', ui.pageFrom, ui.pageFrom === 'settings' ? 'Settings' : 'Home', state.budgets.length ? iconBtn('plus', 'editBudget', '', 'Add a budget') : '');
  if (!state.budgets.length) {
    return header + `<section>${empty('🎯', 'No budgets yet', 'Choose how much to spend each month, each payday, or on one trip, and see what\'s left.', '<button class="btn" data-a="editBudget">Add a budget</button>')}</section>`;
  }
  const active = activeBudgets(), past = state.budgets.filter(ended);
  return header + (active.length ? `<section>${budgetCard(active)}</section>` : '') + (past.length ? section('Ended', budgetCard(past)) : '');
}
export const budgetCard = list => card(list.map(budgetRow).join(''));
function budgetRow(b) {
  const { spent, left, daysLeft } = L.budgetInfo(state, b, today), over = left < 0;
  const time = daysLeft ? `, <span class="keep">${daysLeft === 1 ? 'last day' : `${daysLeft} days left`}</span>` : '';
  return `<button class="row progress" data-a="budget" data-id="${esc(b.id)}">${iconChip(iconOf(b))}<span class="grow"><span class="t">${esc(b.name)}</span><span class="s num">${money(spent)} of ${money(b.amount)}${time}</span></span><span class="amt num ${over ? 'bad' : ''}">${money(Math.abs(left))}<small>${over ? 'over' : 'left'}</small></span>${track(spent / b.amount * 100)}</button>`;
}

// ---------- One budget ----------
export function budgetScreen() {
  const b = byId('budgets', ui.id), info = L.budgetInfo(state, b, today, ui.budgetDay || today), { spent, left, start, end, now } = info;
  const repeats = b.period !== 'once';
  const period = repeats
    ? `<div class="period"><button class="icon-btn" data-a="budgetShift" data-id="-1" aria-label="Earlier">${svg('left')}</button><span>${dates(info)}</span><button class="icon-btn" data-a="budgetShift" data-id="1" aria-label="Later" ${end >= today ? 'disabled' : ''}>${svg('right')}</button></div>`
    : `<div class="period one"><span>${dates(info)}</span></div>`;
  const perDay = info.perDay ? `<br>${money(Math.floor(info.perDay / 100) * 100 || info.perDay)} a day for ${plural(info.daysLeft, 'day')}` : '';
  const top = figure(`<span class="${left < 0 ? 'bad' : ''}">${money(Math.abs(left))}</span>`, muted(`${left < 0 ? 'over' : 'left of'} ${money(b.amount)}${perDay}`));
  const list = [...info.list].sort(newest);
  const hint = b.mode === 'added' ? 'To add something, choose this budget when you log an expense.' : 'What you spend shows up here by itself.';
  return subHeader(esc(b.name), '', 'the last screen', iconBtn('edit', 'editBudget', b.id, 'Edit budget'), 'back')
    + period + top
    + (spent || now ? card(`<div class="pad-in">${pace(b, info)}</div>`) : '')
    + categories(b, info)
    + history(b, start)
    + (list.length ? section('Transactions', card(list.map(t => txRow(t, { date: true })).join(''))) : `<section>${empty('🧺', 'Nothing spent here yet', hint)}</section>`);
}
// What was spent so far, against spending the same amount every day.
function pace(b, { list, start, end, days, spent }) {
  const last = end < today ? end : today, byDay = {};
  for (const t of list) byDay[t.date] = (byDay[t.date] || 0) + t.amount;
  const points = [{ at: 0, value: 0, label: day(start), amount: money(0) }];
  let total = 0;
  for (let date = start, n = 1; date <= last; date = L.addDays(date, 1), n++) {
    total += byDay[date] || 0;
    points.push({ at: n / days, value: total, label: weekday(date), amount: money(total) });
  }
  const even = Math.round(b.amount * (points.length - 1) / days), ahead = spent - even;
  const how = Math.abs(ahead) < b.amount * .02 ? 'Right on pace' : `${money(Math.round(Math.abs(ahead) / 100) * 100)} ${ahead > 0 ? 'ahead of' : 'under'} an even pace`;
  return `<div class="key"><span><i></i>Spent</span><span><i class="even"></i>Even pace</span><b class="${ahead > 0 && ahead >= b.amount * .02 ? 'bad' : ''}">${last < end ? how : ''}</b></div>`
    + lineChart({ points, pace: b.amount, zero: true, ends: [day(start), day(end)], about: `${money(spent)} spent of ${money(b.amount)}. ${how}.` });
}
// Every category with spending or a limit, from most to least spent.
function categories(b, { byCat, spent, start, end }) {
  const limits = b.limits || {}, groups = L.groupCats(byCat, state.categories);
  for (const id of Object.keys(limits)) if (!groups.some(g => g.id === id)) groups.push({ id, sum: 0 });
  const side = `<button class="link" data-a="limits" data-id="${esc(b.id)}">${Object.keys(limits).length ? 'Edit limits' : 'Set limits'}</button>`;
  if (!groups.length) return '';
  const rows = groups.map(({ id, sum }) => {
    const limit = limits[id], over = limit && sum > limit, share = spent ? sum / spent * 100 : 0;
    const note = limit ? `${money(Math.abs(limit - sum))} ${over ? 'over' : 'left of'} ${over ? 'its ' + money(limit) + ' limit' : money(limit)}` : share && share < 1 ? '&lt;1%' : `${Math.round(share)}%`;
    return `<button class="row${limit ? ' progress' : ''}" data-a="seeBudgetCat" data-id="${esc(id)}" data-budget="${esc(b.id)}" data-when="${start}|${end}">${catChip(catOf(id))}<span class="grow"><span class="t">${esc(catOf(id).name)}</span><span class="s num ${over ? 'bad' : ''}">${note}</span></span><span class="amt num ${over ? 'bad' : ''}">${money(sum)}</span>${limit ? track(sum / limit * 100) : ''}</button>`;
  });
  return section('By category', card(rows.join('')), side);
}
function history(b, chosen) {
  const list = L.budgetHistory(state, b, today);
  if (list.length < 2) return '';
  const most = Math.max(b.amount, ...list.map(x => x.spent)), name = x => (b.period === 'yearly' ? x.start.slice(0, 4) : b.period === 'monthly' && x.start.endsWith('-01') ? shortMonth(x.start) : day(x.start));
  const bar = x => `<button data-a="budgetPick" data-id="${x.start}" aria-pressed="${x.start === chosen}" aria-label="${dates(x)}: ${money(x.spent)} of ${money(b.amount)}"><span class="num ${x.spent > b.amount ? 'bad' : ''}">${x.spent ? shortMoney(x.spent) : ''}</span><i style="height:${x.spent / most * 100}px"></i><span>${name(x)}</span></button>`;
  return section('Past periods', `<div class="card pad"><div class="bars past" style="--line-at:${b.amount / most * 100}px">${list.map(bar).join("")}</div><p class="hint">The line is your ${money(b.amount)} budget.</p></div>`);
}

// ---------- Add or edit ----------
function budgetForm(b) {
  const own = accounts(), all = mainCats('expense'), scopeOf = x => (!x.cats?.length ? 'all' : x.except ? 'except' : 'only');
  const month = L.monthPeriod(today), counts = v => (v.mode || b?.mode) !== 'added', once = v => v.period === 'once';
  const values = { icon: '💰', mode: 'all', period: 'monthly', start: month.start, end: L.addDays(today, 7), cats: [], accounts: [], scope: 'all', ...b, ...(b && { scope: scopeOf(b) }) };
  // Removed ones that are still chosen stay on the list.
  const kept = all.concat(state.categories.filter(c => c.archived && values.cats.includes(c.id)));
  openForm({
    page: true,
    title: b ? 'Edit budget' : 'Add budget',
    values,
    focus: b ? null : 'name',
    fields: [
      { group: 'entry', fields: [
        { key: 'icon', type: 'icon', small: true, optional: true },
        { key: 'name', label: 'Name', type: 'text', maxLength: 40, placeholder: 'Monthly spending', hideLabel: true },
        { key: 'amount', label: 'Amount in pesos', type: 'money', required: true, big: true, placeholder: '0', hideLabel: true },
      ] },
      ...(b ? [] : [{ key: 'mode', label: 'What counts', type: 'seg', options: [['all', 'Everything I spend'], ['added', 'Only what I add']], hint: 'Only what I add is best for one thing, like a trip or a party.' }]),
      { key: 'period', label: 'How often', type: 'pills', options: PERIODS },
      [
        { key: 'start', label: 'Starts on', type: 'date', showIf: v => v.period !== 'payday' },
        { key: 'end', label: 'Ends on', type: 'date', showIf: once },
      ],
      { key: 'paydays', type: 'html', showIf: v => v.period === 'payday', html: `<p class="hint">Starts over on your paydays: day ${state.settings.paydays.join(' and day ')} of the month.</p>` },
      { key: 'scope', label: 'Categories', type: 'seg', options: [['all', 'All'], ['only', 'Only some'], ['except', 'All except']], showIf: counts },
      { key: 'cats', label: 'Which categories', hideLabel: true, type: 'many', options: kept.map(c => [c.id, c.name, catChip(c)]), showIf: v => counts(v) && v.scope !== 'all' },
      ...(own.length > 1 ? [{ key: 'accounts', label: 'Only paid with (optional)', type: 'many', optional: true, options: own.map(a => [a.id, accName(a), accChip(a)]), hint: 'Leave these off to count every account.', showIf: counts }] : []),
    ],
    check: v => (once(v) && v.end <= v.start ? { end: 'Pick a day after the start.' } : {}),
    danger: b && { label: 'Delete budget', run: () => removeBudget(b) },
    save: v => commit(() => {
      const item = b || { id: L.uid(), limits: {} };
      Object.assign(item, {
        name: v.name,
        icon: v.icon,
        amount: v.amount,
        mode: v.mode || item.mode,
        period: v.period,
        start: v.start || item.start || month.start,
        end: v.end || '',
        cats: v.cats || [],
        except: v.scope === 'except',
        accounts: v.accounts || [],
      });
      if (!b) state.budgets.push(item);
      ui.budgetDay = '';
    }, b ? 'Changes saved' : `${v.name} added`),
  });
}
function removeBudget(b) {
  close();
  if (ui.tab === 'budget') ui.tab = ui.from;
  commit(() => {
    state.budgets = state.budgets.filter(x => x !== b);
    for (const t of state.tx) if (t.budgetId === b.id) delete t.budgetId;
  }, 'Budget deleted. Its transactions stay.');
}
function limitsForm(b) {
  const counted = mainCats('expense').filter(c => b.mode === 'added' || !b.cats?.length || b.cats.includes(c.id) !== !!b.except);
  const field = c => ({ key: 'limit-' + c.id, label: esc(c.name), type: 'money', placeholder: 'No limit' }), fields = [];
  for (let i = 0; i < counted.length; i += 2) fields.push(counted.slice(i, i + 2).map(field));
  openForm({
    page: true,
    title: 'Category limits',
    values: Object.fromEntries(counted.map(c => ['limit-' + c.id, b.limits?.[c.id]])),
    fields: [{ key: 'about', type: 'html', html: `<p class="hint">The most to spend on each one, out of ${money(b.amount)}.</p>` }, ...fields],
    save: v => commit(() => {
      b.limits = Object.fromEntries(counted.map(c => [c.id, v['limit-' + c.id]]).filter(([, amount]) => amount));
    }, 'Limits saved'),
  });
}

export const budgetActions = {
  budget: d => {
    ui.budgetDay = '';
    open('budget', d.id);
  },
  editBudget: d => budgetForm(d.id && byId('budgets', d.id)),
  limits: d => limitsForm(byId('budgets', d.id)),
  budgetPick: d => {
    const side = Math.sign(d.id.localeCompare(ui.budgetDay || today));
    ui.budgetDay = d.id;
    redraw();
    comeIn('.period span', side);
  },
  budgetShift: d => {
    const { start, end } = L.budgetPeriod(byId('budgets', ui.id), ui.budgetDay || today, state.settings.paydays);
    ui.budgetDay = d.id < 0 ? L.addDays(start, -1) : L.addDays(end, 1);
    redraw();
    comeIn('.period span', +d.id);
  },
};

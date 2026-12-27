// Pieces of the page used on more than one screen.
import * as L from '../logic.js';
import { esc } from './dom.js';
import { state, today } from './state.js';
import { day, dueFull, money, overdue, plural, weekday, when } from './format.js';
import { accName, accOf, byId, catOf, isCardFee, isCardPlan, nameOf, parentOf, providerOf, splitPlan, sum } from './lookups.js';
import { accChip, catChip, colorOf, dueChip, emoji, iconBtn, iconOf, iconSrc, svg, tint } from './icons.js';

// ---------- Basics ----------
// `note` is plain text, or { html } for badges.
// `late` makes the note and the amount red; `smallLate`, the amount and what's under it.
export function row({ action, id, chip, title, note, amount, small, late, smallLate, tone = late || smallLate ? 'bad' : '' }) {
  const under = note?.html ? `<span class="s tags-in">${note.html}</span>` : note ? `<span class="s ${late ? 'bad' : ''}">${esc(note)}</span>` : '';
  return `<button class="row" data-a="${action}" data-id="${esc(id)}">${chip}<span class="grow"><span class="t">${esc(title)}</span>${under}</span><span class="amt num ${tone}">${amount}${small ? `<small${smallLate ? ' class="late"' : ''}>${esc(small)}</small>` : ''}</span></button>`;
}
export const track = percent => `<span class="track"><i style="width:${Math.max(0, Math.min(100, percent))}%"></i></span>`;
export const empty = (icon, title, text, button = '') => `<div class="card empty"><div class="e" aria-hidden="true">${icon}</div><h3>${title}</h3><p class="muted">${text}</p>${button}</div>`;
// A titled group of rows. `side` is shown at the right end of the title.
export const section = (title, content, side = '') => `<section><div class="sec"><h2>${title}</h2>${side}</div>${content}</section>`;
export const card = content => `<div class="card">${content}</div>`;
// A switch between a few choices: [[id, label], …]
export const segmented = (action, choices, current) => `<div class="seg">${choices.map(([id, label]) => `<button data-a="${action}" data-id="${id}" aria-pressed="${current === id}">${label}</button>`).join('')}</div>`;
// The header of a page that has a back button.
export const subHeader = (title, backTo, backLabel, extra = '', action = 'tab') => `<div class="top sub"><div class="lead-in">${iconBtn('left', action, backTo, 'Back to ' + backLabel)}<h1>${title}</h1></div>${extra ? `<div>${extra}</div>` : ''}</div>`;

// The arrow that opens a category's subcategories.
export const openArrow = (c, open) => `<button class="arrow" data-a="openCat" data-id="${esc(c.id)}" aria-expanded="${open}" aria-label="${esc(c.name)} subcategories">${svg('down')}</button>`;

// ---------- Details ----------
// The top of anything's own page or pop-up: the amount, and what it is or when it's due.
// `more` goes under that.
export const figure = (amount, status, more = '') => `<div class="figure"><b class="num">${amount}</b>${status}${more}</div>`;
export const muted = text => `<span class="muted">${text}</span>`;
export const doneTag = text => `<span class="done">${svg('check')}${text}</span>`;
export const dueStatus = date => (date < today ? `<span class="bad">${dueFull(date)}</span>` : muted(dueFull(date)));
// The details under it: what each one is on the left, and its value on the right. Each can
// have smaller text under it, and one with an `action` can be tapped.
export function details(lines) {
  const small = (text, tone = '') => (text ? `<small class="${tone}">${text}</small>` : '');
  const line = ({ label, note, value, under, tone, action, id }) => {
    const content = `<span>${label}${small(note, tone)}</span><span class="value num ${tone || ''}"><span>${value}</span>${small(under)}</span>`;
    return action ? `<button type="button" data-a="${action}" data-id="${esc(id)}">${content}</button>` : `<div>${content}</div>`;
  };
  return `<div class="card details">${lines.filter(Boolean).map(line).join('')}</div>`;
}
export const accLabel = a => accChip(a) + esc(accName(a));

// ---------- Badges ----------
export const withIcon = c => (iconSrc(iconOf(c)) ? `${catChip(c)}<span>${esc(c.name)}</span>` : `<span class="mini">${esc(iconOf(c))}</span><span>${esc(c.name)}</span>`);
export const accTag = a => `<span class="tag tinted" ${tint(colorOf(a))}>${accChip(a)}<span>${esc(accName(a))}</span></span>`;

// A row with a button between its icon and its name.
export const withButton = (line, button) => `<div class="and-icon">${line}${button}</div>`;

// ---------- Transactions ----------
// Rows stay short: the icon is the main category, a badge has the subcategory, and
// the time is on the transaction's own page. `date` adds the date, for lists without day headings.
// `here` is the account whose page this is on, so it isn't repeated on every row.
// Money lent or borrowed has a button to collect it or pay it back, unless it's `settling`
// already: that utang is what's open.
export function txRow(t, { date = false, here, settling = false } = {}) {
  const account = accOf(t.accountId);
  const accountTag = account.id && account.id === here ? '' : accTag(account);
  const uncounted = t.skip ? '<span class="tag"><span>Not counted</span></span>' : '';
  const note = (tags = accountTag) => ({ html: (date ? `<span>${esc(day(t.date))}</span>` : '') + tags + uncounted });
  const base = { action: 'tx', id: t.id };

  if (t.type === 'expense' || t.type === 'income') {
    const category = catOf(t.categoryId), main = parentOf(category), name = nameOf(t), income = t.type === 'income';
    // The subcategory needs no badge when it's already the title.
    const same = !name || name.trim().toLowerCase() === category.name.toLowerCase();
    const sub = main && !same ? `<span class="tag tinted" ${tint(colorOf(category))}>${withIcon(category)}</span>` : '';
    return row({
      ...base,
      chip: catChip(sub ? main : category),
      title: name || category.name,
      note: note(sub + accountTag),
      amount: money(income ? t.amount : -t.amount, true),
      tone: income ? 'good' : 'bad',
    });
  }
  if (t.type === 'transfer') {
    // The arrows say it's a transfer. Lists show both accounts, the first as just its logo so it
    // all fits on one line. An account's own page only shows the other one.
    const to = accOf(t.toAccountId);
    const joined = (before, a) => `<span class="to">${before}${accTag(a)}</span>`;
    let tags = `<span class="from">${accChip(account)}<span class="vh">${esc(accName(account))} to</span></span>` + joined(svg('right'), to);
    if (here) tags = t.toAccountId === here ? joined('from', account) : joined('to', to);
    return row({
      ...base,
      chip: emoji(svg('swap')),
      title: nameOf(t) || (to.type === 'card' ? `${to.name} bill` : 'Transfer'),
      note: note(tags),
      amount: money(t.amount),
    });
  }
  if (t.type === 'debt') {
    const debt = byId('debts', t.debtId), person = debt?.person || 'someone', gotMoney = t.sign > 0;
    const title = t.role === 'start'
      ? (gotMoney ? `Borrowed from ${person}` : `Lent to ${person}`)
      : (gotMoney ? `${person} paid you back` : `Paid back ${person}`);
    const line = row({
      ...base,
      chip: emoji('🤝'),
      title,
      note: note(t.accountId ? accountTag : '<span>No account</span>'),
      amount: money(t.sign * t.amount, true),
      tone: gotMoney ? 'good' : 'bad',
    });
    const open = t.role === 'start' && !settling && debt && L.debtLeft(state, debt) > 0;
    if (!open) return line;
    const button = iconBtn(gotMoney ? 'pay' : 'collect', 'payDebt', debt.id, gotMoney ? `Pay back ${person}` : `Collect payment from ${person}`);
    return withButton(line, button);
  }
  if (t.type === 'adjust') {
    const tone = t.amount > 0 ? 'good' : t.amount < 0 ? 'bad' : '';
    return row({ ...base, chip: emoji('⚖️'), title: 'Balance corrected', note: note(), amount: money(t.amount, true), tone });
  }
  return row({
    action: 'account',
    id: t.accountId,
    chip: emoji('🌱'),
    title: t.days > 1 ? `Interest for ${plural(t.days, 'day')}` : 'Interest',
    note: note(),
    amount: money(t.amount, true),
    tone: 'good',
  });
}
// What's in a card's payment, the newest first. Only the first few show until the rest are asked for.
export function billItems({ cycle, isLast, items, before, fees, paid }) {
  const line = (chip, title, note, amount) => `<div class="row">${chip}<span class="grow"><span class="t">${esc(title)}</span>${note ? `<span class="s">${esc(note)}</span>` : ''}</span><span class="amt num">${money(amount)}</span></div>`;
  const entry = ({ tx, amount }) => {
    const category = catOf(tx.categoryId), fixed = tx.type === 'adjust';
    return line(fixed ? emoji('⚖️') : catChip(category), fixed ? 'Balance corrected' : nameOf(tx) || category.name, day(tx.date), amount);
  };
  const rows = [
    ...fees.map(r => line(catChip(catOf(r.categoryId)), r.name, day(r.next), r.amount)),
    ...items.map(entry),
    ...(before ? [line(emoji('🧾'), 'Owed from before', '', before)] : []),
  ];
  const first = rows.length > 7 ? 5 : rows.length, more = rows.length - first;
  const rest = more ? `<div id="bill-rest" hidden>${rows.slice(first).join('')}</div><button type="button" class="more-items" data-a="moreItems">Show ${more} more</button>` : '';
  const settled = paid ? line(emoji(svg('swap')), 'Already paid', '', -paid) : '';
  return `<fieldset class="field items"><legend>${cycle.about ? 'Around ' : ''}${day(cycle.statement)} statement${isLast ? '' : ' so far'}</legend><div class="card">${rows.slice(0, first).join('')}${rest}${settled}</div></fieldset>`;
}
// Interest is one entry per account each month, on the latest day it was
// added, so it doesn't bury everything else.
export function mergeInterest(list) {
  const merged = {}, out = [];
  for (const t of list) {
    if (t.type !== 'interest') { out.push(t); continue; }
    const key = t.date.slice(0, 7) + '|' + t.accountId;
    if (!merged[key]) out.push(merged[key] = { ...t, amount: 0, days: 0 });
    merged[key].amount += t.amount;
    merged[key].days += t.days || 1;
  }
  return out;
}
// A heading and a card for each day.
export function byDay(list, showTotals) {
  const heading = date => (date === today ? 'Today' : date === L.addDays(today, -1) ? 'Yesterday' : weekday(date));
  return [...new Set(list.map(t => t.date))].map(date => {
    const items = list.filter(t => t.date === date), buys = items.filter(t => t.type === 'expense' && !t.skip);
    const total = showTotals && buys.length > 1 ? `<span class="num">${money(sum(buys, t => t.amount))} spent</span>` : '';
    return `<div class="dayhead"><span>${heading(date)}</span>${total}</div>${card(items.map(t => txRow(t)).join(''))}`;
  }).join('');
}

// ---------- Things that are due ----------
export const dueName = due => (due.kind === 'debt' ? `Pay back ${due.name}` : due.name);
const OPEN_ACTION = { recurring: 'bill', plan: 'plan', later: 'openLater', debt: 'debt', card: 'account' };
const PAY_ACTION = { recurring: 'confirm', plan: 'payPlan', later: 'payLater', debt: 'payDebt', card: 'payCard' };
// Rows with a button to pay each one, or to collect it, which opens a short form first. Tapping the
// row itself opens what's due.
export function doneRow(due, note = due.income ? `Expected ${when(due.date)}` : dueText(due)) {
  let label = 'Mark as paid';
  if (due.income) label = 'Mark as received';
  else if (due.kind === 'recurring' && isCardFee(byId('recurring', due.id))) label = 'Mark as charged';
  const button = iconBtn(due.income ? 'collect' : 'pay', PAY_ACTION[due.kind], due.id, `${label}: ${dueName(due)}`);
  return withButton(dueRow(due, note), button);
}
// A card's date can be a guess, until the real one is typed in.
export const dueText = due => `Due ${due.about ? `around ${day(due.date)}` : when(due.date)}`;
export const dueNow = need => (need.length ? section('Due now', card(joinLater(need, true).map(doneRow).join(''))) : '');
// Tapping it opens what's due, where it can be paid. Income is never late.
export function dueRow(due, note = day(due.date)) {
  const late = due.date < today && !due.income;
  // Anything on a pay later account opens that account's page.
  const provider = due.kind === 'later' ? due.name : due.kind === 'plan' && !isCardPlan(byId('plans', due.id)) && providerOf(byId('plans', due.id));
  return row({ action: OPEN_ACTION[provider ? 'later' : due.kind], id: provider || due.id, chip: dueChip(due), title: dueName(due), note: late ? overdue(due.date) : note, amount: money(due.amount), small: due.small, late });
}
// Installments on the same pay later account are paid together, so they show as
// one bill: per due date, or all in one if they're due now.
export function joinLater(list, now) {
  const out = [], bills = {};
  for (const due of list) {
    const provider = due.kind === 'plan' && splitPlan(byId('plans', due.id))[0];
    if (!provider) { out.push(due); continue; }
    const key = now ? provider : provider + due.date;
    if (!bills[key]) out.push(bills[key] = { provider, dues: [] });
    bills[key].dues.push(due);
  }
  return out.map(x => {
    if (!x.dues) return x;
    const [first] = x.dues;
    if (x.dues.length === 1 && !now) return first;
    return {
      kind: 'later',
      id: (now ? today : first.date) + x.provider,
      name: x.provider,
      items: new Set(x.dues.map(d => d.id)).size,
      date: first.date,
      amount: sum(x.dues, d => d.amount),
    };
  });
}

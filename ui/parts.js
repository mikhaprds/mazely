// Pieces of the page used on more than one screen.
import * as L from '../logic.js';
import { esc } from './dom.js';
import { today } from './state.js';
import { day, money, plural, timeText, weekday, when } from './format.js';
import { accName, accOf, byId, catOf, isCardFee, nameOf, parentOf, splitPlan, sum } from './lookups.js';
import { accChip, catChip, dueChip, emoji, iconBtn, iconOf, iconSrc } from './icons.js';

// ---------- Basics ----------
// `note` is plain text, or { html } for badges.
export function row({ action, id, chip, title, note, amount, small, tone = '' }) {
  const under = note?.html ? `<span class="s tags-in">${note.html}</span>` : note ? `<span class="s">${esc(note)}</span>` : '';
  return `<button class="row" data-a="${action}" data-id="${esc(id)}">${chip}<span class="grow"><span class="t">${esc(title)}</span>${under}</span><span class="amt num ${tone}">${amount}${small ? `<small>${esc(small)}</small>` : ''}</span></button>`;
}
export const track = percent => `<span class="track"><i style="width:${Math.max(0, Math.min(100, percent))}%"></i></span>`;
export const empty = (icon, title, text, button = '') => `<div class="card empty"><div class="e" aria-hidden="true">${icon}</div><h3>${title}</h3><p class="muted">${text}</p>${button}</div>`;
// A titled group of rows. `side` is shown at the right end of the title.
export const section = (title, content, side = '') => `<section><div class="sec"><h2>${title}</h2>${side}</div>${content}</section>`;
export const card = content => `<div class="card">${content}</div>`;
// A switch between a few choices: [[id, label], …]
export const segmented = (action, choices, current) => `<div class="seg">${choices.map(([id, label]) => `<button data-a="${action}" data-id="${id}" aria-pressed="${current === id}">${label}</button>`).join('')}</div>`;
// The header of a page that has a back button.
export const subHeader = (title, backTo, backLabel, extra = '') => `<div class="top sub"><div class="lead-in">${iconBtn('left', 'tab', backTo, 'Back to ' + backLabel)}<h1>${title}</h1></div>${extra ? `<div>${extra}</div>` : ''}</div>`;

// ---------- Badges ----------
export const withIcon = c => (iconSrc(iconOf(c)) ? `${catChip(c)}<span>${esc(c.name)}</span>` : `<span>${esc(`${iconOf(c)} ${c.name}`)}</span>`);
const accTag = a => `<span class="tag">${accChip(a)}<span>${esc(accName(a))}</span></span>`;
// Leaves out the icon when it's already the big one on the row.
function catTag(c, bigIcon) {
  if (!c) return '';
  return `<span class="tag">${iconOf(c) === bigIcon ? `<span>${esc(c.name)}</span>` : withIcon(c)}</span>`;
}

// ---------- Transactions ----------
// `date` adds the date, for lists without day headings. `here` is the account whose
// page this is on, so its own badge isn't repeated on every row.
export function txRow(t, { date = false, here } = {}) {
  const account = accOf(t.accountId);
  const accountTag = account.id && account.id === here ? '' : accTag(account);
  const note = (text, tags = accountTag) => {
    const words = [date && day(t.date), text].filter(Boolean).join(', ');
    return { html: (words ? `<span>${esc(words)}</span>` : '') + tags };
  };
  const base = { action: 'tx', id: t.id, small: t.days > 1 ? '' : timeText(t) };

  if (t.type === 'expense' || t.type === 'income') {
    const category = catOf(t.categoryId), main = parentOf(category), name = nameOf(t);
    // Named: the main category is the big icon and the subcategory is the badge.
    const big = (name && main) || category;
    const income = t.type === 'income';
    return row({
      ...base,
      chip: catChip(big),
      title: name || category.name,
      note: note('', catTag(name ? category : main, iconOf(big)) + accountTag),
      amount: money(income ? t.amount : -t.amount, true),
      tone: income ? 'good' : 'bad',
    });
  }
  if (t.type === 'transfer') {
    const to = accOf(t.toAccountId), name = nameOf(t);
    return row({
      ...base,
      chip: byId('accounts', t.toAccountId) ? accChip(to) : emoji('↔️'),
      title: name || `${to.type === 'card' ? 'Paid' : 'To'} ${accName(to)}`,
      note: name
        ? note('', `${accTag(account)}<span>to</span>${accTag(to)}`)
        : note(date ? '' : 'From', (date ? '<span>from</span>' : '') + accTag(account)),
      amount: money(t.amount),
    });
  }
  if (t.type === 'debt') {
    const person = byId('debts', t.debtId)?.person || 'someone', gotMoney = t.sign > 0;
    const title = t.role === 'start'
      ? (gotMoney ? `Borrowed from ${person}` : `Lent to ${person}`)
      : (gotMoney ? `${person} paid you back` : `Paid back ${person}`);
    return row({
      ...base,
      chip: emoji('🤝'),
      title,
      note: t.accountId ? note('') : note('No account', ''),
      amount: money(t.sign * t.amount, true),
      tone: gotMoney ? 'good' : 'bad',
    });
  }
  if (t.type === 'adjust') {
    const tone = t.amount > 0 ? 'good' : t.amount < 0 ? 'bad' : '';
    return row({ ...base, chip: emoji('⚖️'), title: 'Balance corrected', note: note(''), amount: money(t.amount, true), tone });
  }
  return row({
    action: 'account',
    id: t.accountId,
    chip: emoji('🌱'),
    title: 'Daily interest',
    note: note(t.days > 1 ? plural(t.days, 'day') : ''),
    amount: money(t.amount, true),
    tone: 'good',
  });
}
// A heading and a card for each day.
export function byDay(list, showTotals) {
  const heading = date => (date === today ? 'Today' : date === L.addDays(today, -1) ? 'Yesterday' : weekday(date));
  return [...new Set(list.map(t => t.date))].map(date => {
    const items = list.filter(t => t.date === date), buys = items.filter(t => t.type === 'expense');
    const total = showTotals && buys.length > 1 ? `<span class="num">${money(sum(buys, t => t.amount))} spent</span>` : '';
    return `<div class="dayhead"><span>${heading(date)}</span>${total}</div>${card(items.map(t => txRow(t)).join(''))}`;
  }).join('');
}

// ---------- Things that are due ----------
export const dueName = due => (due.kind === 'debt' ? `Pay back ${due.name}` : due.name);
const PAY_ACTION = { recurring: 'confirm', plan: 'payPlan', later: 'payLater', debt: 'payDebt' };
// Rows with a button to pay or confirm each one.
export function dueList(list) {
  const item = due => {
    const late = due.date < today && !due.income;
    let button = 'Paid';
    if (due.income) button = 'Got it';
    else if (due.kind === 'debt' || due.kind === 'later') button = 'Pay';
    else if (due.kind === 'recurring' && isCardFee(byId('recurring', due.id))) button = 'Mark charged';
    return `<div class="row">${dueChip(due)}<span class="grow"><span class="t">${esc(dueName(due))}${due.items > 1 ? `, ${due.items} items` : ''}</span><span class="s ${late ? 'bad' : ''}">${due.income ? 'Expected' : 'Due'} ${when(due.date)}, ${money(due.amount)}</span></span><button class="btn sm soft" data-a="${PAY_ACTION[due.kind]}" data-id="${esc(due.id)}">${button}</button></div>`;
  };
  return card(list.map(item).join(''));
}
export const dueNow = need => (need.length ? section('Due now', dueList(joinLater(need, true))) : '');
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
    if (x.dues.length === 1) return first;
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

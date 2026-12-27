// Bills: everything to pay by how soon it's due, and tabs for subscriptions, pay later (with credit
// cards), and utang.
import * as L from '../logic.js';
import { state, today, ui } from '../ui/state.js';
import { render } from '../ui/router.js';
import { day, money } from '../ui/format.js';
import { accounts, byId, isAsset, isCardFee, providerOf, sum } from '../ui/lookups.js';
import { iconBtn } from '../ui/icons.js';
import { card, doneRow, dueRow, dueText, empty, section, segmented } from '../ui/parts.js';
import { isIncome, isSubscription, subscriptionsTab } from './recurring.js';
import { payLaterTab } from './pay-later.js';
import { utangTab } from './utang.js';
import { DAYS, inCardBill, unpaid } from './upcoming.js';

const TABS = [['due', 'To pay'], ['subs', 'Subscriptions'], ['later', 'Pay later'], ['utang', 'Utang']];

export function billsScreen() {
  const content = { due: toPayTab, subs: subscriptionsTab, later: payLaterTab, utang: utangTab }[ui.bills];
  // The plus adds to the tab you're on. Empty tabs have their own button instead.
  const add = {
    due: iconBtn('plus', 'addBill', 'expense', 'Add a bill, income, or utang'),
    subs: state.recurring.some(isSubscription) && iconBtn('plus', 'addBill', 'expense', 'Add a bill, income, or utang'),
    later: (state.plans.some(p => L.planInfo(state, p).left) || accounts(a => !isAsset(a)).length) && iconBtn('plus', 'editPlan', '', 'Add pay later'),
    utang: state.debts.some(debt => L.debtLeft(state, debt) > 0) && iconBtn('plus', 'addBill', 'utang', 'Add a bill, income, or utang'),
  }[ui.bills];
  return `<div class="top"><h1>Bills</h1>${add ? `<div>${add}</div>` : ''}</div>${segmented('bills', TABS, ui.bills)}${content()}`;
}

// A card's fee has the card's name, and "Monthly fee on Jan 22" under it, so neither is cut short.
// Late ones have "2 days overdue" there instead, so they keep their full name.
function feeWord(due) {
  const isFee = due.kind === 'recurring' && due.date >= today && isCardFee(byId('recurring', due.id));
  return (isFee && due.name.match(/ (monthly|annual) fee$/)?.[1]) || '';
}
// Short names, so it's clear what kind of thing each one is: "BPI card", "SPayLater".
function named(due) {
  if (feeWord(due)) return { ...due, name: due.name.replace(/ (monthly|annual) fee$/, '') };
  if (due.kind === 'card') return { ...due, name: `${due.name} card` };
  return { ...due, name: (due.kind === 'plan' && providerOf(byId('plans', due.id))) || due.name };
}

// Everything to pay, by how soon: late, this week, and after that. The two amounts at the top
// are the same as Home's tiles. A weekly bill shows once, and a paid one moves to its next date.
function toPayTab() {
  const { overdue, upcoming } = unpaid(), week = L.addDays(today, 7), month = L.addDays(today, DAYS);
  const soon = upcoming.filter(x => x.date <= week), after = upcoming.filter(x => x.date > week);
  const bills = state.recurring.filter(r => !isIncome(r)).sort((a, b) => (a.next < b.next ? -1 : 1));
  const asDue = r => ({ kind: 'recurring', id: r.id, name: r.name, date: r.next, amount: r.amount });
  const later = bills.filter(r => !inCardBill(r) && r.next > month).map(asDue);
  const charged = bills.filter(r => inCardBill(r) && !isSubscription(r)).map(asDue);

  if (!overdue.length && !upcoming.length && !later.length && !charged.length) {
    if (bills.length || state.plans.some(p => L.planInfo(state, p).left)) return `<section>${empty('🌤️', 'Nothing to pay', 'What goes on your cards is in the other tabs.')}</section>`;
    return `<section>${empty('🌤️', 'No bills yet', 'Add things like Netflix, Meralco, or rent. Your credit card bills show up here too.', '<button class="btn" data-a="addBill" data-id="expense">Add one</button>')}</section>`;
  }
  const total = list => sum(list, x => x.amount), due = date => `Due ${day(date)}`;
  const dated = (x, text) => ({ monthly: `Monthly fee on ${day(x.date)}`, annual: `Annual fee on ${day(x.date)}` }[feeWord(x)] || text);
  const amount = (label, list, tone = '') => `<div><span>${label}</span><b class="${list.length ? tone : ''}">${money(total(list))}</b></div>`;
  const toPay = (title, list, note) => (list.length ? section(title, card(list.map(x => doneRow(named(x), dated(x, note?.(x)))).join('')), overdue === list || !(soon.length && after.length) ? '' : `<span class="muted num">${money(total(list))}</span>`) : '');
  const notYet = (title, list, hint = '') => (list.length ? section(title, card(list.map(x => dueRow(named(x), dated(x, due(x.date)))).join('')) + hint) : '');
  return `<div class="card pad to-pay"><div class="two num figures">${amount('Overdue', overdue, 'bad')}${amount(`Next ${DAYS} days`, upcoming)}</div></div>
    ${toPay('Overdue', overdue)}
    ${toPay('Next 7 days', soon)}
    ${toPay(`Until ${day(month)}`, after, x => (x.about ? dueText(x) : due(x.date)))}
    ${notYet(`After ${day(month)}`, later)}
    ${notYet('Charged to your cards', charged, '<p class="hint">These get added to your card’s bill, so there’s nothing extra to pay.</p>')}`;
}

export const billsActions = {
  bills: d => {
    Object.assign(ui, { bills: d.id, utangFirst: '' });
    render();
  },
};

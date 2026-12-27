// Bills: everything to pay in one list, and tabs for subscriptions, pay later (with credit
// cards), and utang.
import * as L from '../logic.js';
import { state, today, ui } from '../ui/state.js';
import { render } from '../ui/router.js';
import { accounts, isAsset, isCardFee } from '../ui/lookups.js';
import { iconBtn } from '../ui/icons.js';
import { card, dueRow, dueText, empty, joinLater, section, segmented } from '../ui/parts.js';
import { isIncome, isSubscription, subscriptionsTab } from './recurring.js';
import { payLaterTab } from './pay-later.js';
import { utangTab } from './utang.js';

const TABS = [['due', 'All'], ['subs', 'Subscriptions'], ['later', 'Pay later'], ['utang', 'Utang']];

export function billsScreen() {
  const content = { due: allTab, subs: subscriptionsTab, later: payLaterTab, utang: utangTab }[ui.bills];
  // The plus adds to the tab you're on. Empty tabs have their own button instead.
  const add = {
    due: iconBtn('plus', 'addBill', 'expense', 'Add a bill, income, or utang'),
    subs: state.recurring.some(isSubscription) && iconBtn('plus', 'addBill', 'expense', 'Add a bill, income, or utang'),
    later: (state.plans.some(p => L.planInfo(state, p).left) || accounts(a => !isAsset(a)).length) && iconBtn('plus', 'editPlan', '', 'Add pay later'),
    utang: state.debts.some(debt => L.debtLeft(state, debt) > 0) && iconBtn('plus', 'addBill', 'utang', 'Add a bill, income, or utang'),
  }[ui.bills];
  return `<div class="top"><h1>Bills</h1>${add ? `<div>${add}</div>` : ''}</div>${segmented('bills', TABS, ui.bills)}${content()}`;
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
// A card's monthly fee adds itself to every statement, so it's already in the card's bill.
const inCardBill = r => isCardFee(r) && r.auto && r.freq === 'monthly';

function allTab() {
  const month = L.addDays(today, 30);
  const all = state.recurring.filter(r => !isIncome(r) && !inCardBill(r)), bills = all.filter(r => !L.onCard(state, r));

  // What's due in the next 30 days, late ones first. A weekly bill shows once. A paid one
  // moves to its next date: the payment itself is in the transactions.
  const others = L.upcoming(state, today, month).filter(due => due.kind !== 'recurring' && !due.charged);
  const asDue = r => ({ kind: 'recurring', id: r.id, name: r.name, date: r.next, amount: r.amount });
  const due = [...bills.filter(r => r.next <= month).map(asDue), ...others, ...L.cardBills(state, today)];
  const toPay = [
    ...joinLater(due.filter(x => x.date <= today), true),
    ...joinLater(due.filter(x => x.date > today)),
  ].sort(byDate);

  const later = bills.filter(r => r.next > month).map(asDue).sort(byDate);
  // These are paid with the card's bill. Subscriptions and installments have their own tabs.
  const charged = all.filter(r => L.onCard(state, r) && !isSubscription(r)).map(asDue).sort(byDate);
  const content = (toPay.length ? section('To pay', card(toPay.map(x => dueRow(x, dueText(x))).join(''))) : '')
    + (later.length ? section('Later', card(later.map(x => dueRow(x)).join(''))) : '')
    + (charged.length ? section('On your credit cards', card(charged.map(x => dueRow(x)).join(''))) : '');
  if (content) return content;
  if (all.length || state.plans.some(p => L.planInfo(state, p).left)) return `<section>${empty('🌤️', 'Nothing to pay', 'What goes on your cards is in the other tabs.')}</section>`;
  return `<section>${empty('🌤️', 'No bills yet', 'Add things like Netflix, Meralco, or rent. Your credit card bills show up here too.', '<button class="btn" data-a="addBill" data-id="expense">Add one</button>')}</section>`;
}

export const billsActions = {
  bills: d => {
    ui.bills = d.id;
    render();
  },
};

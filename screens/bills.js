// Bills: everything to pay by how soon it's due, and a filter for each kind: credit cards, pay
// later, subscriptions, other bills, and utang.
import * as L from '../logic.js';
import { state, today, ui } from '../ui/state.js';
import { render } from '../ui/router.js';
import { day, money } from '../ui/format.js';
import { accOf, accounts, byId, isAsset, isCardPlan, splitPlan, sum } from '../ui/lookups.js';
import { accChip, iconBtn } from '../ui/icons.js';
import { card, doneRow, dueRow, dueText, empty, section, withButton } from '../ui/parts.js';
import { isIncome, isSubscription, subscriptionsTab } from './recurring.js';
import { payLaterTab } from './pay-later.js';
import { utangTab } from './utang.js';
import { DAYS, inCardBill, unpaid } from './upcoming.js';

const KINDS = [['due', 'All'], ['cards', 'Cards'], ['later', 'Pay later'], ['subs', 'Subscriptions'], ['other', 'Other bills'], ['utang', 'Utang']];
const FIRST = 6; // how many upcoming ones show before "Show more"

export function billsScreen() {
  const hasCards = accounts(a => !isAsset(a)).length, kinds = KINDS.filter(([id]) => id !== 'cards' || hasCards);
  if (!kinds.some(([id]) => id === ui.bills)) ui.bills = 'due';
  const content = { due: allTab, cards: () => kindTab('cards'), later: payLaterTab, subs: subscriptionsTab, utang: utangTab, other: () => kindTab('other') }[ui.bills];
  // The plus adds the kind you're looking at. Empty lists have their own button instead.
  const addBill = iconBtn('plus', 'addBill', 'expense', 'Add a bill, income, or utang');
  const add = {
    due: addBill,
    cards: addBill,
    later: state.plans.some(p => !isCardPlan(p) && L.planInfo(state, p).left) && iconBtn('plus', 'editPlan', '', 'Add pay later'),
    subs: state.recurring.some(isSubscription) && addBill,
    utang: state.debts.some(debt => L.debtLeft(state, debt) > 0) && iconBtn('plus', 'addBill', 'utang', 'Add a bill, income, or utang'),
    other: addBill,
  }[ui.bills];
  const filters = `<div class="pills kinds">${kinds.map(([id, label]) => `<button data-a="bills" data-id="${id}" aria-pressed="${ui.bills === id}">${label}</button>`).join('')}</div>`;
  return `<div class="top"><h1>Bills</h1>${add ? `<div>${add}</div>` : ''}</div>${filters}${content()}`;
}

// Short names: "SPayLater", not each item on it. On a card, it's the item.
function named(due) {
  const plan = due.kind === 'plan' && byId('plans', due.id);
  return { ...due, name: (plan && splitPlan(plan)[isCardPlan(plan) ? 1 : 0]) || due.name };
}
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
function kindOf(due) {
  if (due.kind === 'card') return 'cards';
  if (due.kind === 'debt') return 'utang';
  if (due.kind === 'plan' && isCardPlan(byId('plans', due.id))) return 'cards';
  if (due.kind !== 'recurring') return 'later';
  return isSubscription(byId('recurring', due.id)) ? 'subs' : 'other';
}
const KIND_WORD = { cards: 'Credit card', later: 'Pay later', subs: 'Subscription', utang: 'Borrowed' };

// What's charged to a card is listed so it isn't missed, but the card's bill is what gets paid.
// It has the card's logo where the others have a button, and isn't in the amounts at the top.
function chargedToCards() {
  const bills = state.recurring.filter(r => !isIncome(r) && inCardBill(r)).map(r => ({ kind: 'recurring', id: r.id, name: r.name, date: r.next, amount: r.amount, on: r.accountId }));
  const plans = L.upcoming(state, today, L.addDays(today, DAYS)).filter(due => due.kind === 'plan' && due.charged).map(due => ({ ...due, on: byId('plans', due.id).accountId }));
  return [...bills, ...plans];
}
function billRow(due, showKind) {
  const small = kindOf(due) === 'cards' && due.kind === 'plan' ? 'Installment' : showKind ? KIND_WORD[kindOf(due)] : '', soon = L.diffDays(today, due.date) <= 7 || due.about;
  if (!due.on || due.date < today) return doneRow({ ...named(due), small }, soon ? dueText(due) : `Due ${day(due.date)}`);
  const account = accOf(due.on);
  return withButton(dueRow({ ...named(due), small }, `${day(due.date)}, on ${account.name}`), `<span class="on-card" aria-hidden="true">${accChip(account)}</span>`);
}
const rowsOf = (list, showKind) => card(list.map(due => billRow(due, showKind)).join(''));

// Late ones, then what's next. The two amounts at the top are the same as Home's tiles, and what's
// under "Later" isn't in them yet. A weekly bill shows once, and a paid one moves to its next date.
function allTab() {
  const { overdue, upcoming, later } = unpaid(), charged = chargedToCards(), end = L.addDays(today, DAYS);
  const next = [...upcoming, ...charged.filter(x => x.date <= end)].sort(byDate), last = [...later, ...charged.filter(x => x.date > end)].sort(byDate);
  if (!overdue.length && !next.length && !last.length) {
    if (state.recurring.some(r => !isIncome(r)) || state.plans.some(p => L.planInfo(state, p).left)) return `<section>${empty('🌤️', 'Nothing to pay', 'You’re all caught up.')}</section>`;
    return `<section>${empty('🌤️', 'No bills yet', 'Add things like Netflix, Meralco, or rent. Your credit card bills show up here too.', '<button class="btn" data-a="addBill" data-id="expense">Add one</button>')}</section>`;
  }
  const amount = (label, list, tone = '') => `<div><span>${label}</span><b class="${list.length ? tone : ''}">${money(sum(list, x => x.amount))}</b></div>`;
  // One or two more aren't worth a button.
  const more = next.length + last.length - FIRST, short = more > 2 && !ui.allBills;
  const shown = short ? next.slice(0, FIRST) : next, rest = short ? [] : last;
  const button = more > 2 ? `<button type="button" class="btn soft wide" data-a="moreBills">${short ? `Show ${next.length + last.length - shown.length} more` : 'Show fewer'}</button>` : '';
  // The list only needs a title when it's under the late ones.
  const list = !shown.length ? '' : overdue.length ? section('Upcoming', rowsOf(shown, true)) : `<section>${rowsOf(shown, true)}</section>`;
  return `<div class="card pad to-pay"><div class="two num figures">${amount('Overdue', overdue, 'bad')}${amount('Upcoming', upcoming)}</div></div>
    ${overdue.length ? section('Overdue', rowsOf(overdue, true)) : ''}${list}${rest.length ? section('Later', rowsOf(rest, true)) : ''}${button}`;
}

// Only credit cards, or only other bills, with what they add up to.
function kindTab(kind) {
  const { overdue, upcoming, later } = unpaid(), isKind = due => kindOf(due) === kind;
  const list = [...overdue, ...upcoming, ...later, ...chargedToCards()].filter(isKind).sort(byDate), toPay = [...overdue, ...upcoming].filter(isKind);
  if (!list.length) {
    if (kind === 'cards') return `<section>${empty('💳', 'Nothing due', 'What you buy with your cards will show up here.')}</section>`;
    return `<section>${empty('🧾', 'No other bills yet', 'Add things like rent, Meralco, or Converge.', '<button class="btn" data-a="addBill" data-id="expense">Add one</button>')}</section>`;
  }
  const total = sum(toPay, x => x.amount);
  return total ? section(`<span class="num">${money(total)} to pay</span>`, rowsOf(list)) : `<section>${rowsOf(list)}</section>`;
}

export const billsActions = {
  bills: d => {
    Object.assign(ui, { bills: d.id, utangFirst: '', allBills: false });
    render();
  },
  moreBills: () => {
    ui.allBills = !ui.allBills;
    render();
  },
};

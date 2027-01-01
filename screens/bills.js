// Bills, in two parts: everything to pay by how soon it's due, with what you borrowed, and what
// you lent. Each thing is only in one of them.
import * as L from '../logic.js';
import { state, today, ui } from '../ui/state.js';
import { render } from '../ui/router.js';
import { comeIn, redraw } from '../ui/redraw.js';
import { day, money } from '../ui/format.js';
import { accOf, byId, isCardPlan, splitPlan, sum } from '../ui/lookups.js';
import { accChip, iconBtn } from '../ui/icons.js';
import { card, doneRow, dueRow, dueText, empty, section, segmented, withButton } from '../ui/parts.js';
import { isIncome, isSubscription } from './recurring.js';
import { lentTab } from './utang.js';
import { byDate, DAYS, inCardBill, unpaid } from './upcoming.js';

const TABS = [['due', 'To pay'], ['lent', 'Lent']];
const FIRST = 6; // how many upcoming ones show before "Show more"

export function billsScreen() {
  // The plus adds what you're looking at.
  const isLent = ui.bills === 'lent', add = iconBtn('plus', 'addBill', isLent ? 'utang' : 'expense', isLent ? 'Add what you lent' : 'Add a bill or utang');
  return `<div class="top"><h1>Bills</h1><div>${add}</div></div>${segmented('bills', TABS, ui.bills)}${isLent ? lentTab() : toPayPart()}`;
}

// Short names: "SPayLater", not each item on it. On a card, it's the item.
function named(due) {
  const plan = due.kind === 'plan' && byId('plans', due.id);
  return { ...due, name: (plan && splitPlan(plan)[isCardPlan(plan) ? 1 : 0]) || due.name };
}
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
function billRow(due) {
  const small = kindOf(due) === 'cards' && due.kind === 'plan' ? 'Installment' : KIND_WORD[kindOf(due)];
  if (!due.date) return doneRow({ ...due, small }, 'No due date');
  const soon = L.diffDays(today, due.date) <= 7 || due.about;
  if (!due.on || due.date < today) return doneRow({ ...named(due), small }, soon ? dueText(due) : `Due ${day(due.date)}`);
  const account = accOf(due.on);
  return withButton(dueRow({ ...named(due), small }, `${day(due.date)}, on ${account.name}`), `<span class="on-card" aria-hidden="true">${accChip(account)}</span>`);
}
const rowsOf = list => card(list.map(billRow).join(''));

// Late ones, then everything else by date. The two amounts at the top are the same as Home's tiles.
// A weekly bill shows once, and a paid one moves to its next date.
function toPayPart() {
  const { overdue, upcoming } = unpaid(), next = [...upcoming, ...chargedToCards()].sort(byDate);
  if (!overdue.length && !next.length) {
    if (state.recurring.some(r => !isIncome(r)) || state.plans.some(p => L.planInfo(state, p).left)) return `<section>${empty('🌤️', 'Nothing to pay', 'You’re all caught up.')}</section>`;
    return `<section>${empty('🌤️', 'No bills yet', 'Add things like Netflix, Meralco, or rent. Your credit card bills show up here too.', '<button class="btn" data-a="addBill" data-id="expense">Add one</button>')}</section>`;
  }
  const amount = (label, list, tone = '') => `<div><span>${label}</span><b class="${list.length ? tone : ''}">${money(sum(list, x => x.amount))}</b></div>`;
  // One or two more aren't worth a button.
  const more = next.length - FIRST, short = more > 2 && !ui.allBills;
  const shown = short ? next.slice(0, FIRST) : next;
  const button = more > 2 ? `<button type="button" class="btn soft wide" data-a="moreBills">${short ? `Show ${next.length - shown.length} more` : 'Show fewer'}</button>` : '';
  // The list only needs a title when it's under the late ones.
  const list = !shown.length ? '' : overdue.length ? section('Upcoming', rowsOf(shown)) : `<section>${rowsOf(shown)}</section>`;
  return `<div class="card pad to-pay"><div class="two num figures">${amount('Upcoming', upcoming)}${amount('Overdue', overdue, 'bad')}</div></div>
    ${overdue.length ? section('Overdue', rowsOf(overdue)) : ''}${list}${button}`;
}

export const billsActions = {
  bills: d => {
    if (d.id === ui.bills) return;
    Object.assign(ui, { bills: d.id, allBills: false });
    render();
    // What's under the tabs comes from the side of the one tapped.
    comeIn('.seg ~ *', d.id === 'lent' ? 1 : -1);
  },
  moreBills: () => {
    ui.allBills = !ui.allBills;
    redraw();
  },
};

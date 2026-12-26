// Bills: what's due soon, and tabs for everything recurring, pay later, and utang.
import * as L from '../logic.js';
import { state, today, ui } from '../ui/state.js';
import { render } from '../ui/router.js';
import { day, dueWhen, money, plural } from '../ui/format.js';
import { sum } from '../ui/lookups.js';
import { dueChip, iconBtn } from '../ui/icons.js';
import { card, dueName, dueNow, empty, joinLater, row, section, segmented } from '../ui/parts.js';
import { recurringTab } from './recurring.js';
import { payLaterTab } from './pay-later.js';
import { utangTab } from './utang.js';

const TABS = [['due', 'Due soon'], ['recurring', 'Recurring'], ['later', 'Pay later'], ['utang', 'Utang']];

export function billsScreen() {
  const content = { due: dueTab, recurring: recurringTab, later: payLaterTab, utang: utangTab }[ui.bills];
  // The plus adds to the tab you're on. Empty tabs have their own button instead.
  const add = {
    due: iconBtn('plus', 'editRecurring', '', 'Add a bill'),
    recurring: state.recurring.length && iconBtn('plus', 'editRecurring', '', 'Add a subscription, bill, or income'),
    later: state.plans.length && iconBtn('plus', 'editPlan', '', 'Add pay later'),
    utang: state.debts.length && iconBtn('plus', 'editDebt', '', 'Add utang'),
  }[ui.bills];
  return `<div class="top"><h1>Bills</h1>${add ? `<div>${add}</div>` : ''}</div>${segmented('bills', TABS, ui.bills)}${content()}`;
}

function dueTab() {
  const now = L.needsYou(state, today), week = L.addDays(today, 7), month = L.addDays(today, 30);
  const isNow = due => now.some(x => x.id === due.id && x.date === due.date);
  const coming = L.upcoming(state, today, month).filter(due => !isNow(due));
  if (!now.length && !coming.length) {
    return `<section>${empty('🌤️', 'Nothing due', 'Bills, subscriptions, pay later, and utang due in the next 30 days show up here.')}</section>`;
  }
  return dueNow(now)
    + dueGroup('Next 7 days', coming.filter(due => due.date <= week), now.length ? '' : 'Nothing due this week.')
    + dueGroup('Later, until ' + day(month), coming.filter(due => due.date > week));
}
function dueGroup(title, list, whenEmpty) {
  if (!list.length && !whenEmpty) return '';
  const items = joinLater(list);
  const total = items.length > 1 ? `<span class="num muted">${money(sum(list, due => due.amount))}</span>` : '';
  return section(title, card(items.map(dueRow).join('') || `<p class="none muted">${whenEmpty}</p>`), total);
}
function dueRow(due) {
  const action = { recurring: 'bill', plan: 'plan', later: 'payLater', debt: 'debt' }[due.kind];
  let small = '';
  if (due.auto) small = 'Automatic';
  else if (due.items) small = plural(due.items, 'item');
  else if (due.of) small = `${due.n} of ${due.of}`;
  return row({ action, id: due.id, chip: dueChip(due), title: dueName(due), note: `Due ${dueWhen(due.date)}`, amount: money(due.amount), small });
}

export const billsActions = {
  bills: d => {
    ui.bills = d.id;
    render();
  },
};

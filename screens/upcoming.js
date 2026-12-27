// What isn't paid yet, and the four tiles on Home that add it up, like in Cashew: upcoming,
// overdue, lent, and borrowed. Each one opens its part of Bills, where the amounts match.
import * as L from '../logic.js';
import { state, today, ui } from '../ui/state.js';
import { go } from '../ui/router.js';
import { money } from '../ui/format.js';
import { isCardFee, sum } from '../ui/lookups.js';
import { emoji, svg } from '../ui/icons.js';
import { joinLater } from '../ui/parts.js';

export const DAYS = 30;
const asDue = r => ({ kind: 'recurring', id: r.id, name: r.name, date: r.next, amount: r.amount });
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

// Charged to a credit card, so it's paid as part of that card's bill. One-time ones still wait to
// be marked as paid. A card's own fee counts by itself until the day it's charged. From then on
// it's in the card's bill, and what's left here is the next one.
export const inCardBill = r => L.onCard(state, r) && r.freq !== 'once' && !isCardFee(r);
// Everything not paid yet: late, and due in the next 30 days. Installments on one pay later
// account are one bill.
export function unpaid() {
  const end = L.addDays(today, DAYS);
  const bills = state.recurring.filter(r => r.next <= end && r.type === 'expense' && !inCardBill(r)).map(asDue);
  const others = L.upcoming(state, today, end).filter(due => due.kind !== 'recurring' && !due.charged);
  const all = [...bills, ...others, ...L.cardBills(state, today)];
  return {
    overdue: joinLater(all.filter(x => x.date < today), true).sort(byDate),
    upcoming: joinLater(all.filter(x => x.date >= today && x.date <= end)).sort(byDate),
  };
}
const total = list => sum(list, x => x.amount);
const openDebts = dir => state.debts.filter(d => d.dir === dir).map(d => L.debtLeft(state, d)).filter(left => left > 0);

// Each one can be hidden in Arrange Home.
export const TILES = [['upcoming', '🗓️', 'Upcoming'], ['overdue', '⏰', 'Overdue'], ['owed', '🫶', 'Lent'], ['owe', '🫴', 'Borrowed']];
export const isTileShown = id => !(state.settings.hiddenTiles || []).includes(id);

export function tiles() {
  const { recurring, plans, debts } = state;
  if (!recurring.length && !plans.length && !debts.length && !L.cardBills(state, today).length) return '';
  const shown = TILES.filter(([id]) => isTileShown(id));
  if (!shown.length) return '';
  const { overdue, upcoming } = unpaid();
  const tile = ([id, icon, title]) => {
    const isUtang = id === 'owed' || id === 'owe', list = isUtang ? openDebts(id) : { upcoming, overdue }[id];
    const amount = isUtang ? sum(list, x => x) : total(list), tone = id === 'overdue' ? 'bad' : '';
    return `<button type="button" class="card tile" data-a="${isUtang ? 'utang' : 'dues'}" data-id="${id}"><span class="head">${emoji(icon)}<b>${title}</b>${svg('right')}</span><span class="sum num ${amount ? tone : 'none'}">${money(amount)}</span></button>`;
  };
  return `<section class="tiles">${shown.map(tile).join('')}</section>`;
}

export const upcomingActions = {
  dues: () => {
    ui.bills = 'due';
    go('bills');
  },
  utang: d => {
    Object.assign(ui, { bills: 'utang', utangFirst: d.id });
    go('bills');
  },
};

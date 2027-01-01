// Finding accounts, categories, and plans, and the small facts about them.
import * as L from '../logic.js';
import { state } from './state.js';

export const byId = (list, id) => state[list].find(x => x.id === id);
export const sum = (list, amount) => list.reduce((total, x) => total + amount(x), 0);

// ---------- Accounts ----------
export const ACCOUNT_TYPES = {
  cash: { icon: '💵', label: 'Cash' },
  bank: { icon: '🏦', label: 'Bank' },
  ewallet: { icon: '📱', label: 'E-wallet' },
  card: { icon: '💳', label: 'Credit card' },
};
export const accOf = id => byId('accounts', id) || { name: 'Removed account', type: 'cash' };
export const isAsset = a => a.type !== 'card';
export const accounts = filter => state.accounts.filter(a => !a.archived && (!filter || filter(a)));
// Adds the type when two accounts share a name: "BPI (bank)" and "BPI (credit card)".
export function accName(a) {
  const same = x => x.name.trim().toLowerCase() === a.name.trim().toLowerCase();
  const shared = a.id && state.accounts.some(x => x.id !== a.id && !x.archived && same(x));
  return shared ? `${a.name} (${ACCOUNT_TYPES[a.type].label.toLowerCase()})` : a.name;
}
// The account a card is usually paid from, if it's still in use.
export const payFrom = card => accounts(isAsset).find(a => a.id === card.payFrom);

// ---------- Categories ----------
// A subcategory is a category with a parentId. There is only one level.
export const catOf = id => byId('categories', id) || { name: 'Other', icon: '📦', id: '' };
export const parentOf = c => (c?.parentId ? byId('categories', c.parentId) : undefined);
export const mainCats = type => state.categories.filter(c => c.type === type && !c.archived && !parentOf(c));
export const subsOf = id => state.categories.filter(c => c.parentId === id && !c.archived);
// One that has its category's color follows it when that changes, so only another one is kept.
export function setSubColor(sub, color) {
  if (color && color !== parentOf(sub).color) sub.color = color;
  else delete sub.color;
}
// Adds a category, or returns the one that already has that name.
export function addCategory(type, name, icon, parentId, color) {
  const same = state.categories.find(c => c.type === type && !c.archived
    && (c.parentId || '') === (parentId || '')
    && c.name.toLowerCase() === name.toLowerCase());
  if (same) return same;
  const added = { id: L.uid(), type, name, icon, ...(parentId ? { parentId } : {}) };
  if (parentId) setSubColor(added, color);
  else added.color = color || L.categoryColor(state.categories, added);
  state.categories.push(added);
  return added;
}

// ---------- Card fees ----------
// A fee is a bill charged to a credit card, under Bank fees.
export function isCardFee(r) {
  const category = catOf(r.categoryId);
  const isFee = category.id === 'fees' || category.parentId === 'fees';
  return r.type === 'expense' && isFee && accOf(r.accountId).type === 'card';
}
export const cardFees = card => state.recurring.filter(r => r.accountId === card.id && isCardFee(r));
// The one set in the card's own form: yearly, or else monthly.
export const mainFee = card => ['yearly', 'monthly'].map(freq => cardFees(card).find(r => r.freq === freq)).find(Boolean);

// ---------- Transactions ----------
export const newest = (a, b) => L.inOrder(b, a);
// Entries from before names existed kept their name in the note.
export const nameOf = t => t.name ?? t.note ?? '';
export const noteOf = t => (t.name == null ? '' : t.note || '');
// Logging something for another day leaves the time blank.
export const timeFor = date => (date === L.todayStr() ? L.clock() : '');
export const newTx = entry => ({ id: L.uid(), created: L.stamp(), time: timeFor(entry.date), ...entry });

// ---------- Pay later ----------
// How these are written. The ones you choose from are only the ones you've added.
export const PROVIDERS = [
  'SPayLater', 'LazPayLater', 'TikTok PayLater', 'GGives', 'Home Credit', 'BillEase', 'Atome', 'Card installment',
];
// Which pay later account a plan is under, and what was bought. Older plans have
// both in the name, like "SPayLater: rice cooker".
export function splitPlan(plan) {
  if (plan.provider != null) return [plan.provider, plan.name];
  const [, before, after] = /^([^:]+):\s*(\S.*)$/.exec(plan.name) || [];
  const known = before && PROVIDERS.find(x => x.toLowerCase() === before.trim().toLowerCase());
  return known ? [known, after[0].toUpperCase() + after.slice(1)] : ['', plan.name];
}
export const providerOf = plan => splitPlan(plan)[0];
// An installment on a credit card is paid with that card's bill, so it's with the card and not in Pay later.
export const isCardPlan = plan => providerOf(plan) === 'Card installment' && accOf(plan.accountId).type === 'card';
export const providersInUse = () => [...new Set(state.plans.map(providerOf).filter(Boolean))];
// Your pay later accounts, as { name, payFrom }. They're kept in the settings once one is added or
// removed. Before that, they're the ones you've used. One with something left to pay always shows.
export function payLaterAccounts() {
  const isOne = name => name && name !== 'Card installment';
  const list = state.settings.payLaters || providersInUse().filter(isOne).map(name => ({ name }));
  const open = state.plans.filter(p => L.planInfo(state, p).left).map(providerOf);
  return [...list, ...[...new Set(open)].filter(name => isOne(name) && !list.some(x => x.name === name)).map(name => ({ name }))];
}
export function keepPayLater(name, payFrom) {
  const list = payLaterAccounts(), known = list.find(x => x.name === name);
  if (known && payFrom) known.payFrom = payFrom;
  else if (!known && name && name !== 'Card installment') list.push({ name, ...(payFrom && { payFrom }) });
  state.settings.payLaters = list;
}
// The ones to choose from, with card installments when you have a card.
export const payLaters = () => [...payLaterAccounts().map(x => x.name), ...(accounts(a => a.type === 'card').length || providersInUse().includes('Card installment') ? ['Card installment'] : [])];
// "spaylater" is the same as SPayLater.
export const payLaterName = (typed = '') => {
  const plain = x => x.toLowerCase().replace(/\s+/g, ''), name = typed.trim();
  return [...payLaterAccounts().map(x => x.name), ...PROVIDERS].find(x => plain(x) === plain(name)) || name;
};

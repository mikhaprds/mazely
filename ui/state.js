// Everything the app knows (`state`) and what's on screen right now (`ui`).
import * as L from '../logic.js';
import { save } from '../store.js';
import { toast, view } from './dom.js';
import { move } from './motion.js';
import { render } from './router.js';

export let state;
export let today = L.todayStr();
export const setState = next => { state = L.upgrade(next); };
export const setToday = date => { today = date; };

export const ui = {
  tab: 'home',
  id: '', // which account's page is open, and where to go back to
  from: 'accounts',
  fromY: 0,
  scrolled: {}, // how far down each tab was
  listFromY: 0, // how far down what opened the list of transactions was
  seenCat: '', // the overview: the category whose transactions are shown
  catsY: 0, // how far down it was before that
  listFrom: '', // what opened the list of transactions, to go back to
  seenFrom: '', // 'home' when its "See all" opened Accounts, to go back to
  anchor: today, // a day in the month shown in Summary
  view: 'summary', // Summary: 'summary' for the overview, or 'all' transactions
  pageFrom: 'home', // what opened Budgets or Goals, to go back to
  bills: 'due', // which part of Bills is open
  allBills: false, // Bills: whether all of them show, or just the next few
  utangFirst: '', // Utang: 'owed' to list what you lent first
  span: 'month', // the overview: 'month' or 'day'
  day: '', // the day chosen there. Empty means today
  budgetDay: '', // a day in the period shown on a budget's page. Empty means today
  chartDays: 90, // how far back the balance chart goes
  cats: 'expense', // Categories: spending or income
  catsFrom: 'settings', // what opened Categories, to go back to
  openSubs: [], // Categories: the ones showing their subcategories
  f: {}, // transaction filters: when, cat, acc, type, budget, goal
  filters: false, // whether the filter list is open
  finding: false, // whether the search field is open
  search: '',
  limit: 80, // how many transactions to list at first
};
export const resetFilters = () => Object.assign(ui, { f: {}, filters: false, finding: false, search: '', limit: 80 });

export let saving = Promise.resolve();
export async function persist() {
  try {
    await (saving = save(JSON.stringify(state)));
  } catch {
    toast("Couldn't save. Free up some iPhone storage, then try again.");
  }
}

let undoJson = null;
export const forgetUndo = () => { undoJson = null; };
export function undo() {
  if (!undoJson) return;
  state = JSON.parse(undoJson);
  undoJson = null;
  L.settle(state, today, L.clock());
  persist();
  render();
  toast('Undone');
}

// Every change to the user's data goes through here, so it's recalculated, saved,
// shown, and can be undone.
export function commit(change, message) {
  const before = new Set(state.tx.map(t => t.id));
  undoJson = JSON.stringify(state);
  change();
  L.settle(state, today, L.clock());
  persist();
  render();
  // Something just added eases into the list.
  const added = [...view.querySelectorAll('[data-a=tx]')].filter(row => !before.has(row.dataset.id));
  if (added.length < 4) {
    const frames = [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }];
    for (const row of added) move(row, frames, 320, { delay: 120, fill: 'backwards' });
  }
  if (message) toast(message, true);
}

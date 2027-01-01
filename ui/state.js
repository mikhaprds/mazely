// Everything the app knows (`state`) and what's on screen right now (`ui`).
import * as L from '../logic.js';
import { save } from '../store.js';
import { toast } from './dom.js';
import { redraw } from './redraw.js';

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
  bills: 'due', // which part of Bills is open: 'due' or 'lent'
  allBills: false, // Bills: whether all of them show, or just the next few
  flow: 'out', // the overview: money going 'out' or coming 'in'
  span: 'month', // the overview: 'month' or 'day'
  day: '', // the day chosen there. Empty means today
  budgetDay: '', // a day in the period shown on a budget's page. Empty means today
  chartDays: 90, // how far back the balance chart goes
  cats: 'expense', // Categories: spending or income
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
  redraw();
  toast('Undone');
}

// Every change to the user's data goes through here, so it's recalculated, saved,
// shown, and can be undone.
export function commit(change, message) {
  undoJson = JSON.stringify(state);
  change();
  L.settle(state, today, L.clock());
  persist();
  // It starts once the drawer is mostly out of the way.
  redraw(120);
  if (message) toast(message, true);
}

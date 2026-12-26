// Everything the app knows (`state`) and what's on screen right now (`ui`).
import * as L from '../logic.js';
import { save } from '../store.js';
import { toast, view } from './dom.js';
import { move } from './motion.js';
import { render } from './router.js';

export let state;
export let today = L.todayStr();
export const setState = next => { state = next; };
export const setToday = date => { today = date; };

export const ui = {
  tab: 'home',
  anchor: today, // a day in the month shown in Spending
  view: 'summary', // Spending: summary or all transactions
  bills: 'due', // which part of Bills is open
  cats: 'expense', // Categories: spending or income
  f: {}, // transaction filters: when, cat, acc, type
  filters: false, // whether the filter list is open
  search: '',
  limit: 80, // how many transactions to list at first
};
export const resetFilters = () => Object.assign(ui, { f: {}, filters: false, search: '', limit: 80 });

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
  L.settle(state, today);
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
  L.settle(state, today);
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

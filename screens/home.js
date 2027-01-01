// Home: accounts, what's due now, and the latest transactions.
import * as L from '../logic.js';
import { esc } from '../ui/dom.js';
import { commit, persist, setState, state, today, ui } from '../ui/state.js';
import { redraw } from '../ui/redraw.js';
import { go, open } from '../ui/router.js';
import { balanceMoney } from '../ui/format.js';
import { accounts, isAsset, newest, sum } from '../ui/lookups.js';
import { svg } from '../ui/icons.js';
import { byDay, card, dueNow, dueRow, dueText, empty, joinLater, section } from '../ui/parts.js';
import { accountRow, balanceChart } from './accounts.js';
import { activeBudgets, budgetCard } from './budgets.js';
import { goalCard, openGoals } from './goals.js';
import { hello } from './hello.js';
import { tiles } from './upcoming.js';

// What Home shows under the accounts. Each can be turned off and moved in Arrange Home. The setting
// is what hides it, except for ones that start hidden. ("To pay" is saved as `cashOnly`, its name
// in older versions.)
export const HOME_PARTS = [
  { id: 'tiles', icon: '🗓️', title: 'Tiles', hide: 'hideTiles' },
  { id: 'now', icon: '⏰', title: 'Due now', hide: 'hideDueNow' },
  { id: 'soon', icon: '🧾', title: 'To pay', hide: 'cashOnly' },
  { id: 'budgets', icon: '💰', title: 'Budgets', hide: 'hideBudgets' },
  { id: 'goals', icon: '🎯', title: 'Goals', hide: 'hideGoals' },
  { id: 'chart', icon: '📈', title: 'Balance over time', show: 'showChart' },
  { id: 'latest', icon: '🔖', title: 'Transactions', hide: 'hideLatest' },
];
export const isShown = part => (part.show ? !!state.settings[part.show] : !state.settings[part.hide]);
// In the order you chose. A new one goes where it is in the list above.
export function homeParts() {
  const order = (state.settings.home || []).filter(id => HOME_PARTS.some(p => p.id === id));
  HOME_PARTS.forEach((p, i) => { if (!order.includes(p.id)) order.splice(i, 0, p.id); });
  return order.map(id => HOME_PARTS.find(p => p.id === id));
}

const seeAll = (action, id) => `<button class="link" data-a="${action}"${id ? ` data-id="${id}"` : ''}>See all</button>`;

export function homeScreen() {
  const list = accounts(), hidden = state.settings.hide;
  const header = `<div class="top"><h1 class="logo"><span class="mark" aria-hidden="true"></span><span class="hello">${hello()}</span></h1><div>
    <button class="icon-btn" data-a="hide" aria-label="${hidden ? 'Show balances' : 'Hide balances'}">${svg(hidden ? 'eyeoff' : 'eye')}</button>
    <button class="icon-btn" data-a="settings" aria-label="Settings">${svg('gear')}</button></div></div>`;
  const accountsBlock = list.length
    ? accountGroups(list)
    : empty('👋', 'Start with your accounts', 'Add where your money is: cash, MariBank, GCash, and your credit cards.', '<div class="stack"><button class="btn" data-a="editAccount">Add an account</button><button class="link" data-a="trySample">Try sample data</button></div>');
  const sample = state.sample ? '<div class="card row sample"><span class="grow t">Sample data</span><button class="btn sm soft" data-a="startOver">Start over</button></div>' : '';
  const draw = { tiles, now: dueNowList, soon: toPayList, budgets, goals, chart: balanceChart, latest: () => latest(list.length) };
  return header + sample + accountsBlock + homeParts().filter(isShown).map(part => draw[part.id]()).join('') + backupReminder();
}

const receipt = content => `<div class="receipt">${content}</div>`;

// What you have leads the page: the total, then each account in a short list. With
// only one account, that account takes the total's place. The total can be
// switched off in Settings.
function accountGroups(list) {
  const own = list.filter(isAsset), more = seeAll('seeAccounts');
  const rows = card((own.length ? own : list).map(accountRow).join(''));
  if (!own.length || state.settings.hideTotal) return section('Accounts', receipt(rows), more);
  const total = sum(own, a => L.balance(state, a)), single = own.length === 1;
  const amount = single
    ? `<button class="total num" data-a="account" data-id="${esc(own[0].id)}">${balanceMoney(total)}</button>`
    : `<b class="total num">${balanceMoney(total)}</b>`;
  const lead = `<div class="lead"><div class="sec"><h2>${single ? esc(own[0].name) : 'Accounts'}</h2>${more}</div>${amount}</div>`;
  return `<section>${receipt(lead + (single ? '' : rows))}</section>`;
}

// Things to pay today or already late come first. The ones for the next few days are
// in a list of their own.
const dueNowList = () => dueNow(L.homeDues(state, today).now);
function toPayList() {
  const rows = joinLater(L.homeDues(state, today).soon).map(due => dueRow(due, dueText(due))).join('');
  return rows && section('To pay', card(rows));
}
function budgets() {
  const list = activeBudgets();
  return list.length ? section('Budgets', budgetCard(list), seeAll('seeList', 'budgets')) : '';
}
function goals() {
  const list = openGoals();
  return list.length ? section('Goals', goalCard(list), seeAll('seeList', 'goals')) : '';
}

function latest(hasAccounts) {
  const list = [...state.tx].sort(newest), shown = list.slice(0, 10);
  // Once there are more, they're also one tap away at the end of the list.
  const more = list.length > shown.length ? '<button class="btn soft wide" style="margin-top:16px" data-a="transactions">See all</button>' : '';
  if (list.length) return section('Transactions', byDay(shown, list) + more, seeAll('transactions'));
  if (!hasAccounts) return '';
  return `<section>${empty('🧾', 'No transactions yet', 'Tap the plus button to log your first one.')}</section>`;
}

function backupReminder() {
  const { lastBackup } = state.settings;
  const needed = !state.sample && state.tx.length > 10 && (!lastBackup || L.diffDays(lastBackup, today) > 30);
  if (!needed) return '';
  return `<section><div class="card pad"><p><b>Back up your data</b></p><p class="muted" style="margin:4px 0 16px">Everything is only on this phone. Save a copy to iCloud or Files.</p><button class="btn sm soft" data-a="backup">Save a backup</button></div></section>`;
}

// Fills the app with made-up data. The categories and settings you had come back when
// you start over.
async function trySample() {
  const { sampleState } = await import('../sample.js');
  const { categories, settings } = state;
  commit(() => setState({ ...sampleState(today), sample: { categories, settings } }), 'Sample data added');
  scrollTo(0, 0);
}

export const homeActions = {
  trySample,
  hide: () => {
    state.settings.hide = !state.settings.hide;
    persist();
    redraw();
  },
  seeAccounts: () => {
    ui.seenFrom = 'home';
    go('accounts');
  },
  // Budgets or Goals, from here or from Settings.
  seeList: d => {
    ui.pageFrom = ui.tab;
    go(d.id);
  },
  openLater: d => open('later', d.id),
};

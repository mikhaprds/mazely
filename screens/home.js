// Home: accounts, what's due now, and the latest transactions.
import * as L from '../logic.js';
import { esc } from '../ui/dom.js';
import { commit, persist, setState, state, today, ui } from '../ui/state.js';
import { go, open, render } from '../ui/router.js';
import { balanceMoney, when } from '../ui/format.js';
import { accounts, isAsset, newest, sum } from '../ui/lookups.js';
import { svg } from '../ui/icons.js';
import { byDay, card, dueNow, dueRow, empty, joinLater, section } from '../ui/parts.js';
import { accountRow } from './accounts.js';

const seeAll = (action, id) => `<button class="link" data-a="${action}"${id ? ` data-id="${id}"` : ''}>See all</button>`;

export function homeScreen() {
  const list = accounts(), hidden = state.settings.hide;
  const header = `<div class="top"><h1 class="logo"><span class="mark" aria-hidden="true"></span>mazely</h1><div>
    <button class="icon-btn" data-a="hide" aria-label="${hidden ? 'Show balances' : 'Hide balances'}">${svg(hidden ? 'eyeoff' : 'eye')}</button>
    <button class="icon-btn" data-a="settings" aria-label="Settings">${svg('gear')}</button></div></div>`;
  const accountsBlock = list.length
    ? accountGroups(list)
    : empty('👋', 'Start with your accounts', 'Add where your money is: cash, MariBank, GCash, and your credit cards.', '<div class="stack"><button class="btn" data-a="editAccount">Add an account</button><button class="link" data-a="trySample">Try sample data</button></div>');
  const sample = state.sample ? '<div class="card row sample"><span class="grow t">Sample data</span><button class="btn sm soft" data-a="startOver">Start over</button></div>' : '';
  return header + sample + accountsBlock + dues() + latest(list.length) + backupReminder();
}

// What you have leads the page: the total, then each account in a short list. With
// only one account, that account takes the total's place. The total can be
// switched off in Settings.
function accountGroups(list) {
  const own = list.filter(isAsset), more = seeAll('tab', 'accounts');
  const rows = card((own.length ? own : list).map(accountRow).join(''));
  if (!own.length || state.settings.hideTotal) return section('Accounts', rows, more);
  const total = sum(own, a => L.balance(state, a)), single = own.length === 1;
  const amount = single
    ? `<button class="total num" data-a="account" data-id="${esc(own[0].id)}">${balanceMoney(total)}</button>`
    : `<b class="total num">${balanceMoney(total)}</b>`;
  const lead = `<div class="lead"><div class="sec"><h2>${single ? esc(own[0].name) : 'Accounts'}</h2>${more}</div>${amount}</div>`;
  return `<section>${lead}${single ? '' : rows}</section>`;
}

// Things to pay today or already late come first. The ones for the next few days are
// under them. Each list can be switched off in Settings ("To pay" is saved as `cashOnly`, its
// name in older versions).
function dues() {
  const { now, soon } = L.homeDues(state, today);
  const rows = joinLater(soon).map(due => dueRow(due, `Due ${when(due.date)}`)).join('');
  const { hideDueNow, cashOnly } = state.settings;
  return (hideDueNow ? '' : dueNow(now)) + (rows && !cashOnly ? section('To pay', card(rows)) : '');
}

function latest(hasAccounts) {
  const list = state.tx.filter(t => t.type !== 'interest').sort(newest).slice(0, 10);
  if (list.length) return section('Transactions', byDay(list), seeAll('transactions'));
  if (!hasAccounts) return '';
  return `<section>${empty('🧾', 'No transactions yet', 'Tap the plus button to log your first one.')}</section>`;
}

function backupReminder() {
  const { lastBackup } = state.settings;
  const needed = !state.sample && state.tx.length > 10 && (!lastBackup || L.diffDays(lastBackup, today) > 30);
  if (!needed) return '';
  return `<section><div class="card pad"><p><b>Back up your data</b></p><p class="muted" style="margin:2px 0 12px">Everything is only on this phone. Save a copy to iCloud or Files.</p><button class="btn sm soft" data-a="backup">Save a backup</button></div></section>`;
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
    render();
  },
  // Items that aren't on a pay later account are only in the list.
  openLater: d => {
    if (d.id) return open('later', d.id);
    ui.bills = 'later';
    go('bills');
  },
};

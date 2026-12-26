// Home: accounts, what's due now, and the latest transactions.
import * as L from '../logic.js';
import { persist, state, today, ui } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { day, money } from '../ui/format.js';
import { accounts, isAsset, newest, splitPlan, sum } from '../ui/lookups.js';
import { emoji, svg } from '../ui/icons.js';
import { byDay, dueNow, empty, row, section } from '../ui/parts.js';
import { accountRow } from './accounts.js';

const seeAll = (action, id) => `<button class="link" data-a="${action}"${id ? ` data-id="${id}"` : ''}>See all</button>`;

export function homeScreen() {
  const list = accounts(), hidden = state.settings.hide;
  const header = `<div class="top"><h1 class="logo"><span class="mark" aria-hidden="true"></span>mazely</h1><div>
    <button class="icon-btn" data-a="hide" aria-label="${hidden ? 'Show amounts' : 'Hide amounts'}">${svg(hidden ? 'eyeoff' : 'eye')}</button>
    <button class="icon-btn" data-a="settings" aria-label="Settings">${svg('gear')}</button></div></div>`;
  const accountsBlock = list.length
    ? `<section class="lead"><div class="sec"><h2>Accounts</h2>${seeAll('tab', 'accounts')}</div>${accountRows(list)}</section>`
    : empty('👋', 'Start with your accounts', 'Add where your money is: cash, MariBank, GCash, and your credit cards.', '<button class="btn" data-a="editAccount">Add an account</button>');
  return header + accountsBlock + dueNow(L.needsYou(state, today)) + latest(list.length) + backupReminder();
}

// Cash and banks first, then what you owe, unless that's switched off in Settings.
function accountRows(list) {
  const own = list.filter(isAsset), cards = list.filter(a => !isAsset(a));
  if (state.settings.cashOnly && own.length) return own.map(accountRow).join('');
  const later = {};
  for (const plan of state.plans) {
    if (L.planInfo(state, plan).left) (later[splitPlan(plan)[0]] ??= []).push(plan);
  }
  return [...own, ...cards].map(accountRow).join('') + Object.entries(later).map(payLaterRow).join('');
}
function payLaterRow([provider, plans]) {
  const end = L.billEnd(state, plans, today);
  const next = plans.map(p => L.planInfo(state, p).next).sort()[0], late = next < today;
  return row({
    action: 'openLater',
    id: '',
    chip: emoji('🛍️'),
    title: provider || 'Other pay later',
    note: `${late ? 'Overdue since' : 'Due'} ${day(next)}`,
    amount: money(sum(plans, p => L.planDue(state, p, end) * p.amount)),
    tone: late ? 'bad' : '',
  });
}

function latest(hasAccounts) {
  const list = state.tx.filter(t => t.type !== 'interest').sort(newest).slice(0, 10);
  if (list.length) return section('Transactions', byDay(list), seeAll('transactions'));
  if (!hasAccounts) return '';
  return `<section>${empty('🧾', 'No transactions yet', 'Tap the plus button to log your first one.')}</section>`;
}

function backupReminder() {
  const { lastBackup } = state.settings;
  const needed = state.tx.length > 10 && (!lastBackup || L.diffDays(lastBackup, today) > 30);
  if (!needed) return '';
  return `<section><div class="card pad"><p><b>Back up your data</b></p><p class="muted" style="margin:2px 0 12px">Everything is only on this phone. Save a copy to iCloud or Files.</p><button class="btn sm soft" data-a="backup">Save a backup</button></div></section>`;
}

export const homeActions = {
  hide: () => {
    state.settings.hide = !state.settings.hide;
    persist();
    render();
  },
  openLater: () => {
    ui.bills = 'later';
    go('bills');
  },
};

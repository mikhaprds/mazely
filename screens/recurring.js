// Subscriptions, bills, and income that repeat.
import * as L from '../logic.js';
import { esc, toast } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { day, dueFull, dueWhen, isLate, money, overdue } from '../ui/format.js';
import { accOf, accounts, byId, catOf, isAsset, isCardFee, sum, timeFor } from '../ui/lookups.js';
import { accChip, catChip, svg } from '../ui/icons.js';
import { card, empty, row, section } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountOptions, openForm } from '../ui/form.js';
import { accountForm } from './accounts.js';
import { addDebt, debtFields } from './utang.js';

const REPEATS = { payday: 'Every payday', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

export const isIncome = r => r.type === 'income';
export function isSubscription(r) {
  const category = catOf(r.categoryId);
  return !isIncome(r) && (category.id === 'subs' || category.parentId === 'subs');
}
const late = r => !isIncome(r) && isLate(r.next);
const doneWord = r => (isIncome(r) ? 'Received' : isCardFee(r) ? 'Charged' : 'Paid');
const doneTag = text => `<span class="done">${svg('check')}${text}</span>`;

// Anything that repeats, and when it's next. Payments already made are in the transactions.
function recurringRow(r) {
  // Most things are monthly, so only the others say how often they repeat. Whether
  // it's logged automatically is on the item's own page.
  return row({
    action: 'bill',
    id: r.id,
    chip: catChip(catOf(r.categoryId)),
    title: r.name,
    note: late(r) ? overdue(r.next) : day(r.next),
    late: late(r),
    amount: money(r.amount),
    small: r.freq === 'monthly' ? '' : REPEATS[r.freq],
  });
}
// The rows of a list in the order they're due, and what they add up to in a month.
function listOf(list) {
  list.sort((a, b) => (a.next < b.next ? -1 : 1));
  // One monthly item already shows its own amount.
  const showTotal = list.length > 1 || list[0]?.freq !== 'monthly';
  const monthly = Math.round(sum(list, L.monthlyCost) / 100) * 100;
  return { rows: card(list.map(recurringRow).join('')), total: showTotal ? `${money(monthly)} a month` : '' };
}
export function incomeSection() {
  const list = state.recurring.filter(isIncome);
  if (!list.length) return '';
  const { rows, total } = listOf(list);
  return section('Income', rows, total && `<span class="muted num">${total}</span>`);
}
export function subscriptionsTab() {
  const list = state.recurring.filter(isSubscription);
  if (!list.length) {
    return `<section>${empty('📺', 'No subscriptions yet', 'Add things like Netflix, Spotify, or iCloud+.', '<button class="btn" data-a="addBill" data-id="expense">Add one</button>')}</section>`;
  }
  const { rows, total } = listOf(list);
  return total ? section(`<span class="num">${total}</span>`, rows) : `<section>${rows}</section>`;
}

function showBill(r) {
  const income = isIncome(r), paid = L.settledBy(state, r, today), id = esc(r.id), word = doneWord(r).toLowerCase();
  const account = accOf(r.accountId), how = income ? 'Goes to' : isAsset(account) ? 'Paid from' : 'Charged to';
  const status = paid ? `<p class="settled">${doneTag(`${doneWord(r)} ${day(paid.date)}`)}</p>` : '';
  const due = income ? `Expected ${dueWhen(r.next)}` : dueFull(r.next);
  const top = `<div class="figure"><span class="muted ${late(r) ? 'bad' : ''}">${paid ? `Next ${dueWhen(r.next)}` : due}</span><b class="num">${money(r.amount)}</b><span class="muted">${REPEATS[r.freq]}${r.auto ? ', logged for you' : ''}</span><div><span class="tag">${accChip(account)}<span>${how} ${esc(account.name)}</span></span></div></div>`;
  // Once this one is paid, the button says which one it's for, so nothing is paid twice.
  const mark = `<button type="button" class="btn wide ${r.auto || paid ? 'soft' : ''}" data-a="confirm" data-id="${id}">Mark ${paid ? day(r.next) + ' ' : ''}as ${word}</button>`;
  const stop = isCardFee(r) ? '' : `<button type="button" class="link stop" data-a="stopRecurring" data-id="${id}">${stopLabel(r)}</button>`;
  show(r.name, status + top + mark + stop, { edit: ['editRecurring', r.id] });
}
const stopLabel = r => (isSubscription(r) ? 'Cancel subscription' : isIncome(r) ? 'Stop this income' : 'Stop this bill');
// It's only taken off the list here, so a subscription still has to be canceled with
// the company.
function stopRecurring(r) {
  const message = isSubscription(r) ? `Removed. Cancel it in ${r.name} too.` : `${r.name} stopped. Past entries stay.`;
  close();
  commit(() => { state.recurring = state.recurring.filter(x => x !== r); }, message);
}

// `r` is the one to edit. A new one can also be an utang: `kind` is what's chosen first.
function recurringForm(r, kind = 'expense') {
  const all = accounts(), canRepeat = all.length > 0;
  if (!canRepeat && kind !== 'utang') {
    accountForm();
    return toast('Add an account first.');
  }
  const kinds = canRepeat ? [['expense', 'Bill'], ['income', 'Income']] : [];
  if (!r) kinds.push(['utang', 'Utang']);
  const isUtang = v => !r && v.type === 'utang', repeats = v => !isUtang(v);
  const { dir, person, date, due, account, note } = debtFields(accounts(isAsset), isUtang);
  const values = r
    ? { ...r, cat: r.categoryId, catIn: r.categoryId, auto: r.auto ? 'yes' : 'no' }
    : { type: kind, cat: 'subs', catIn: 'salary', freq: 'monthly', auto: 'yes', accountId: all[0]?.id, next: today, dir: 'owed', date: today, debtAccount: '' };
  openForm({
    page: true,
    title: !r ? 'Add to Bills' : isIncome(r) ? 'Edit income' : 'Edit bill',
    values,
    fields: [
      { key: 'type', label: 'Type', type: 'seg', hideLabel: true, options: kinds },
      dir,
      { key: 'name', label: 'Name', type: 'text', placeholder: 'Netflix, Meralco, Salary', showIf: repeats },
      person,
      { key: 'amount', label: 'Amount', type: 'money', required: true },
      [date, due],
      { key: 'freq', label: 'Repeats', type: 'seg', options: [['monthly', 'Monthly'], ['payday', 'Payday'], ['weekly', 'Weekly'], ['yearly', 'Yearly']], showIf: repeats },
      { key: 'next', label: 'Next date', type: 'date', showIf: repeats },
      { key: 'auto', label: 'On that date', type: 'seg', options: [['yes', 'Log it for me'], ['no', 'Ask me first']], hint: 'Ask first is best for bills that change, like Meralco or Maynilad.', showIf: repeats },
      { key: 'accountId', label: 'Account', type: 'pills', options: accountOptions(all), showIf: repeats },
      { key: 'cat', label: 'Category', type: 'category', kind: 'expense', showIf: v => v.type === 'expense' },
      { key: 'catIn', label: 'Category', type: 'category', kind: 'income', showIf: isIncome },
      account,
      note,
    ],
    onInput(key, value, set) {
      if (key !== 'freq' || value !== 'payday' || r) return;
      const { end } = L.paydayPeriod(today, state.settings.paydays);
      set('next', L.addDays(end, 1));
    },
    check: v => (repeats(v) && v.next < L.addDays(today, -400) ? { next: 'Pick a date within the past year.' } : {}),
    danger: r && { label: isCardFee(r) ? 'Remove this fee' : stopLabel(r), ask: isCardFee(r) ? 'Remove?' : 'Stop it?', run: () => stopRecurring(r) },
    save(v) {
      // The list it's in is what shows next. All has everything but new utang.
      const inSubs = ui.bills === 'subs' && isSubscription({ type: v.type, categoryId: v.cat });
      if (!r) ui.bills = isUtang(v) ? 'utang' : inSubs ? 'subs' : 'due';
      return isUtang(v) ? addDebt({ ...v, accountId: v.debtAccount }) : saveRecurring(v);
    },
  });
  function saveRecurring(v) {
    commit(() => {
      const item = r || { id: L.uid() };
      // Keep "the 31st" when only other details of a shortened date were edited.
      const sameDate = r && r.next === v.next;
      Object.assign(item, {
        type: v.type,
        name: v.name,
        amount: v.amount,
        freq: v.freq,
        next: v.next,
        day: sameDate ? r.day : +v.next.slice(8),
        auto: v.auto === 'yes',
        accountId: v.accountId,
        categoryId: v.cat || v.catIn,
      });
      if (!r) state.recurring.push(item);
    }, r ? 'Changes saved' : `${v.name} added`);
  }
}

// Marks a bill as paid, income as received, or a card's fee as charged.
function confirmForm(r) {
  const fee = isCardFee(r);
  openForm({
    title: r.name,
    values: { amount: r.amount, date: r.next < today ? r.next : today, accountId: r.accountId },
    focus: 'amount',
    fields: [
      { key: 'amount', label: r.type === 'income' ? 'Amount received' : fee ? 'Amount charged' : 'Amount paid', type: 'money', required: true, big: true },
      { key: 'date', label: 'Date', type: 'date', max: today },
      { key: 'accountId', label: 'Account', type: 'pills', options: accountOptions(accounts()) },
      { key: 's', type: 'html', html: `<button type="button" class="btn soft wide" data-a="skip" data-id="${esc(r.id)}">${fee ? 'It was waived' : 'Skip this one'}</button>` },
    ],
    save: v => commit(() => {
      state.tx.push({ ...L.recurringTx(r, v.date, v.amount), accountId: v.accountId, time: timeFor(v.date) });
      moveToNext(r);
    }, fee ? `Added to what you owe on ${accOf(v.accountId).name}` : `${r.name} saved`),
  });
}
const moveToNext = r => { r.next = L.nextOccurrence(r, r.next, state.settings.paydays); };

export const recurringActions = {
  bill: d => showBill(byId('recurring', d.id)),
  stopRecurring: d => stopRecurring(byId('recurring', d.id)),
  addBill: d => recurringForm(null, d.id),
  editRecurring: d => recurringForm(byId('recurring', d.id)),
  confirm: d => confirmForm(byId('recurring', d.id)),
  skip: d => {
    const r = byId('recurring', d.id);
    close();
    commit(() => moveToNext(r), isCardFee(r) ? 'Waived. Nothing was charged.' : 'Skipped');
  },
};

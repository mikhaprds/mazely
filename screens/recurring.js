// Subscriptions, bills, and income that repeat.
import * as L from '../logic.js';
import { esc, toast } from '../ui/dom.js';
import { commit, state, today } from '../ui/state.js';
import { day, dueWhen, money } from '../ui/format.js';
import { accName, accOf, accounts, byId, catOf, isCardFee, sum, timeFor } from '../ui/lookups.js';
import { catChip } from '../ui/icons.js';
import { card, empty, row, section } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountFieldType, accountOptions, openForm } from '../ui/form.js';
import { accountForm } from './accounts.js';

const REPEATS = { payday: 'Every payday', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

// Everything set up to repeat, including things due much later.
export function recurringTab() {
  const list = state.recurring.slice().sort((a, b) => (a.next < b.next ? -1 : 1));
  if (!list.length) {
    return `<section>${empty('🔁', 'Nothing recurring yet', 'Add things like Netflix, Meralco, rent, or your salary, and the app keeps track of when they are due.', '<button class="btn" data-a="editRecurring">Add one</button>')}</section>`;
  }
  const isIncome = r => r.type === 'income';
  const isSubscription = r => {
    const category = catOf(r.categoryId);
    return !isIncome(r) && (category.id === 'subs' || category.parentId === 'subs');
  };
  return group('Subscriptions', list.filter(isSubscription))
    + group('Bills', list.filter(r => !isIncome(r) && !isSubscription(r)))
    + group('Income', list.filter(isIncome));
}
function group(title, list) {
  if (!list.length) return '';
  // One monthly item already shows its own amount.
  const showTotal = list.length > 1 || list[0].freq !== 'monthly';
  const monthly = Math.round(sum(list, L.monthlyCost) / 100) * 100;
  const total = showTotal ? `<span class="muted num">about ${money(monthly)} a month</span>` : '';
  const item = r => row({
    action: 'bill',
    id: r.id,
    chip: catChip(catOf(r.categoryId)),
    title: r.name,
    note: `${REPEATS[r.freq]}, next ${day(r.next)}`,
    amount: money(r.amount),
    small: r.auto ? 'Automatic' : 'Asks first',
  });
  return section(title, card(list.map(item).join('')), total);
}

function showBill(r) {
  const income = r.type === 'income', late = !income && r.next < today;
  const top = `<div class="figure"><span class="muted ${late ? 'bad' : ''}">${income ? 'Expected' : 'Due'} ${dueWhen(r.next)}</span><b class="num">${money(r.amount)}</b><span class="muted">${REPEATS[r.freq]}, ${income ? 'to' : 'from'} ${esc(accName(accOf(r.accountId)))}</span></div>`;
  const next = r.auto
    ? `<p class="muted" style="text-align:center">You don't need to do anything. It's added to your transactions on ${day(r.next)}.</p>`
    : `<button type="button" class="btn wide" data-a="confirm" data-id="${esc(r.id)}">Mark as ${income ? 'received' : isCardFee(r) ? 'charged' : 'paid'}</button>`;
  show(r.name, top + next, { edit: ['editRecurring', r.id] });
}

function recurringForm(r) {
  if (!accounts().length) {
    accountForm();
    return toast('Add an account first.');
  }
  const values = r
    ? { ...r, cat: r.categoryId, catIn: r.categoryId, auto: r.auto ? 'yes' : 'no' }
    : { type: 'expense', cat: 'subs', catIn: 'salary', freq: 'monthly', auto: 'yes', accountId: accounts()[0].id, next: today };
  const isIncome = v => v.type === 'income';
  openForm({
    title: !r ? 'Add a bill or income' : isIncome(r) ? 'Edit income' : 'Edit bill',
    values,
    fields: [
      { key: 'type', label: 'Type', type: 'seg', options: [['expense', 'Bill or subscription'], ['income', 'Income']] },
      { key: 'name', label: 'Name', type: 'text', placeholder: 'Netflix, Meralco, Salary' },
      { key: 'amount', label: 'Amount', type: 'money', required: true, hint: 'If it changes each time, enter your usual amount.' },
      { key: 'freq', label: 'Repeats', type: 'seg', options: [['monthly', 'Monthly'], ['payday', 'Payday'], ['weekly', 'Weekly'], ['yearly', 'Yearly']] },
      { key: 'next', label: 'Next date', type: 'date' },
      { key: 'auto', label: 'On that date', type: 'seg', options: [['yes', 'Log it for me'], ['no', 'Ask me first']], hint: 'Ask first is best for bills that change, like Meralco or Maynilad.' },
      { key: 'accountId', label: 'Account', type: accountFieldType(accounts()), options: accountOptions(accounts()) },
      { key: 'cat', label: 'Category', type: 'category', kind: 'expense', showIf: v => !isIncome(v) },
      { key: 'catIn', label: 'Category', type: 'category', kind: 'income', showIf: isIncome },
    ],
    onInput(key, value, set) {
      if (key !== 'freq' || value !== 'payday' || r) return;
      const { end } = L.paydayPeriod(today, state.settings.paydays);
      set('next', L.addDays(end, 1));
    },
    check: v => (v.next < L.addDays(today, -400) ? { next: 'Pick a date within the past year.' } : {}),
    danger: r && {
      label: 'Delete',
      run() {
        close();
        commit(() => { state.recurring = state.recurring.filter(x => x !== r); }, 'Deleted. Past entries stay.');
      },
    },
    save: v => commit(() => {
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
    }, r ? 'Changes saved' : `${v.name} added`),
  });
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
      { key: 'accountId', label: 'Account', type: accountFieldType(accounts()), options: accountOptions(accounts()) },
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
  editRecurring: d => recurringForm(d.id && byId('recurring', d.id)),
  confirm: d => confirmForm(byId('recurring', d.id)),
  skip: d => {
    const r = byId('recurring', d.id);
    close();
    commit(() => moveToNext(r), isCardFee(r) ? 'Waived. Nothing was charged.' : 'Skipped');
  },
};

// Utang: money you borrowed and money you lent.
import * as L from '../logic.js';
import { $, esc } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { day, isLate, money, overdue } from '../ui/format.js';
import { accounts, byId, isAsset, newest, newTx, sum, timeFor } from '../ui/lookups.js';
import { emoji, ring } from '../ui/icons.js';
import { card, details, doneTag, dueStatus, empty, figure, muted, row, section, track, txRow } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountOptions, openForm, refreshForm } from '../ui/form.js';
import { dateAndTime, deleteTransaction, inFuture, saveEntry } from './transaction.js';

const iOwe = debt => debt.dir === 'owe';
const NO_ACCOUNT = ['', "Don't change an account"];

// ---------- The tab ----------
export function utangTab() {
  // Settled ones aren't listed: their payments are in the transactions.
  const open = state.debts.map(debt => ({ debt, left: L.debtLeft(state, debt) })).filter(x => x.left > 0);
  if (!open.length) {
    return `<section>${empty('🤝', 'No utang right now', 'Keep track of what you lent and borrowed.', '<button class="btn" data-a="addBill" data-id="utang">Add utang</button>')}</section>`;
  }
  open.sort((a, b) => ((a.debt.due || '9') < (b.debt.due || '9') ? -1 : 1));
  const borrowed = group('Borrowed', open.filter(x => iOwe(x.debt))), lent = group('Lent', open.filter(x => !iOwe(x.debt)));
  // Opened from Home's Lent tile, that one is on top.
  return ui.utangFirst === 'owed' ? lent + borrowed : borrowed + lent;
}
function group(title, list) {
  if (!list.length) return '';
  const total = list.length > 1 ? `<span class="muted num">${money(sum(list, x => x.left))} to ${iOwe(list[0].debt) ? 'pay back' : 'collect'}</span>` : '';
  return section(title, card(list.map(debtRow).join('')), total);
}
function debtRow({ debt, left }) {
  const late = debt.due && isLate(debt.due);
  return row({
    action: 'debt',
    id: debt.id,
    chip: ring(emoji(iOwe(debt) ? '🫴' : '🫶'), 1 - left / debt.amount),
    title: debt.person,
    note: debt.note || `Since ${day(debt.date)}`,
    amount: money(left),
    small: !debt.due ? '' : late ? overdue(debt.due) : `due ${day(debt.due)}`,
    smallLate: late,
  });
}

// ---------- One utang ----------
export function showDebt(debt) {
  const left = L.debtLeft(state, debt), open = left > 0, paid = debt.amount - left;
  const history = state.tx.filter(t => t.debtId === debt.id).sort(newest);
  const back = iOwe(debt) ? 'Paid back' : 'Collected', pay = `<button type="button" class="btn wide" data-a="payDebt" data-id="${esc(debt.id)}">Mark as ${back.toLowerCase()}</button>`;
  const status = !open ? doneTag(back) : debt.due ? dueStatus(debt.due) : muted(`Left to ${iOwe(debt) ? 'pay back' : 'collect'}`);
  show(debt.person, `${figure(money(open ? left : debt.amount), status, open && paid > 0 ? track(paid / debt.amount * 100) : '')}
    ${details([
      { label: iOwe(debt) ? 'You borrowed' : 'You lent', note: day(debt.date), value: money(debt.amount) },
      open && paid > 0 && { label: back, value: money(paid) },
      debt.note && { label: 'Note', value: esc(debt.note) },
    ])}
    ${open ? pay : ''}
    ${history.length ? section('Transactions', card(history.map(t => txRow(t, { date: true, settling: true })).join(''))) : ''}`, { edit: ['editDebt', debt.id] });
}

// Also used when adding one, in recurring.js. `showIf` says when they show there.
export function debtFields(own, showIf) {
  const fields = {
    dir: { key: 'dir', label: 'What happened', type: 'seg', hideLabel: true, options: [['owed', 'Lent'], ['owe', 'Borrowed']] },
    person: { key: 'person', label: 'Person', type: 'text', placeholder: 'Name' },
    date: { key: 'date', label: 'Date', type: 'date', max: today },
    due: { key: 'due', label: 'Due (optional)', type: 'date', optional: true },
    account: { key: 'debtAccount', label: 'Account to change', type: 'pills', optional: true, options: [['', "None, it's already in my balance"], ...accountOptions(own)], hint: 'Choose one if the money is moving now. Utang never counts as spending or income.' },
    note: { key: 'note', label: 'Note (optional)', type: 'text', optional: true, placeholder: 'Concert ticket' },
  };
  for (const f of Object.values(fields)) f.showIf = showIf;
  return fields;
}
export function debtForm(debt) {
  // The loan itself is a transaction too, if it moved money in one of the accounts.
  const start = state.tx.find(t => t.debtId === debt.id && t.role === 'start');
  const { dir, person, date, due, account, note } = debtFields(state.accounts.filter(a => isAsset(a) && (!a.archived || a.id === start?.accountId)));
  openForm({
    page: true,
    title: 'Edit utang',
    values: { ...debt, debtAccount: start?.accountId || '' },
    fields: [dir, person, { key: 'amount', label: 'Amount', type: 'money', required: true }, [date, due], account, note],
    check(v) {
      const paid = debt.amount - L.debtLeft(state, debt);
      return v.amount < paid ? { amount: `${money(paid)} is already paid, so this can't be lower.` } : {};
    },
    danger: {
      label: 'Delete',
      run() {
        close();
        commit(() => {
          state.debts = state.debts.filter(x => x !== debt);
          state.tx = state.tx.filter(t => t.debtId !== debt.id);
        }, 'Deleted, along with its payments');
      },
    },
    save: v => commit(() => {
      Object.assign(debt, typedDebt(v));
      for (const t of state.tx) if (t.debtId === debt.id && t.role === 'pay') t.sign = iOwe(debt) ? -1 : 1;
      state.tx = state.tx.filter(t => t !== start);
      if (!v.debtAccount) return;
      const kept = start && { id: start.id, created: start.created, time: start.date === v.date ? L.timeOf(start) : timeFor(v.date) };
      state.tx.push(loanTx(debt, { ...kept, accountId: v.debtAccount }));
    }, 'Changes saved'),
  });
}
const typedDebt = v => ({ dir: v.dir, person: v.person, amount: v.amount, date: v.date, due: v.due, note: v.note });
// The money moving when it was lent or borrowed.
const loanTx = (debt, more) => newTx({ type: 'debt', role: 'start', debtId: debt.id, sign: iOwe(debt) ? 1 : -1, amount: debt.amount, date: debt.date, ...more });
export function addDebt(v) {
  const debt = { id: L.uid(), ...typedDebt(v) };
  commit(() => {
    state.debts.push(debt);
    if (v.accountId) state.tx.push(loanTx(debt, { time: v.time ?? timeFor(v.date), accountId: v.accountId }));
  }, 'Utang added');
}

// ---------- Payments ----------
export const openDebts = dir => state.debts.filter(debt => debt.dir === dir && L.debtLeft(state, debt) > 0);
export function addPayment(debt, { amount, date, time, note, accountId }) {
  const left = L.debtLeft(state, debt) - amount;
  const payment = { type: 'debt', role: 'pay', debtId: debt.id, sign: iOwe(debt) ? -1 : 1, amount, date, time: time ?? timeFor(date), accountId: accountId || null };
  if (note) payment.note = note;
  commit(() => state.tx.push(newTx(payment)), left ? `Payment saved. ${money(left)} left.` : 'All settled 🎉');
}
const paymentTitle = debt => (iOwe(debt) ? `You paid ${debt.person}` : `${debt.person} paid you`);

function paymentForm(debt) {
  const left = L.debtLeft(state, debt), own = accounts(isAsset);
  openForm({
    title: paymentTitle(debt),
    saveLabel: iOwe(debt) ? 'Pay' : 'Collect',
    values: { how: 'all', date: today, accountId: own[0]?.id || '' },
    fields: [
      { key: 'how', label: 'How much?', type: 'seg', options: [['all', `All ${money(left)}`], ['part', 'Part of it']] },
      { key: 'amount', label: 'Amount paid', type: 'money', required: true, big: true, placeholder: '0', hideLabel: true, hint: `Out of ${money(left)} left.`, showIf: v => v.how === 'part' },
      { key: 'accountId', label: iOwe(debt) ? 'Pay with' : 'Goes to', type: 'pills', optional: true, options: [...accountOptions(own), NO_ACCOUNT] },
      { key: 'date', label: 'Date', type: 'date', max: today },
    ],
    onInput(key, value) {
      if (key !== 'how' || value !== 'part') return;
      refreshForm();
      $('#f-amount').focus();
    },
    check: v => (v.amount > left ? { amount: `Only ${money(left)} is left.` } : {}),
    save: v => addPayment(debt, { ...v, amount: v.how === 'all' ? left : v.amount }),
  });
}
export function editDebtPayment(tx) {
  const debt = byId('debts', tx.debtId), most = L.debtLeft(state, debt) + tx.amount;
  const own = state.accounts.filter(a => isAsset(a) && (!a.archived || a.id === tx.accountId));
  openForm({
    title: paymentTitle(debt),
    values: { amount: tx.amount, accountId: tx.accountId || '', date: tx.date, time: L.timeOf(tx) },
    fields: [
      { key: 'amount', label: 'Amount paid', type: 'money', required: true, big: true, hideLabel: true, hint: `This can be up to ${money(most)}.` },
      { key: 'accountId', label: iOwe(debt) ? 'Pay with' : 'Goes to', type: 'pills', optional: true, options: [...accountOptions(own), NO_ACCOUNT] },
      dateAndTime(),
    ],
    check: v => (v.amount > most ? { amount: `That's more than the ${money(most)} left to pay.` } : inFuture(v)),
    danger: { label: 'Delete', run: () => deleteTransaction(tx) },
    save: v => saveEntry(tx, { amount: v.amount, accountId: v.accountId || null, date: v.date, time: v.time }),
  });
}

export const utangActions = {
  debt: d => showDebt(byId('debts', d.id)),
  editDebt: d => debtForm(byId('debts', d.id)),
  payDebt: d => paymentForm(byId('debts', d.id)),
};

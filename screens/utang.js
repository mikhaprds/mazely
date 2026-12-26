// Utang: money you owe people and money they owe you.
import * as L from '../logic.js';
import { $, esc } from '../ui/dom.js';
import { commit, state, today } from '../ui/state.js';
import { day, dueWhen, money } from '../ui/format.js';
import { accounts, byId, isAsset, newest, newTx, sum, timeFor } from '../ui/lookups.js';
import { emoji } from '../ui/icons.js';
import { card, empty, section, track, txRow } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountFieldType, accountOptions, openForm, refreshForm } from '../ui/form.js';
import { dateAndTime, deleteTransaction, inFuture, saveEntry } from './transaction.js';

const iOwe = debt => debt.dir === 'owe';
const NO_ACCOUNT = ['', "Don't change an account"];

// ---------- The tab ----------
export function utangTab() {
  if (!state.debts.length) {
    return `<section>${empty('🤝', 'No utang on record', 'Keep track of what you owe people and what they owe you.', '<button class="btn" data-a="editDebt">Add utang</button>')}</section>`;
  }
  const list = state.debts.map(debt => ({ debt, left: L.debtLeft(state, debt) }));
  list.sort((a, b) => ((a.debt.due || '9') < (b.debt.due || '9') ? -1 : 1));
  const open = list.filter(x => x.left > 0), settled = list.filter(x => x.left <= 0);
  return group('You owe', open.filter(x => iOwe(x.debt)))
    + group('They owe you', open.filter(x => !iOwe(x.debt)))
    + (settled.length ? section('Settled', card(settled.map(debtRow).join(''))) : '');
}
function group(title, list) {
  if (!list.length) return '';
  const total = list.length > 1 ? `<span class="muted num">${money(sum(list, x => x.left))} left</span>` : '';
  return section(title, card(list.map(debtRow).join('')), total);
}
function debtRow({ debt, left }) {
  const paid = debt.amount - left, open = left > 0, partly = open && paid, late = open && debt.due && debt.due < today;
  const note = [partly && `${money(paid)} of ${money(debt.amount)} paid`, debt.note].filter(Boolean).join(', ') || `Since ${day(debt.date)}`;
  let small = '';
  if (!open) small = iOwe(debt) ? 'you paid' : 'paid you';
  else if (debt.due) small = (late ? 'was due ' : 'due ') + day(debt.due);
  else if (paid) small = 'left';
  return `<button class="row" data-a="debt" data-id="${esc(debt.id)}">${emoji(iOwe(debt) ? '🫴' : '🫶')}<span class="grow"><span class="t">${esc(debt.person)}</span><span class="s">${esc(note)}</span>${partly ? track(paid / debt.amount * 100) : ''}</span><span class="amt num ${late ? 'bad' : ''}">${money(open ? left : debt.amount)}<small>${small}</small></span></button>`;
}

// ---------- One utang ----------
function showDebt(debt) {
  const left = L.debtLeft(state, debt), open = left > 0, paid = debt.amount - left;
  const history = state.tx.filter(t => t.debtId === debt.id).sort(newest);
  const label = !open ? 'Settled' : iOwe(debt) ? 'You still owe' : 'Still owes you';
  const due = debt.due && open ? `<span class="${debt.due < today ? 'bad' : 'muted'}">Due ${dueWhen(debt.due)}</span>` : '';
  const progress = open && paid > 0 ? `${track(paid / debt.amount * 100)}<span class="muted num">${money(paid)} of ${money(debt.amount)} paid</span>` : '';
  const pay = open ? `<button type="button" class="btn wide" data-a="payDebt" data-id="${esc(debt.id)}">Record a payment</button>` : '';
  show(debt.person, `<div class="figure"><span class="muted">${label}</span><b class="num">${money(Math.max(0, left))}</b>${due}${progress}</div>
    ${pay}
    ${history.length ? section('History', card(history.map(t => txRow(t, { date: true })).join(''))) : ''}`, { edit: ['editDebt', debt.id] });
}

export function debtForm(debt) {
  // The loan itself is a transaction too, if it moved money in one of the accounts.
  const start = debt && state.tx.find(t => t.debtId === debt.id && t.role === 'start');
  const own = state.accounts.filter(a => isAsset(a) && (!a.archived || a.id === start?.accountId));
  openForm({
    title: debt ? 'Edit utang' : 'Add utang',
    values: debt ? { ...debt, accountId: start?.accountId || '' } : { dir: 'owed', date: today, accountId: '' },
    fields: [
      { key: 'dir', label: 'Who owes?', type: 'seg', options: [['owed', 'They owe me'], ['owe', 'I owe them']] },
      { key: 'person', label: 'Person', type: 'text', placeholder: 'Name' },
      { key: 'amount', label: 'Amount', type: 'money', required: true },
      [
        { key: 'date', label: 'Date', type: 'date', max: today },
        { key: 'due', label: 'Due (optional)', type: 'date', optional: true },
      ],
      { key: 'accountId', label: 'Account to change', type: accountFieldType(own), optional: true, options: [['', "None, it's already in my balance"], ...accountOptions(own)], hint: 'Choose one if the money is moving now. Utang never counts as spending or income.' },
      { key: 'note', label: 'Note (optional)', type: 'text', optional: true, placeholder: 'Concert ticket' },
    ],
    check(v) {
      const paid = debt ? debt.amount - L.debtLeft(state, debt) : 0;
      return v.amount < paid ? { amount: `${money(paid)} is already paid, so this can't be lower.` } : {};
    },
    danger: debt && {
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
      const item = debt || { id: L.uid() };
      Object.assign(item, { dir: v.dir, person: v.person, amount: v.amount, date: v.date, due: v.due, note: v.note });
      if (!debt) state.debts.push(item);
      for (const t of state.tx) if (t.debtId === item.id && t.role === 'pay') t.sign = iOwe(item) ? -1 : 1;
      state.tx = state.tx.filter(t => t !== start);
      if (!v.accountId) return;
      const kept = start && { id: start.id, created: start.created, time: start.date === v.date ? L.timeOf(start) : timeFor(v.date) };
      state.tx.push(newTx({ ...kept, type: 'debt', role: 'start', debtId: item.id, sign: iOwe(item) ? 1 : -1, amount: v.amount, date: v.date, accountId: v.accountId }));
    }, debt ? 'Changes saved' : 'Utang added'),
  });
}

// ---------- Payments ----------
const paymentTitle = (debt, whenIOwe) => (iOwe(debt) ? `${whenIOwe} ${debt.person}` : `${debt.person} paid you`);

function paymentForm(debt) {
  const left = L.debtLeft(state, debt), own = accounts(isAsset);
  openForm({
    title: paymentTitle(debt, 'Pay back'),
    values: { how: 'all', date: today, accountId: own[0]?.id || '' },
    fields: [
      { key: 'how', label: 'How much?', type: 'seg', options: [['all', `All ${money(left)}`], ['part', 'Part of it']] },
      { key: 'amount', label: 'Amount paid', type: 'money', required: true, big: true, placeholder: '0', hideLabel: true, hint: `Out of ${money(left)} left.`, showIf: v => v.how === 'part' },
      { key: 'accountId', label: iOwe(debt) ? 'From' : 'Goes to', type: accountFieldType(own), optional: true, options: [...accountOptions(own), NO_ACCOUNT] },
      { key: 'date', label: 'Date', type: 'date', max: today },
    ],
    onInput(key, value) {
      if (key !== 'how' || value !== 'part') return;
      refreshForm();
      $('#f-amount').focus();
    },
    check: v => (v.amount > left ? { amount: `Only ${money(left)} is left.` } : {}),
    save(v) {
      const amount = v.how === 'all' ? left : v.amount;
      const payment = { type: 'debt', role: 'pay', debtId: debt.id, sign: iOwe(debt) ? -1 : 1, amount, date: v.date, accountId: v.accountId || null };
      commit(() => state.tx.push(newTx(payment)), amount === left ? 'All settled 🎉' : `Payment saved. ${money(left - amount)} left.`);
    },
  });
}
export function editDebtPayment(tx) {
  const debt = byId('debts', tx.debtId), most = L.debtLeft(state, debt) + tx.amount;
  const own = state.accounts.filter(a => isAsset(a) && (!a.archived || a.id === tx.accountId));
  openForm({
    title: paymentTitle(debt, 'You paid'),
    values: { amount: tx.amount, accountId: tx.accountId || '', date: tx.date, time: L.timeOf(tx) },
    fields: [
      { key: 'amount', label: 'Amount paid', type: 'money', required: true, big: true, hideLabel: true, hint: `This can be up to ${money(most)}.` },
      { key: 'accountId', label: iOwe(debt) ? 'From' : 'Goes to', type: accountFieldType(own), optional: true, options: [...accountOptions(own), NO_ACCOUNT] },
      dateAndTime(),
    ],
    check: v => (v.amount > most ? { amount: `That's more than the ${money(most)} left to pay.` } : inFuture(v)),
    danger: { label: 'Delete', run: () => deleteTransaction(tx) },
    save: v => saveEntry(tx, { amount: v.amount, accountId: v.accountId || null, date: v.date, time: v.time }),
  });
}

export const utangActions = {
  debt: d => showDebt(byId('debts', d.id)),
  editDebt: d => debtForm(d.id && byId('debts', d.id)),
  payDebt: d => paymentForm(byId('debts', d.id)),
};

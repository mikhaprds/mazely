// Adding or editing an expense, income, or transfer. It has a page of its own.
import * as L from '../logic.js';
import { toast } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { day, toInput } from '../ui/format.js';
import { accounts, accOf, byId, catOf, isAsset, nameOf, newTx, noteOf, payFrom, PROVIDERS, providersInUse, timeFor } from '../ui/lookups.js';
import { emoji } from '../ui/icons.js';
import { close } from '../ui/sheet.js';
import { accountFieldType, accountOptions, openForm, typedValues } from '../ui/form.js';
import { accountForm, editCorrection } from './accounts.js';
import { newPlanDefaults } from './pay-later.js';
import { debtForm, editDebtPayment } from './utang.js';

export const dateAndTime = showIf => [
  { key: 'date', label: 'Date', type: 'date', max: today, showIf },
  { key: 'time', label: 'Time (optional)', type: 'time', optional: true, showIf },
];
export const inFuture = v => (v.date === L.todayStr() && v.time > L.clock() ? { time: "This can't be in the future." } : {});

// Paying with a pay later account adds an item there instead of a transaction. Those
// accounts sit next to the real ones; the value is "later:" and the name.
const NEW_LATER = 'later:';
const isLater = v => !!v.accountId?.startsWith(NEW_LATER);
const providerIn = v => (v.accountId === NEW_LATER ? v.provider || v.other?.trim() || '' : v.accountId.slice(NEW_LATER.length));
function payLaterOptions() {
  const mine = providersInUse();
  return [
    ...mine.map(name => [NEW_LATER + name, name, emoji('🛍️')]),
    [NEW_LATER, mine.length ? 'Other pay later' : 'Pay later', emoji('🧾')],
  ];
}

// `tx` is the entry to edit. `cardPayment` is what's filled in when paying a card,
// which is short enough for a drawer.
export function transactionForm(tx, cardPayment) {
  if (!accounts().length) {
    accountForm();
    return toast('Add an account first.');
  }
  // Removed accounts still show for the entries that used them.
  const usable = id => state.accounts.filter(a => !a.archived || a.id === id);
  const all = usable(tx?.accountId), from = all.filter(isAsset), to = usable(tx?.toAccountId);
  const fee = tx && state.tx.find(t => t.feeOf === tx.id);
  const unused = PROVIDERS.filter(name => !providersInUse().includes(name));
  const lastUsed = all.find(a => a.id === state.settings.lastAccount) || all[0];

  const values = {
    kind: 'expense',
    date: today,
    time: L.clock(),
    accountId: lastUsed.id,
    inAccount: from[0]?.id,
    fromId: from[0]?.id,
    toId: to.find(a => a.id !== from[0]?.id)?.id,
    count: 3,
    first: L.addMonths(today, 1),
    provider: unused[0] || '',
    ...cardPayment,
  };
  if (tx) {
    Object.assign(values, {
      kind: tx.type,
      amount: tx.amount,
      date: tx.date,
      time: L.timeOf(tx),
      name: nameOf(tx),
      note: noteOf(tx),
      accountId: tx.accountId,
      inAccount: tx.accountId,
      fromId: tx.accountId,
      toId: tx.toAccountId,
      cat: tx.categoryId,
      catIn: tx.categoryId,
      fee: fee?.amount,
    });
  }

  const kindOf = v => v.kind || values.kind;
  const isExpense = v => kindOf(v) === 'expense', isIncome = v => kindOf(v) === 'income', isTransfer = v => kindOf(v) === 'transfer';
  const canPayLater = !tx && !cardPayment;
  const onLater = v => isExpense(v) && isLater(v), onNewLater = v => onLater(v) && v.accountId === NEW_LATER;
  const notLater = v => !onLater(v);
  const canTransfer = from.length && state.accounts.length > 1;
  const kinds = [['expense', 'Expense'], ['income', 'Income'], ...(canTransfer ? [['transfer', 'Transfer']] : [])];
  const accountField = (key, label, list, showIf, extra = []) => ({
    key, label, type: accountFieldType(list), options: [...accountOptions(list), ...extra], showIf,
  });
  const laterFields = [
    { key: 'provider', label: 'Which one?', type: 'select', optional: true, options: [...unused.map(x => [x, x]), ['', 'Other']], showIf: onNewLater },
    { key: 'other', label: 'Its name (optional)', type: 'text', optional: true, placeholder: 'Tita’s store', showIf: v => onNewLater(v) && !v.provider },
    [
      { key: 'count', label: 'How many payments', type: 'whole', min: 1, max: 120, showIf: onLater },
      { key: 'each', label: 'Each payment', type: 'money', required: true, showIf: onLater },
    ],
    { key: 'first', label: 'First due date', type: 'date', showIf: onLater, hint: 'If there is interest, change "Each payment" to the amount your app shows. It counts as spending as you pay it.' },
  ];

  let timeTyped = !!tx, eachTyped = false;
  openForm({
    page: !cardPayment,
    title: cardPayment ? cardPayment.title : tx ? 'Edit transaction' : 'Add transaction',
    values,
    focus: cardPayment ? 'amount' : tx ? null : 'name',
    fields: [
      ...(cardPayment ? [] : [{ key: 'kind', label: 'Type', type: 'seg', options: kinds, hideLabel: true }]),
      { key: 'name', label: 'Name (optional)', type: 'text', optional: true, placeholder: 'Jollibee, Grab, Shopee…' },
      { key: 'amount', label: 'Amount in pesos', type: 'money', required: true, big: true, placeholder: '0', hideLabel: true },
      { key: 'cat', label: 'Category', type: 'category', kind: 'expense', showIf: isExpense },
      { key: 'catIn', label: 'Category', type: 'category', kind: 'income', showIf: isIncome },
      accountField('accountId', 'Paid with', all, isExpense, canPayLater ? payLaterOptions() : []),
      ...(canPayLater ? laterFields : []),
      accountField('inAccount', 'Goes to', all, isIncome),
      accountField('fromId', 'From', from, isTransfer),
      accountField('toId', 'To', to, isTransfer),
      { key: 'fee', label: 'Transfer fee, if any', type: 'money', showIf: isTransfer },
      dateAndTime(notLater),
      { key: 'note', label: 'Note (optional)', type: 'text', optional: true, placeholder: 'Anything to remember', showIf: notLater },
    ],
    onInput(key, value, set) {
      if (key === 'time') timeTyped = true;
      if (key === 'date' && !timeTyped) set('time', timeFor(value));
      const typed = typedValues();
      if (!onLater(typed)) return;
      if (key === 'accountId' || key === 'provider') set('first', newPlanDefaults(providerIn(typed)).first);
      // Splits the amount evenly, until a different payment is typed in.
      if (key === 'each') eachTyped = !!value;
      if (eachTyped || key === 'each') return;
      const total = L.parseMoney(typed.amount || ''), count = +typed.count;
      set('each', total > 0 && count >= 1 ? toInput(Math.round(total / count)) : '');
    },
    check: v => (isTransfer(v) && v.fromId === v.toId ? { toId: 'Choose a different account.' } : inFuture(v)),
    danger: tx && { label: 'Delete', run: () => deleteTransaction(tx) },
    save: v => (onLater(v) ? savePayLater(v) : saveTransaction({ ...v, kind: kindOf(v) }, tx)),
  });
}

function saveTransaction(v, old) {
  const where = {
    expense: { accountId: v.accountId, categoryId: v.cat },
    income: { accountId: v.inAccount, categoryId: v.catIn },
    transfer: { accountId: v.fromId, toAccountId: v.toId },
  }[v.kind];
  const added = {
    expense: () => 'Expense saved',
    income: () => 'Income saved',
    transfer: () => (accOf(v.toId).type === 'card' ? 'Card payment saved' : 'Transfer saved'),
  }[v.kind];
  commit(() => {
    const entry = newTx({ type: v.kind, amount: v.amount, date: v.date, time: v.time, name: v.name || '', note: v.note || '', ...where });
    if (old) {
      entry.id = old.id;
      if (old.date === v.date) entry.created = old.created;
      // Stays linked to the bill or plan it came from.
      if (v.kind === 'expense') {
        for (const link of ['recurringId', 'planId', 'times', 'feeOf']) if (old[link]) entry[link] = old[link];
      }
      removeWithFee(old);
    }
    state.tx.push(entry);
    if (v.fee) {
      state.tx.push(newTx({ type: 'expense', amount: v.fee, date: v.date, time: v.time, accountId: v.fromId, categoryId: 'fees', name: 'Transfer fee', feeOf: entry.id }));
    }
    if (v.kind === 'expense') state.settings.lastAccount = v.accountId;
  }, old ? 'Changes saved' : added());
}
function savePayLater(v) {
  const provider = providerIn(v);
  const plan = {
    id: L.uid(),
    provider,
    name: v.name || catOf(v.cat).name,
    amount: v.each,
    count: v.count,
    paidBefore: 0,
    first: v.first,
    day: +v.first.slice(8),
    auto: false,
    accountId: newPlanDefaults(provider).accountId,
    categoryId: v.cat,
  };
  ui.tab = 'bills';
  ui.bills = 'later';
  commit(() => state.plans.push(plan), `Added to ${provider || 'pay later'}. First payment ${day(v.first)}.`);
  scrollTo(0, 0);
}

const removeWithFee = tx => { state.tx = state.tx.filter(t => t.id !== tx.id && t.feeOf !== tx.id); };
export function deleteTransaction(tx) {
  close();
  const plan = tx.planId && byId('plans', tx.planId);
  commit(() => {
    removeWithFee(tx);
    if (plan) plan.auto = false; // otherwise it would log itself again right away
  }, plan ? 'Deleted. This plan will now ask first.' : 'Deleted');
}
// For the short forms that change a few details of an entry.
export function saveEntry(tx, change) {
  commit(() => {
    if (change.date !== tx.date) tx.created = L.stamp();
    Object.assign(tx, change);
  }, 'Changes saved');
}

function openTransaction(tx) {
  if (tx.type === 'adjust') return editCorrection(tx);
  if (tx.type !== 'debt') return transactionForm(tx);
  // The first entry of an utang is the loan itself, so it's edited there.
  return tx.role === 'start' ? debtForm(byId('debts', tx.debtId)) : editDebtPayment(tx);
}
function payCard(card) {
  const own = accounts(isAsset);
  if (!own.length) {
    accountForm();
    return toast('Add the account you pay from first.');
  }
  const { remaining, owed } = L.cardInfo(state, card, today);
  transactionForm(null, {
    title: `Pay ${card.name}`,
    kind: 'transfer',
    amount: remaining || owed,
    fromId: (payFrom(card) || own[0]).id,
    toId: card.id,
  });
}
export const transactionActions = {
  add: () => transactionForm(),
  tx: d => openTransaction(byId('tx', d.id)),
  payCard: d => payCard(byId('accounts', d.id)),
};

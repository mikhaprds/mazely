// Adding or editing an expense, income, or transfer. It has a page of its own. Money
// lent, borrowed, collected, or paid back is added here too, and goes to Utang.
import * as L from '../logic.js';
import { $, esc, sheet, toast } from '../ui/dom.js';
import { commit, forgetUndo, persist, state, today, ui } from '../ui/state.js';
import { day, groupDigits, money, toInput } from '../ui/format.js';
import { accOf, accounts, byId, cardFees, catOf, isAsset, nameOf, newest, newTx, noteOf, payFrom, PROVIDERS, providersInUse, timeFor } from '../ui/lookups.js';
import { catChip, emoji, iconChip, iconOf, laterChip, svg } from '../ui/icons.js';
import { billItems } from '../ui/parts.js';
import { close, reveal } from '../ui/sheet.js';
import { categoryLine, chooseCategory, refreshCategoryLine } from '../ui/category-field.js';
import { finishedName, matches, matchList, showMatches } from '../ui/category-match.js';
import { accountOptions, amountPaid, form, knownAmount, openForm, payWith, showChosen, typedValues } from '../ui/form.js';
import { accountForm, editCorrection } from './accounts.js';
import { newPlanDefaults } from './pay-later.js';
import { addDebt, addPayment, debtForm, editDebtPayment, openDebts, showDebt } from './utang.js';

// `max` is the latest day it can be, and `timeIf` when to ask for the time.
export const dateAndTime = (showIf, { max = today, timeIf = showIf } = {}) => ({
  group: 'when',
  fields: [
    { key: 'date', label: 'Date', type: 'date', max, words: true, showIf },
    { key: 'time', label: 'Time (optional)', type: 'time', optional: true, words: true, showIf: timeIf },
  ],
});
export const inFuture = v => (v.date === L.todayStr() && v.time > L.clock() ? { time: "This can't be in the future." } : {});

// A purchase on pay later is added to that account's items instead of the transactions.
// Those accounts have their own line under "Paid with". The value is "later:" and the name.
const LATER = 'later:', OTHER = LATER; // no name yet
const providerIn = v => (v.accountId === OTHER ? v.other?.trim() || '' : v.accountId.slice(LATER.length));
function payLaterOptions() {
  const mine = providersInUse(), names = [...mine, ...PROVIDERS.filter(name => !mine.includes(name))];
  return [...names.map(name => [LATER + name, name, laterChip(name)]), [OTHER, 'Other', emoji('🧾')]];
}

// What can be logged for utang. You can only collect or pay back what's still open.
const owedPill = debt => [debt.id, `${debt.person}, ${money(L.debtLeft(state, debt))}`];
function utangOptions() {
  const all = [['lent', 'Lent'], ['borrowed', 'Borrowed']];
  if (openDebts('owed').length) all.push(['collected', 'Collected']);
  if (openDebts('owe').length) all.push(['repaid', 'Paid back']);
  return all;
}

// Interest is edited like any other income.
const typeOf = t => (t.type === 'interest' ? 'income' : t.type);

// `tx` is the entry to edit. A new one can start `from` a pinned entry, or an earlier one.
export function transactionForm(tx, from) {
  if (!accounts().length) {
    accountForm();
    return toast('Add an account first.');
  }
  // Removed accounts still show for the entries that used them.
  const usable = id => state.accounts.filter(a => !a.archived || a.id === id);
  const start = from, all = usable(tx?.accountId), own = all.filter(isAsset), to = usable(tx?.toAccountId);
  const fee = tx && state.tx.find(t => t.feeOf === tx.id);
  // Each type starts with the accounts it used last.
  const { lastAccount, lastIncome, lastFrom, lastTo } = state.settings;
  const lastUsed = all.find(a => a.id === lastAccount) || all[0];
  const paidFrom = own.find(a => a.id === lastFrom) || own[0], others = to.filter(a => a.id !== paidFrom?.id);

  const values = {
    kind: 'expense',
    date: today,
    time: L.clock(),
    accountId: lastUsed.id,
    inAccount: (own.find(a => a.id === lastIncome) || own[0])?.id,
    fromId: paidFrom?.id,
    toId: (others.find(a => a.id === lastTo) || others[0])?.id,
    count: 3,
    first: L.addMonths(today, 1),
    utang: 'lent',
    utangAccount: (own.find(a => a.id === lastAccount) || own[0])?.id,
    collectFrom: openDebts('owed')[0]?.id,
    payBackTo: openDebts('owe')[0]?.id,
  };
  if (tx) {
    Object.assign(values, {
      kind: typeOf(tx),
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
      goalId: tx.goalId,
      budgetId: tx.budgetId,
      skip: tx.skip ? 'yes' : '',
    });
  }
  if (start) {
    const inUse = id => (accounts().some(a => a.id === id) ? id : null), ownOnly = id => (own.some(a => a.id === id) ? id : null), category = byId('categories', start.categoryId)?.archived ? null : start.categoryId;
    const filled = {
      kind: typeOf(start), amount: start.amount, name: nameOf(start), note: noteOf(start), accountId: inUse(start.accountId), inAccount: inUse(start.accountId),
      fromId: ownOnly(start.accountId), utangAccount: ownOnly(start.accountId), toId: inUse(start.toAccountId), cat: category, catIn: category, goalId: start.goalId, budgetId: start.budgetId, skip: start.skip && 'yes',
    };
    for (const [key, value] of Object.entries(filled)) if (value != null) values[key] = value;
    // Money for a goal shouldn't go back to where it came from.
    if (values.fromId === values.toId) values.toId = to.find(a => a.id !== values.fromId && isAsset(a))?.id;
  }

  const kindOf = v => v.kind || values.kind;
  const isExpense = v => kindOf(v) === 'expense', isIncome = v => kindOf(v) === 'income', isTransfer = v => kindOf(v) === 'transfer', isUtang = v => kindOf(v) === 'utang';
  const isLoan = v => isUtang(v) && ['lent', 'borrowed'].includes(v.utang), isUtangKind = kind => v => isUtang(v) && v.utang === kind;
  // Which one is being collected or paid back.
  const debtIn = v => isUtang(v) && !isLoan(v) && byId('debts', v.utang === 'collected' ? v.collectFrom : v.payBackTo);
  const canPayLater = !tx;
  const onLater = v => isExpense(v) && !!v.accountId?.startsWith(LATER);
  const notLater = v => !onLater(v);
  // Something new with a later date is only counted once it's paid.
  const isUpcoming = v => !tx && (isExpense(v) || isIncome(v)) && notLater(v) && v.date > today;
  const goals = state.goals.filter(g => g.id === values.goalId || !L.goalInfo(state, g, today).done);
  const budgets = state.budgets.filter(b => b.mode === 'added' && (b.id === values.budgetId || b.period !== 'once' || b.end >= today));
  const choose = (key, label, list, showIf) => (list.length ? [{ key, label, type: 'pills', optional: true, options: [['', 'None'], ...list.map(x => [x.id, x.name, iconChip(iconOf(x))])], showIf }] : []);
  const canTransfer = own.length && state.accounts.length > 1;
  const kinds = [['expense', 'Expense'], ['income', 'Income'], ...(canTransfer ? [['transfer', 'Transfer']] : []), ...(!tx && own.length ? [['utang', 'Utang']] : [])];
  // Cards and pay later are paid for later, so they're on a second line together.
  const cards = own.length ? all.filter(a => !isAsset(a)) : [];
  const secondLine = [...accountOptions(cards), ...(canPayLater ? payLaterOptions() : [])];
  const secondLabel = !cards.length ? 'Pay later' : canPayLater ? 'Credit cards and pay later' : 'Credit cards';
  const accountField = (key, label, list, showIf) => ({ key, label, type: 'pills', options: accountOptions(list), showIf });
  const laterFields = [
    { key: 'other', label: 'Its name (optional)', type: 'text', optional: true, placeholder: 'Tita’s store', showIf: v => onLater(v) && v.accountId === OTHER },
    [
      { key: 'count', label: 'How many payments', type: 'whole', min: 1, max: 120, showIf: onLater },
      { key: 'each', label: 'Each payment', type: 'money', required: true, showIf: onLater },
    ],
    { key: 'first', label: 'First due date', type: 'date', showIf: onLater, hint: 'With interest, change "Each payment" to what your app shows.' },
  ];

  const categories = [
    { key: 'cat', label: 'Category', type: 'category', kind: 'expense', drawer: true, showIf: isExpense },
    { key: 'catIn', label: 'Category', type: 'category', kind: 'income', drawer: true, showIf: isIncome },
  ];

  let timeTyped = !!tx, eachTyped = false, filledIn = ''; // the amount left of an utang
  openForm({
    page: true,
    isNew: !tx,
    title: tx ? 'Edit transaction' : 'Add transaction',
    values,
    focus: tx ? null : start ? 'amount' : 'name',
    fields: [
      { key: 'kind', label: 'Type', type: 'seg', options: kinds, hideLabel: true },
      ...(!tx && !start && state.pins.length ? [{ key: 'pins', type: 'html', html: pinned(), showIf: v => !isUtang(v) }] : []),
      { key: 'utang', label: 'What happened', type: 'pills', options: utangOptions(), hideLabel: true, showIf: isUtang },
      { key: 'collectFrom', label: 'From', type: 'pills', options: openDebts('owed').map(owedPill), showIf: isUtangKind('collected') },
      { key: 'payBackTo', label: 'To', type: 'pills', options: openDebts('owe').map(owedPill), showIf: isUtangKind('repaid') },
      {
        group: 'entry',
        fields: [
          { key: 'name', label: 'Name (optional)', type: 'text', optional: true, placeholder: 'Name', hideLabel: true, showIf: v => !isUtang(v) },
          { key: 'person', label: 'Person', type: 'text', placeholder: 'Person', hideLabel: true, showIf: isLoan },
          { key: 'matches', type: 'html', html: matchList },
          { key: 'amount', label: 'Amount in pesos', type: 'money', ...(tx?.type === 'interest' ? { zeroOk: true } : { required: true }), big: true, placeholder: '0', hideLabel: true },
          { key: 'catLine', type: 'html', html: categoryLine(categories), showIf: v => isExpense(v) || isIncome(v) },
        ],
      },
      dateAndTime(notLater, tx ? {} : { max: null, timeIf: v => notLater(v) && !(v.date > today) }),
      { key: 'later', type: 'html', html: '<p class="hint upcoming">This will be upcoming. It won’t change your balance until you mark it as paid.</p>', showIf: isUpcoming },
      ...categories,
      { ...accountField('accountId', 'Paid with', own.length ? own : all, isExpense), more: secondLine.length && { label: secondLabel, options: secondLine } },
      ...(canPayLater ? laterFields : []),
      accountField('inAccount', 'Goes to', all, isIncome),
      accountField('fromId', 'From', own, isTransfer),
      accountField('toId', 'To', to, isTransfer),
      accountField('utangAccount', 'Account', own, isUtang),
      { key: 'due', label: 'Due (optional)', type: 'date', optional: true, showIf: isLoan },
      { key: 'fee', label: 'Transfer fee, if any', type: 'money', showIf: isTransfer },
      { key: 'note', label: 'Note (optional)', type: 'text', optional: true, placeholder: 'Note', hideLabel: true, showIf: notLater },
      ...choose('goalId', 'Goal', goals, v => !isUtang(v) && notLater(v)),
      ...choose('budgetId', 'Budget', budgets, v => isExpense(v) && notLater(v)),
      { key: 'skip', label: 'Leave out of totals', type: 'switch', optional: true, showIf: v => (isExpense(v) || isIncome(v)) && notLater(v) },
    ],
    // The icon next to the name is the one the entry will have in lists. Tapping it
    // chooses the category.
    refresh(typed) {
      const v = isIncome(typed) ? [typed.catInSub, typed.catIn] : isExpense(typed) ? [typed.catSub, typed.cat] : [];
      const category = byId('categories', v[0] || v[1]);
      const icon = $('#entry-icon');
      icon.disabled = isTransfer(typed) || isUtang(typed);
      if (isUtang(typed)) icon.innerHTML = emoji('🤝');
      else if (isTransfer(typed)) icon.innerHTML = emoji(svg('swap'));
      else icon.innerHTML = category ? `${catChip(category)}<span class="pen">${svg('pen')}</span>` : `<span class="chip blank">${svg('plus')}</span>`;
      refreshCategoryLine(category);
    },
    onInput(key, value, set) {
      if (key === 'time') timeTyped = true;
      if (key === 'date' && !timeTyped) set('time', timeFor(value));
      const typed = typedValues();
      if (key === 'name') suggest(value, kindOf(typed), typed);
      if (['kind', 'utang', 'collectFrom', 'payBackTo'].includes(key)) {
        const debt = debtIn(typed), left = debt ? groupDigits(toInput(L.debtLeft(state, debt))) : '';
        if (debt || typed.amount === filledIn) set('amount', left);
        filledIn = left;
      }
      if (!onLater(typed)) return;
      if (key === 'accountId') set('first', newPlanDefaults(providerIn(typed)).first);
      // Splits the amount evenly, until a different payment is typed in.
      if (key === 'each') eachTyped = !!value;
      if (eachTyped || key === 'each') return;
      const total = L.parseMoney(typed.amount || ''), count = +typed.count;
      set('each', total > 0 && count >= 1 ? groupDigits(toInput(Math.round(total / count))) : '');
    },
    check(v) {
      const debt = debtIn(v), left = debt && L.debtLeft(state, debt);
      if (debt && v.amount > left) return { amount: `Only ${money(left)} is left.` };
      if (v.date > today && !isUpcoming(v)) return { date: "This can't be in the future." };
      return isTransfer(v) && v.fromId === v.toId ? { toId: 'Choose a different account.' } : inFuture(v);
    },
    menu: tx ? [['copy', 'again', tx.id, 'Duplicate'], ['pin', 'pin', tx.id, pinOf(tx) ? 'Unpin' : 'Pin']] : start?.pinned && [['pin', 'unpin', start.id, 'Unpin']],
    danger: tx && { label: 'Delete', run: () => deleteTransaction(tx) },
    save(v) {
      const where = { accountId: v.utangAccount };
      if (isLoan(v)) return addDebt({ ...v, ...where, dir: v.utang === 'borrowed' ? 'owe' : 'owed' });
      if (isUtang(v)) return addPayment(debtIn(v), { ...v, ...where });
      if (isUpcoming(v)) return saveUpcoming({ ...v, kind: kindOf(v) });
      return onLater(v) ? savePayLater(v) : saveTransaction({ ...v, kind: kindOf(v) }, tx);
    },
  });
}

// Lists things you've added before and categories that match the name, under its card.
function suggest(name, kind, typed) {
  const chosen = kind === 'income' ? typed.catInSub || typed.catIn : typed.catSub || typed.cat;
  showMatches(kind === 'transfer' ? [] : matches(name, kind, chosen), kind);
  // iPhones drop a scroll that starts during a keystroke.
  setTimeout(reveal, 50);
}
// Choosing one from before also fills in the account it was paid with.
function useMatch({ id, tx, name }) {
  const past = tx && byId('tx', tx), { type } = byId('categories', id), fields = sheet.querySelector('form').elements;
  fields.kind.value = type;
  fields.name.value = past ? nameOf(past) : name || finishedName(fields.name.value, id);
  if (past && form.isNew) fields[type === 'income' ? 'inAccount' : 'accountId'].value = past.accountId;
  showMatches([]);
  chooseCategory(type === 'income' ? 'catIn' : 'cat', id);
  sheet.querySelectorAll('.pills').forEach(showChosen);
  if (!$('#f-amount').value) $('#f-amount').focus();
}
// The list goes away when you move on, but not when it's the list you tapped.
sheet.addEventListener('mousedown', e => { if (e.target.closest('#matches')) e.preventDefault(); });
sheet.addEventListener('focusout', e => {
  const list = $('#matches');
  if (list && !list.contains(e.relatedTarget) && (e.target.id === 'f-name' || list.contains(e.target))) list.hidden = true;
});

// Interest on another day, at another time, or in another account isn't the one that's added by
// itself anymore, so it becomes a regular entry.
const staysInterest = (v, old) => v.kind === 'income' && v.inAccount === old.accountId && v.date === old.date && v.time === L.timeOf(old);
function saveTransaction(v, old) {
  const where = {
    expense: { accountId: v.accountId, categoryId: v.cat },
    income: { accountId: v.inAccount, categoryId: v.catIn },
    transfer: { accountId: v.fromId, toAccountId: v.toId },
  }[v.kind];
  const added = {
    expense: () => 'Expense saved',
    income: () => 'Income saved',
    transfer: () => (accOf(v.toId).type === 'card' ? `${accOf(v.toId).name} bill paid` : 'Transfer saved'),
  }[v.kind];
  commit(() => {
    if (old?.type === 'interest' && staysInterest(v, old)) {
      return L.changeInterest(state, old, { amount: v.amount, name: v.name || '', note: v.note || '', categoryId: v.catIn, ...extras(v) });
    }
    const entry = newTx({ type: v.kind, amount: v.amount, date: v.date, time: v.time, name: v.name || '', note: v.note || '', ...where });
    if (old?.type === 'interest') L.dropInterest(state, old);
    else if (old) {
      entry.id = old.id;
      if (old.date === v.date) entry.created = old.created;
      // Stays linked to the bill or plan it came from.
      if (v.kind === old.type) {
        for (const link of ['recurringId', 'dueDate', 'planId', 'times', 'feeOf']) if (old[link]) entry[link] = old[link];
      }
      removeWithFee(old);
    }
    Object.assign(entry, extras(v));
    state.tx.push(entry);
    if (v.fee) {
      state.tx.push(newTx({ type: 'expense', amount: v.fee, date: v.date, time: v.time, accountId: v.fromId, categoryId: 'fees', name: 'Transfer fee', feeOf: entry.id }));
    }
    // Paying a card isn't a usual transfer, so it isn't remembered.
    if (v.kind === 'expense') state.settings.lastAccount = v.accountId;
    if (v.kind === 'income') state.settings.lastIncome = v.inAccount;
    if (v.kind === 'transfer' && accOf(v.toId).type !== 'card') Object.assign(state.settings, { lastFrom: v.fromId, lastTo: v.toId });
  }, old ? 'Changes saved' : added());
}
const extras = v => ({ ...(v.goalId && { goalId: v.goalId }), ...(v.budgetId && { budgetId: v.budgetId }), ...(v.skip && { skip: true }) });
// It waits in Bills until it's marked as paid, or received.
function saveUpcoming(v) {
  const income = v.kind === 'income', categoryId = income ? v.catIn : v.cat;
  const item = {
    id: L.uid(),
    type: v.kind,
    name: v.name || catOf(categoryId).name,
    amount: v.amount,
    freq: 'once',
    next: v.date,
    day: +v.date.slice(8),
    auto: false,
    accountId: income ? v.inAccount : v.accountId,
    categoryId,
    more: { ...(v.note && { note: v.note }), ...extras(v) },
  };
  commit(() => state.recurring.push(item), `${item.name} added to upcoming, ${day(v.date)}`);
}

// ---------- Pinned entries ----------
// Things you log often, ready to fill in the form. `from` is the entry it was made from.
const pinOf = tx => state.pins.find(p => p.from === tx.id);
const pinned = () => `<div class="pins" role="group" aria-label="Pinned">${state.pins.map(p => `<button type="button" data-a="usePin" data-id="${esc(p.id)}">${p.type === 'transfer' ? emoji(svg('swap')) : catChip(catOf(p.categoryId))}<span>${esc(p.name || (p.type === 'transfer' ? `To ${accOf(p.toAccountId).name}` : catOf(p.categoryId).name))}</span><span class="num">${money(p.amount)}</span></button>`).join('')}</div>`;
function savePins(list) {
  state.pins = list;
  forgetUndo();
  persist();
}
function togglePin(tx, button) {
  const { amount, accountId, toAccountId, categoryId, goalId, budgetId, skip } = tx, type = typeOf(tx);
  const pin = { id: L.uid(), pinned: true, from: tx.id, type, amount, name: nameOf(tx), note: noteOf(tx), accountId, toAccountId, categoryId, goalId, budgetId, skip };
  savePins(pinOf(tx) ? state.pins.filter(p => p.from !== tx.id) : [...state.pins, pin]);
  button.lastChild.textContent = pinOf(tx) ? 'Unpin' : 'Pin';
  toast(pinOf(tx) ? 'Pinned. It’s at the top when you add one.' : 'Unpinned');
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
  commit(() => state.plans.push(plan), `Added to ${provider || 'pay later'}. First payment ${day(v.first)}.`);
}

const removeWithFee = tx => { state.tx = state.tx.filter(t => t.id !== tx.id && t.feeOf !== tx.id); };
export function deleteTransaction(tx) {
  close();
  const plan = tx.planId && byId('plans', tx.planId);
  commit(() => {
    if (tx.type === 'interest') L.dropInterest(state, tx);
    else removeWithFee(tx);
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
  // The first entry of an utang is the loan itself. From a list it opens that utang, to
  // mark it paid or collected, and from there it can be edited.
  if (tx.role !== 'start') return editDebtPayment(tx);
  return sheet.open ? debtForm(byId('debts', tx.debtId)) : showDebt(byId('debts', tx.debtId));
}
function payCard(card) {
  const own = accounts(isAsset);
  if (!own.length) {
    accountForm();
    return toast('Add the account you pay from first.');
  }
  // In Bills, a card's next bill already has its fee. On the card's page, it's only what's owed now.
  const { info: { remaining, owed }, amount } = L.nextCardBill(state, card, today, cardFees(card));
  const known = remaining || (ui.tab === 'bills' ? amount : owed);
  const parts = L.cardBillItems(state, card, today, ui.tab === 'bills' ? cardFees(card) : []);
  parts.items.sort((a, b) => newest(a.tx, b.tx));
  openForm({
    page: true,
    saveLabel: 'Pay',
    title: `${card.name} bill`,
    values: { amount: known, accountId: (payFrom(card) || own[0]).id, date: today },
    fields: [
      ...knownAmount(known),
      { key: 'items', type: 'html', html: billItems(parts) },
      payWith(own),
      { key: 'date', label: 'Date', type: 'date', max: today },
      { key: 'fee', label: 'Transfer fee, if any', type: 'money' },
    ],
    save: v => saveTransaction({ ...v, amount: amountPaid(v, known), kind: 'transfer', fromId: v.accountId, toId: card.id, time: timeFor(v.date) }),
  });
}
export const transactionActions = {
  add: () => transactionForm(),
  addHere: d => transactionForm(null, { type: 'expense', name: '', accountId: d.id }), // from an account's page
  tx: d => openTransaction(byId('tx', d.id)),
  useMatch,
  again: d => transactionForm(null, byId('tx', d.id)),
  usePin: d => transactionForm(null, byId('pins', d.id)),
  pin: d => togglePin(byId('tx', d.id), $('[data-a=pin]')),
  unpin: d => {
    savePins(state.pins.filter(p => p.id !== d.id));
    transactionForm();
  },
  payCard: d => payCard(byId('accounts', d.id)),
  moreItems: () => {
    $('#bill-rest').hidden = false;
    $('[data-a=moreItems]').remove();
  },
};

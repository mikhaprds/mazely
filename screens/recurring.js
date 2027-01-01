// Subscriptions, bills, and income that repeat.
import * as L from '../logic.js';
import { esc, toast } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { day, dueWhen, isLate, money, overdue, plural } from '../ui/format.js';
import { accName, accOf, accounts, byId, catOf, isAsset, isCardFee, sum, timeFor } from '../ui/lookups.js';
import { catChip, iconBtn, svg } from '../ui/icons.js';
import { accLabel, accTag, card, details, doneTag, dueStatus, figure, muted, row, section } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { amountPaid, fieldBox, knownAmount, openForm, payWith, typedValues, USUAL_PAY } from '../ui/form.js';
import { entryCard, nameField, paidWithLines, refreshEntry, suggest } from '../ui/entry.js';
import { accountForm, dayOfMonth } from './accounts.js';
import { addDebt, debtFields } from './utang.js';

const REPEATS = { payday: 'Every payday', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly', once: 'One time' };

export const isIncome = r => r.type === 'income';
export function isSubscription(r) {
  const category = catOf(r.categoryId);
  return !isIncome(r) && (category.id === 'subs' || category.parentId === 'subs');
}
const late = r => !isIncome(r) && isLate(r.next);
const doneWord = r => (isIncome(r) ? 'Received' : isCardFee(r) ? 'Charged' : 'Paid');

// Anything that repeats, and when it's next. Payments already made are in the transactions.
function recurringRow(r, withAccount) {
  // Most things are monthly, so only the others say how often they repeat. Whether
  // it's logged automatically is on the item's own page.
  const off = L.daysOff(L.leavesOn(r, r.next)), date = late(r) ? overdue(r.next) : day(r.next) + (off ? `, ${plural(off, 'day')} unpaid` : '');
  return row({
    action: 'bill',
    id: r.id,
    chip: catChip(catOf(r.categoryId)),
    title: r.name,
    note: withAccount ? { html: `<span>${date}</span>${accTag(accOf(r.accountId))}` } : date,
    late: late(r),
    amount: money(L.amountOn(r), isIncome(r)),
    ...(isIncome(r) && { tone: 'good' }),
    small: r.freq === 'monthly' ? '' : REPEATS[r.freq],
  });
}
// The rows of a list in the order they're due, and what they add up to in a month.
function listOf(list, withAccount) {
  list.sort((a, b) => (a.next < b.next ? -1 : 1));
  // One monthly item already shows its own amount.
  const showTotal = list.length > 1 || list[0]?.freq !== 'monthly';
  const monthly = Math.round(sum(list, L.monthlyCost) / 100) * 100;
  return { rows: card(list.map(r => recurringRow(r, withAccount)).join('')), total: showTotal ? `${money(monthly)} a month` : '' };
}
// Shown in Accounts, under where it goes. The first one is added with the big plus, as income that
// repeats.
export function incomeSection() {
  const all = state.recurring.filter(isIncome), list = all.filter(r => r.freq !== 'once'), once = all.filter(r => r.freq === 'once');
  const coming = once.length ? section('Upcoming income', listOf(once).rows) : '';
  if (!list.length) return coming;
  const { rows, total } = listOf(list);
  const side = `<span class="side">${total && `<span class="muted num">+${total}</span>`}${iconBtn('plus', 'addBill', 'income', 'Add income')}</span>`;
  return coming + section('Regular income', rows, side);
}
const accountWord = r => (isIncome(r) ? 'Goes to' : isCardFee(r) ? 'Charged to' : 'Pay with');
// The same, where it's what's used unless another is picked when paying.
const usualWord = r => (accountWord(r) === 'Pay with' ? USUAL_PAY : accountWord(r));
// The amount and whether it's paid come first, then the details. Once it's paid, the amount
// is what was really paid.
function showBill(r) {
  const income = isIncome(r), fee = isCardFee(r), paid = L.settledBy(state, r, today), id = esc(r.id), word = doneWord(r).toLowerCase();
  const amount = paid ? paid.amount : L.amountOn(r), usual = accOf(r.accountId);
  let status = income ? muted(`Expected ${dueWhen(r.next)}`) : dueStatus(r.next);
  if (paid) status = doneTag(`${doneWord(r)} ${day(paid.date)}${income || fee ? '' : ` with ${esc(accName(accOf(paid.accountId)))}`}`);
  const top = figure(income ? `<span class="good">${money(amount, true)}</span>` : money(amount), status) + details([
    { label: usualWord(r), value: accLabel(usual) },
    paid && { label: income ? 'Next' : 'Next payment', value: day(r.next) + (L.amountOn(r) === amount ? '' : `, ${money(L.amountOn(r))}`) },
    r.leaves?.length && { label: 'Usual pay', value: money(r.amount) },
    ...(r.leaves || []).map(l => ({ action: 'editLeave', id: `${r.id}|${l.id}`, label: 'Unpaid leave' + svg('edit'), note: `From the pay on ${day(l.date > r.next ? l.date : r.next)}`, value: money(-l.amount), under: plural(l.days, 'day') })),
    { label: 'Repeats', value: (r.freq === 'once' ? 'No, one time' : REPEATS[r.freq]) + (r.auto ? ', logged for you' : '') },
    r.more?.note && { label: 'Note', value: esc(r.more.note) },
  ]);
  // Once this one is paid, the button says which one it's for, so nothing is paid twice. What's
  // logged automatically needs no button then.
  const mark = r.auto && paid ? '' : `<button type="button" class="btn wide ${r.auto || paid ? 'soft' : ''}" data-a="confirm" data-id="${id}">Mark ${paid ? day(r.next) + ' ' : ''}as ${word}</button>`;
  const stop = isCardFee(r) ? '' : `<button type="button" class="link stop" data-a="stopRecurring" data-id="${id}">${stopLabel(r)}</button>`;
  const leave = income && r.freq !== 'once' ? `<button type="button" class="btn soft wide" data-a="addLeave" data-id="${id}">Add unpaid leave</button>` : '';
  show(r.name, top + mark + leave + stop, { edit: ['editRecurring', r.id] });
}
const stopLabel = r => (r.freq === 'once' ? 'Delete this one' : isSubscription(r) ? 'Cancel subscription' : isIncome(r) ? 'Stop this income' : 'Stop this bill');
// It's only taken off the list here, so a subscription still has to be canceled with
// the company.
function stopRecurring(r) {
  const message = r.freq === 'once' ? `${r.name} deleted` : isSubscription(r) ? `Removed. Cancel it in ${r.name} too.` : `${r.name} stopped. Past entries stay.`;
  close();
  commit(() => { state.recurring = state.recurring.filter(x => x !== r); }, message);
}

// Days without pay, which come off one of the next few pays. `leave` is the one to edit.
function leaveForm(r, leave) {
  const dates = [r.next];
  while (dates.length < 3) dates.push(L.nextOccurrence(r, dates.at(-1), state.settings.paydays));
  const rate = leave ? Math.round(leave.amount / leave.days) : L.dayRate(r);
  // What the pay on a date would be without this one.
  const before = date => L.amountOn({ ...r, leaves: (r.leaves || []).filter(l => l !== leave) }, date);
  const cost = (days, perDay) => Math.round(days * perDay);
  const back = () => showBill(r);
  openForm({
    title: leave ? 'Edit unpaid leave' : 'Unpaid leave',
    values: { days: leave?.days ?? 1, rate, date: leave && leave.date > r.next ? leave.date : r.next },
    fields: [
      [
        { key: 'days', label: 'Days without pay', type: 'decimal', min: .5, max: 31 },
        { key: 'rate', label: 'Pay for one day', type: 'money', required: true },
      ],
      { key: 'why', type: 'html', html: `<p class="hint" style="margin-top:-12px">${r.dayRate || leave ? 'This is what you used before.' : `This is from ${money(L.monthlyCost(r))} a month and 261 workdays a year.`} Change it if your payslip says something else.</p>` },
      { key: 'date', label: 'Comes off the pay on', type: 'seg', options: dates.map(d => [d, day(d)]) },
      { key: 'result', type: 'html', html: '<div class="card details"><div><span>You’ll receive</span><span class="value num"><span id="leave-left"></span></span></div></div>' },
    ],
    refresh(typed) {
      const off = cost(+typed.days || 0, L.parseMoney(typed.rate || '') || 0);
      document.getElementById('leave-left').textContent = money(Math.max(0, before(typed.date) - off));
    },
    check: v => (cost(v.days, v.rate) > before(v.date) ? { days: 'This is more than the whole pay.' } : {}),
    danger: leave && { label: 'Remove this leave', ask: 'Remove?', run() {
      close();
      commit(() => { r.leaves = r.leaves.filter(l => l !== leave); }, 'Leave removed');
      back();
    } },
    save(v) {
      commit(() => {
        const item = { id: leave?.id || L.uid(), date: v.date, days: v.days, amount: cost(v.days, v.rate) };
        r.leaves = [...(r.leaves || []).filter(l => l !== leave), item].sort((a, b) => (a.date < b.date ? -1 : 1));
        // Yours is kept for next time.
        if (v.rate !== rate) r.dayRate = v.rate;
      }, `${plural(v.days, 'day')} of unpaid leave saved`);
      back();
    },
  });
}

// Two days that are at least 5 days apart.
export const canBePaydays = (a, b) => a >= 1 && b <= 31 && b - a >= 5 && a + 31 - b >= 5;
export const PAYDAY_ERROR = { payB: 'Make this at least 5 days after the first.' };
// Also for income that repeats, in the form for a new transaction.
export const paydayFields = showIf => [dayOfMonth('payA', 'First payday', showIf), dayOfMonth('payB', 'Second payday', showIf)];
export const autoField = more => ({ key: 'auto', label: 'On that date', type: 'seg', options: [['yes', 'Log it for me'], ['no', 'Ask me first']], ...more });
// `r` is the one to edit. A new one can also be an utang: `kind` is what's chosen first.
// From the income list it's always income.
function recurringForm(r, kind = 'expense') {
  const all = accounts(), canRepeat = all.length > 0;
  if (!canRepeat && kind !== 'utang') {
    accountForm();
    return toast('Add an account first.');
  }
  // Income is added and shown in Accounts, so it isn't a choice here.
  const type = r?.type || kind, fixed = !!r || kind === 'income';
  const kinds = fixed ? [[type, type]] : [...(canRepeat ? [['expense', 'Bill', svg('bills')]] : []), ['utang', 'Utang', svg('utang')]];
  const onPaydays = v => repeats(v) && v.freq === 'payday';
  const [payA, payB] = state.settings.paydays;
  const isUtang = v => !r && v.type === 'utang', repeats = v => !isUtang(v);
  const chosenIn = v => (isIncome(v) ? v.catInSub || v.catIn : v.catSub || v.cat);
  const { dir, person, date, due, account, note } = debtFields(accounts(isAsset), isUtang);
  const values = r
    ? { ...r, cat: r.categoryId, catIn: r.categoryId, auto: r.auto ? 'yes' : 'no', payA, payB }
    : { type: kind, payA, payB, catIn: 'salary', freq: 'monthly', auto: 'yes', accountId: all[0]?.id, next: today, dir: kind === 'utang' ? 'owed' : 'owe', date: today, debtAccount: '' };
  const categories = [
    { key: 'cat', label: 'Category', type: 'category', kind: 'expense', drawer: true, showIf: v => v.type === 'expense' },
    { key: 'catIn', label: 'Category', type: 'category', kind: 'income', drawer: true, showIf: isIncome },
  ];
  openForm({
    page: true,
    isNew: !r,
    focus: r ? null : kind === 'utang' ? 'person' : 'name',
    title: !r ? (kind === 'income' ? 'Add income' : 'Add to Bills') : isIncome(r) ? 'Edit income' : 'Edit bill',
    values,
    fields: [
      { key: 'type', label: 'Type', type: 'seg', hideLabel: true, options: kinds, showIf: () => !fixed },
      dir,
      entryCard([nameField({ showIf: repeats }), person], { categories, hasCategory: repeats }),
      ...categories,
      [date, due],
      { key: 'freq', label: 'Repeats', type: 'seg', options: [['monthly', 'Monthly'], ['payday', 'Payday'], ['weekly', 'Weekly'], ['yearly', 'Yearly'], ['once', 'Once']], showIf: repeats },
      paydayFields(onPaydays),
      { key: 'next', label: 'Next date', type: 'date', showIf: repeats },
      autoField({ hint: 'Ask first is best for bills that change, like Meralco or Maynilad.', showIf: repeats }),
      payWith([], { ...paidWithLines(all), label: USUAL_PAY, showIf: repeats }),
      account,
      note,
    ],
    refresh(typed) {
      fieldBox('accountId').querySelector('legend').textContent = isIncome(typed) ? 'Goes to' : r && isCardFee(r) ? 'Charged to' : USUAL_PAY;
      refreshEntry(byId('categories', chosenIn(typed)), isUtang(typed) ? '🤝' : '');
    },
    onInput(key, value, set) {
      const typed = typedValues();
      if (key === 'name') suggest(value, typed.type, chosenIn(typed), true);
      const chosen = key === 'freq' && value === 'payday' && !r, days = [+typed.payA, +typed.payB];
      if (!(chosen || key === 'payA' || key === 'payB') || !canBePaydays(...days)) return;
      set('next', L.addDays(L.paydayPeriod(today, days).end, 1));
    },
    check(v) {
      if (onPaydays(v) && !canBePaydays(v.payA, v.payB)) return PAYDAY_ERROR;
      return repeats(v) && v.next < L.addDays(today, -400) ? { next: 'Pick a date within the past year.' } : {};
    },
    danger: r && { label: isCardFee(r) ? 'Remove this fee' : stopLabel(r), ask: isCardFee(r) ? 'Remove?' : 'Stop it?', run: () => stopRecurring(r) },
    save(v) {
      v.type ||= type;
      // What's added shows in the part it belongs to.
      if (!r && !isIncome(v)) ui.bills = isUtang(v) && v.dir === 'owed' ? 'lent' : 'due';
      return isUtang(v) ? addDebt({ ...v, accountId: v.debtAccount }) : saveRecurring(v);
    },
  });
  function saveRecurring(v) {
    const name = v.name || catOf(v.cat || v.catIn).name;
    commit(() => {
      const item = r || { id: L.uid() };
      // Keep "the 31st" when only other details of a shortened date were edited.
      const sameDate = r && r.next === v.next;
      // A new date or amount moves the leave with it, and a day's pay is worked out again.
      if (r?.leaves && !sameDate) r.leaves = r.leaves.map(l => (l.date <= r.next ? { ...l, date: v.next } : l));
      if (r && (r.amount !== v.amount || r.freq !== v.freq)) delete r.dayRate;
      Object.assign(item, {
        type: v.type,
        name,
        amount: v.amount,
        freq: v.freq,
        next: v.next,
        day: sameDate ? r.day : +v.next.slice(8),
        auto: v.auto === 'yes',
        accountId: v.accountId,
        categoryId: v.cat || v.catIn,
      });
      if (v.freq === 'payday') state.settings.paydays = [v.payA, v.payB];
      if (!r) state.recurring.push(item);
    }, r ? 'Changes saved' : `${name} added`);
  }
}

// Marks a bill as paid, income as received, or a card's fee as charged.
function confirmForm(r) {
  const fee = isCardFee(r), known = isSubscription(r) && L.amountOn(r);
  openForm({
    title: r.name,
    saveLabel: isIncome(r) || fee ? 'Save' : 'Pay',
    values: { amount: L.amountOn(r), date: r.next < today ? r.next : today, accountId: r.accountId },
    focus: known ? '' : 'amount',
    fields: [
      ...(known ? knownAmount(known) : [{ key: 'amount', label: `Amount ${doneWord(r).toLowerCase()}`, type: 'money', required: true, big: true }]),
      payWith(accounts(), { label: accountWord(r) }),
      { key: 'date', label: 'Date', type: 'date', max: today },
      { key: 's', type: 'html', html: `<button type="button" class="btn soft wide" data-a="skip" data-id="${esc(r.id)}">${fee ? 'It was waived' : 'Skip this one'}</button>` },
    ],
    save: v => commit(() => {
      state.tx.push({ ...L.recurringTx(r, v.date, amountPaid(v, known)), accountId: v.accountId, time: timeFor(v.date) });
      moveToNext(r);
    }, fee ? `Added to what you owe on ${accOf(v.accountId).name}` : `${r.name} saved`),
  });
}
const moveToNext = r => L.moveOn(r, state.settings.paydays);

export const recurringActions = {
  bill: d => showBill(byId('recurring', d.id)),
  addLeave: d => leaveForm(byId('recurring', d.id)),
  editLeave: d => {
    const [id, leave] = d.id.split('|'), r = byId('recurring', id);
    leaveForm(r, r.leaves.find(l => l.id === leave));
  },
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

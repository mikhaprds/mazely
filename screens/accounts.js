// Accounts: the list, one account's details, and correcting a balance.
import * as L from '../logic.js';
import { esc } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { comeIn, redraw } from '../ui/redraw.js';
import { open } from '../ui/router.js';
import { lineChart } from '../ui/charts.js';
import { balanceMoney, day, dueFull, dueWhen, money, overdue } from '../ui/format.js';
import { ACCOUNT_TYPES, accName, accOf, accounts, byId, cardFees, catOf, isAsset, isCardPlan, keepPayLater, mainFee, newest, newTx, payFrom, payLaterName, sum } from '../ui/lookups.js';
import { accChip, BANKS, iconBtn, laterChip, ring, svg } from '../ui/icons.js';
import { accLabel, card, details, empty, figure, muted, row, section, subHeader, txRow } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { openForm, payWith, USUAL_PAY } from '../ui/form.js';
import { dateAndTime, deleteTransaction, inFuture, saveEntry } from './transaction.js';
import { incomeSection } from './recurring.js';
import { itemRow, laterNameError, payLaterTotals } from './pay-later.js';

const isCard = a => a.type === 'card';

// ---------- The list ----------
// The balance, or the credit left on a card. What's due on it is in Bills. A card with no
// limit saved shows all that's owed on it. Home has these as rows, and Accounts as tiles.
export function accountRow(a) {
  const base = { action: 'account', id: a.id, chip: accChip(a), title: a.name };
  if (!isCard(a)) {
    const balance = L.balance(state, a);
    return row({ ...base, amount: balanceMoney(balance), tone: balance < 0 ? 'bad' : '' });
  }
  const { available, owed } = L.cardInfo(state, a, today);
  if (available == null) return row({ ...base, amount: balanceMoney(owed), small: 'owed' });
  return row({ ...base, note: `${money(a.limit)} limit`, amount: balanceMoney(available), small: 'left', tone: available < 0 ? 'bad' : '' });
}

function accountTile(a) {
  const tile = (amount, tone, under = '', icon = accChip(a)) => `<button type="button" class="card tile account" data-a="account" data-id="${esc(a.id)}">${icon}<b>${esc(a.name)}</b><span class="sum num ${tone}">${balanceMoney(amount)}</span>${under}</button>`;
  if (!isCard(a)) {
    const balance = L.balance(state, a);
    return tile(balance, balance < 0 ? 'bad' : '');
  }
  const { available, owed } = L.cardInfo(state, a, today);
  if (available == null) return tile(owed, '', muted('owed'));
  // The ring is how much is used. It would give the amount away while balances are hidden.
  const icon = state.settings.hide ? accChip(a) : ring(accChip(a), Math.max(0, owed / a.limit), { label: 'used' });
  return tile(available, available < 0 ? 'bad' : '', muted(`left of ${money(a.limit)}`), icon);
}
// What's left to pay on each. Its payments are in Bills.
function payLaterTiles() {
  const tile = ({ name, left }) => `<button type="button" class="card tile account" data-a="openLater" data-id="${esc(name)}">${laterChip(name)}<b>${esc(name)}</b><span class="sum num">${balanceMoney(left)}</span>${muted('left to pay')}</button>`;
  const list = payLaterTotals();
  return list.length ? section('Pay later', `<div class="tiles">${list.map(tile).join('')}</div>`) : '';
}
const accountTiles = list => `<div class="tiles">${list.map(accountTile).join('')}</div>`;

export function accountsScreen() {
  const list = accounts();
  if (!list.length) {
    const button = '<button class="btn wide" data-a="editAccount">Add an account</button>';
    return `<div class="top"><h1>Accounts</h1></div>${empty('🏦', 'No accounts yet', 'Add cash, MariBank, GCash, and your credit cards.', button)}`;
  }
  const own = list.filter(isAsset), cards = list.filter(isCard);
  // With only one, its own tile already says this.
  const total = own.length > 1 ? `<span class="muted num">${balanceMoney(sum(own, a => L.balance(state, a)))}</span>` : '';
  return `<div class="top"><h1>Accounts</h1><div>${iconBtn('plus', 'editAccount', '', 'Add an account')}</div></div>
    ${own.length ? section('Cash and banks', accountTiles(own), total) : ''}
    ${cards.length ? section('Credit cards', accountTiles(cards)) : ''}
    ${payLaterTiles()}
    ${incomeSection()}
    ${balanceChart()}`;
}
// All accounts together over time: cash and banks, minus what's owed on cards.
const RANGES = [[30, '1M'], [90, '3M'], [180, '6M'], [365, '1Y']];
export function balanceChart() {
  if (!state.tx.length) return '';
  const days = L.balanceHistory(state, today, ui.chartDays), first = days[0], last = days.at(-1), change = last.total - first.total;
  const points = days.map((d, i) => ({ at: i / (days.length - 1), value: d.total, label: day(d.date), amount: balanceMoney(d.total) }));
  const ranges = RANGES.map(([id, label]) => `<button data-a="chartDays" data-id="${id}" aria-pressed="${ui.chartDays === id}">${label}</button>`).join('');
  const moved = state.settings.hide ? '' : change ? `${money(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than on ${day(first.date)}` : 'No change';
  return section('Balance over time', `<div class="card pad"><b class="big num">${balanceMoney(last.total)}</b><p class="muted">${isAnyCard() ? 'Cash and banks, minus your cards. ' : ''}${moved}</p>${lineChart({ points, ends: [day(first.date), 'Today'], about: `Balance from ${day(first.date)} to today. ${moved}` })}<div class="seg small">${ranges}</div></div>`);
}
const isAnyCard = () => accounts(isCard).length > 0;
// A fee that's coming up on a card. Once it's charged, it's part of what's owed.
// The button only shows when the date is near; before that, tapping opens the bill.
function feeRow(fee) {
  const days = L.diffDays(today, fee.next), late = days < 0;
  if (fee.auto || days > (fee.freq === 'yearly' ? 60 : 7)) {
    return row({ action: 'bill', id: fee.id, chip: '', title: fee.name, note: `Due ${day(fee.next)}`, amount: money(fee.amount) });
  }
  return `<div class="row"><span class="grow"><span class="t">${esc(fee.name)}</span><span class="s num ${late ? 'bad' : ''}">${money(fee.amount)}, ${late ? overdue(fee.next) : `due ${dueWhen(fee.next)}`}</span></span><button type="button" class="btn sm soft" data-a="confirm" data-id="${esc(fee.id)}">Mark charged</button></div>`;
}

// ---------- One account ----------
// What's owed on a card is its last statement plus what's on the next one so far.
function cardDetails(a) {
  const info = L.cardInfo(state, a, today), { billed, remaining, owed } = info;
  // Tapping a statement sets its real dates and total. The rest is changed with the pencil at the top.
  const statement = (cycle, rest) => ({
    action: 'statement',
    id: cycle.month + a.id,
    label: `${cycle.about ? 'Around ' : ''}${day(cycle.statement)} statement${svg('right')}`,
    note: `Due ${cycle.about ? 'around ' : ''}${day(cycle.due)}`,
    ...rest,
  });
  const late = info.status === 'overdue', paid = billed - remaining;
  // A monthly fee adds itself to every statement. Others wait to be marked as charged, under "Fees".
  const addsItself = fee => fee.auto && fee.freq === 'monthly';
  const lines = details([
    payFrom(a) && { label: USUAL_PAY, value: accLabel(payFrom(a)) },
    statement(info.last, remaining
      ? { value: balanceMoney(remaining), under: paid > 0 && `${balanceMoney(paid)} paid`, ...(late && { note: dueFull(info.due), tone: 'bad' }) }
      : { value: billed > 0 ? 'Paid' : 'Nothing due', under: billed > 0 && balanceMoney(billed) }),
    statement(info.next, { value: balanceMoney(Math.max(0, info.unbilled)), under: 'so far' }),
    ...cardFees(a).filter(addsItself).map(fee => ({ label: 'Monthly fee', note: `Added on ${day(fee.next)}`, value: money(fee.amount) })),
    info.available != null && { label: 'Credit left', note: `Limit ${money(a.limit)}`, value: balanceMoney(info.available) },
  ]);
  const pay = owed > 0 ? `<button type="button" class="btn wide" data-a="payCard" data-id="${esc(a.id)}">Mark as paid</button>` : '';
  const fees = cardFees(a).filter(fee => !addsItself(fee)).map(feeRow).join('');
  return figure(balanceMoney(Math.abs(owed)), muted(owed < 0 ? 'You paid extra' : 'You owe')) + lines + pay + (fees && section('Fees', card(fees))) + installments(a);
}
// What's being paid in installments with this card, in the order they're due.
function installments(a) {
  const rows = state.plans.filter(plan => plan.accountId === a.id && isCardPlan(plan)).map(plan => ({ plan, info: L.planInfo(state, plan) }))
    .filter(x => x.info.left).sort((x, y) => (x.info.next < y.info.next ? -1 : 1)).map(x => itemRow(x, true)).join('');
  return rows && section('Installments', card(rows));
}
function assetDetails(a, transactions) {
  const balance = L.balance(state, a), top = figure(balance < 0 ? `<span class="bad">${balanceMoney(balance)}</span>` : balanceMoney(balance), muted('Balance'));
  if (!a.interest?.on) return top;
  const rate = a.interest.rates.at(-1);
  if (rate.every && rate.every !== 'day') return top + details([{ label: 'Next interest', value: day(L.nextInterest(rate, today, L.clock())) }]);
  const month = today.slice(0, 7), isInterest = t => t.type === 'interest' || (t.type === 'income' && catOf(t.categoryId).forInterest);
  const earned = transactions.filter(t => isInterest(t) && t.date.startsWith(month));
  return top + details([{ label: 'Interest this month', value: money(sum(earned, t => t.amount), true), tone: 'good' }]);
}
export function accountScreen() {
  const a = byId('accounts', ui.id);
  const list = state.tx.filter(t => t.accountId === a.id || t.toAccountId === a.id).sort(newest);
  const top = isCard(a) ? cardDetails(a) : assetDetails(a, list);
  const latest = list.slice(0, 80).map(t => txRow(t, { date: true, here: a.id })).join('');
  const header = subHeader(accLabel(a), '', 'the last screen', iconBtn('edit', 'editAccount', a.id, 'Edit account'), 'back');
  if (latest) return header + top + section('Transactions', card(latest));
  const text = isCard(a) ? 'What you buy with this card will show up here.' : 'Spending, income, and transfers will show up here.';
  return `${header}${top}<section>${empty('🧾', 'No transactions yet', text, `<button class="btn" data-a="addHere" data-id="${esc(a.id)}">Add one</button>`)}</section>`;
}

// ---------- Add or edit ----------
// MariBank's published rates, filled in to start with. `limit` is in centavos.
const MARIBANK_RATE = { rate: 3.25, limit: 100000000, rateAbove: 3.75, tax: 20 };
const HOW_OFTEN = [['day', 'Daily'], ['month', 'Monthly'], ['quarter', 'Quarterly']];
// Most banks add it on the last day of the month, or of every third month.
function usualInterestDate(every) {
  const month = +today.slice(5, 7), ahead = every === 'quarter' ? (3 - (month % 3)) % 3 : 0;
  return L.addMonths(today, ahead, 31);
}
export const dayOfMonth = (key, label, showIf) => ({ key, label, type: 'whole', min: 1, max: 31, placeholder: '1–31', showIf });

export function accountForm(a) {
  const own = accounts(isAsset), rate = a?.interest?.rates.at(-1) || MARIBANK_RATE;
  const values = {
    type: 'bank',
    color: a?.color || L.accountColor(state.accounts, {}),
    earn: a?.interest?.on ? 'yes' : 'no',
    rate: rate.rate,
    tier: rate.limit,
    rateAbove: rate.rateAbove,
    tax: rate.tax,
    every: rate.every || 'day',
    next: rate.next ? L.nextInterest(rate, today, L.clock()) : usualInterestDate('month'),
    time: rate.time || '00:00', // when MariBank says it adds it
    // With only one account there's nothing to choose, so it's picked already.
    payFrom: (a && payFrom(a)?.id) || (own.length === 1 ? own[0].id : ''),
  };
  if (a) {
    const { name, type, limit, statementDay, dueDay } = a, balance = L.balance(state, a);
    Object.assign(values, { name, type, limit, statementDay, dueDay, logo: a.logo || '', now: isCard(a) ? -balance : balance });
  }
  const fee = a && mainFee(a);
  Object.assign(values, { fee: fee?.amount, feeDate: fee?.next, feeFreq: fee?.freq || 'yearly' });
  const typeOf = v => v.type || values.type;
  const forCard = v => typeOf(v) === 'card', forLater = v => typeOf(v) === 'later';
  const hasFee = v => forCard(v) && L.parseMoney(v.fee || '') > 0;
  const canEarn = v => ['bank', 'ewallet'].includes(typeOf(v)), earns = v => canEarn(v) && v.earn === 'yes';
  const percent = (key, label) => ({ key, label, type: 'decimal', min: 0, max: 100, showIf: earns });

  const types = Object.entries(ACCOUNT_TYPES).map(([id, { label }]) => [id, id === 'card' ? 'Card' : label]);
  // It has no balance of its own, so it's kept apart from the accounts. It needs one to pay from.
  if (own.length) types.push(['later', 'Pay later']);
  const type = { key: 'type', label: 'Type', type: 'seg', options: types, hideLabel: true };
  const balance = { type: 'money', big: true, zeroOk: true, negativeOk: true, placeholder: '0' };
  const now = { ...balance, key: 'now', label: a && isCard(a) ? 'You owe' : 'Balance' };
  // Entries dated before today don't change it.
  const opening = { ...balance, key: 'opening', label: 'Balance', showIf: v => !forCard(v) && !forLater(v) };
  const payFromField = payWith(own, { key: 'payFrom', label: USUAL_PAY, optional: !!a, showIf: v => forCard(v) || forLater(v) });
  const openingDebt = [
    { key: 'openDue', label: 'Last statement', type: 'money', zeroOk: true, placeholder: '0 if paid', showIf: forCard },
    { key: 'openUnbilled', label: 'Unbilled since then', type: 'money', zeroOk: true, placeholder: '0 if none', showIf: forCard },
  ];

  const touched = {};
  openForm({
    page: true,
    title: a ? 'Edit account' : 'Add account',
    values,
    focus: a ? null : 'name',
    fields: [
      ...(a ? [] : [type]),
      {
        group: 'entry',
        fields: [
          { key: 'logo', type: 'icon', small: true, optional: true, showIf: v => !forLater(v) },
          { key: 'name', label: 'Name', type: 'text', placeholder: 'Account name', hideLabel: true },
          a ? now : opening,
        ],
      },
      { key: 'color', label: 'Color', type: 'color', showIf: v => !forLater(v) },
      [dayOfMonth('statementDay', 'Statement day', forCard), dayOfMonth('dueDay', 'Due day', forCard)],
      ...(a ? [] : [openingDebt]),
      ...(own.length ? [payFromField] : []),
      [
        { key: 'limit', label: 'Credit limit', type: 'money', placeholder: 'Optional', showIf: forCard },
        { key: 'fee', label: 'Card fee', type: 'money', placeholder: 'Optional', showIf: forCard },
      ],
      { key: 'feeFreq', label: 'Fee is charged', type: 'seg', options: [['yearly', 'Yearly'], ['monthly', 'Monthly']], showIf: hasFee },
      { key: 'feeDate', label: 'Next charged on', type: 'date', showIf: v => hasFee(v) && v.feeFreq === 'yearly' },
      { key: 'earn', label: 'Add interest', type: 'switch', optional: true, showIf: canEarn },
      { key: 'every', label: 'How often', type: 'seg', options: HOW_OFTEN, showIf: earns },
      [
        { key: 'next', label: 'Next added on', type: 'date', showIf: v => earns(v) && v.every !== 'day' },
        { key: 'time', label: 'Time it’s added', type: 'time', showIf: earns },
      ],
      [percent('rate', 'Interest per year, %'), percent('tax', 'Tax on interest, %')],
      [{ key: 'tier', label: 'Up to this balance', type: 'money', required: true, showIf: earns }, percent('rateAbove', 'Rate above that, %')],
      ...(a ? [] : [{ key: 'n', type: 'html', showIf: earns, html: '<p class="hint">These are MariBank\'s rates. Change them if yours differ.</p>' }]),
    ],
    // Typing a known name fills in the type, color, and interest, until you set them yourself.
    onInput(key, value, set) {
      if (['type', 'color', 'earn', 'next'].includes(key)) touched[key] = true;
      if (key === 'every' && !touched.next && value !== 'day') set('next', value === rate.every ? values.next : usualInterestDate(value));
      if (key !== 'name' || a) return;
      if (!touched.type) set('type', own.length && /pay ?later|ggives|billease|home credit|atome/i.test(value) ? 'later' : /^\s*cash\s*$/i.test(value) ? 'cash' : /g-?cash|\bmaya\b/i.test(value) ? 'ewallet' : 'bank');
      if (!touched.color) set('color', L.accountColor(state.accounts, { name: value }));
      if (!touched.earn) set('earn', BANKS.maribank[1].test(value) ? 'yes' : 'no');
    },
    check(v) {
      if (forLater(v)) return laterNameError(v.name);
      if (earns(v) && v.every !== 'day') {
        const months = v.every === 'month' ? 1 : 3;
        if (v.next < today) return { next: 'Pick today or a later date.' };
        if (v.next > L.addMonths(today, months)) return { next: `Pick a date within ${months === 1 ? 'a month' : '3 months'}.` };
      }
      if (!forCard(v)) return {};
      if (v.statementDay === v.dueDay) return { dueDay: 'This should differ from the statement day.' };
      if (v.feeDate && v.feeDate < L.addDays(today, -400)) return { feeDate: 'Pick a date within the past year.' };
      return {};
    },
    danger: a && { label: 'Remove account', ask: 'Remove?', run: () => removeAccount(a) },
    save: v => commit(() => {
      if (forLater(v)) return keepPayLater(payLaterName(v.name), v.payFrom);
      const account = a || { id: L.uid(), type: typeOf(v), openDate: today, opening: v.opening || 0 };
      account.name = v.name;
      account.logo = v.logo || '';
      account.color = v.color;
      if (isCard(account)) {
        saveCardDetails(account, v, !a);
        saveCardFee(account, v, fee);
      }
      else if (earns(v)) saveInterest(account, v);
      else if (account.interest) account.interest.on = false;
      if (!a) state.accounts.push(account);
      else if (v.now !== values.now) correctBalance(a, v.now, isCard(a) && L.cardInfo(state, a, today).statement === today && today);
    }, a ? 'Changes saved' : `${forLater(v) ? payLaterName(v.name) : v.name} added`),
  });
}
function saveCardDetails(account, v, isNew) {
  Object.assign(account, { statementDay: v.statementDay, dueDay: v.dueDay, limit: v.limit });
  if (v.payFrom) account.payFrom = v.payFrom;
  if (!isNew) return;
  const billedToday = L.lastStatement(v.statementDay, today) === today;
  Object.assign(account, {
    openDue: v.openDue,
    openUnbilled: v.openUnbilled,
    unbilledDate: billedToday ? L.addDays(today, 1) : today,
  });
}
// A card's fee is a bill, so it's also in Bills. A monthly one comes with every
// statement, so it's added on that day by itself. A yearly one asks first, because
// banks often waive it.
function saveCardFee(account, v, fee) {
  if (!v.fee) {
    state.recurring = state.recurring.filter(r => r !== fee);
    return;
  }
  const item = fee || { id: L.uid(), type: 'expense', name: `${v.name} annual fee`, auto: false, accountId: account.id, categoryId: 'fees' };
  const was = { ...item }, monthly = v.feeFreq === 'monthly';
  // A name you typed yourself stays.
  const name = item.name.replace(/ (annual|monthly) fee$/, monthly ? ' monthly fee' : ' annual fee');
  Object.assign(item, { name, freq: v.feeFreq, amount: v.fee });
  if (monthly) {
    const day = account.statementDay, onStatement = was.freq === 'monthly' && was.day === day;
    const next = onStatement ? was.next : L.addMonths(L.lastStatement(day, today), 1, day);
    Object.assign(item, { next, day, auto: true });
  } else {
    // Keep "the 31st" when only the amount of a shortened date was edited.
    const day = was.next === v.feeDate ? was.day : +v.feeDate.slice(8);
    Object.assign(item, { next: v.feeDate, day, auto: was.freq === 'yearly' && was.auto });
  }
  if (!fee) state.recurring.push(item);
}
// Rates are kept with the day they started, so past interest never changes.
function saveInterest(account, v) {
  const now = L.clock(), rate = { from: today, rate: v.rate, limit: v.tier, rateAbove: v.rateAbove, tax: v.tax, every: v.every, time: v.time };
  if (v.every !== 'day') rate.next = v.next;
  if (!account.interest?.on) {
    // Today's is already in the balance if it was added earlier today.
    rate.from = v.time > now ? today : L.addDays(today, 1);
    account.interest = { on: true, start: rate.from, rates: [rate] };
    return;
  }
  const { rates } = account.interest, current = { every: 'day', time: '00:00', ...rates.at(-1) };
  // Only the date it was first added on is kept, so the 31st stays the last day of each month.
  if (rate.next && rate.every === current.every && rate.next === L.nextInterest(current, today, now)) rate.next = current.next;
  const changed = ['rate', 'limit', 'rateAbove', 'tax', 'every', 'time', 'next'].some(key => rate[key] !== current[key]);
  if (changed) account.interest.rates = [...rates.filter(r => r.from < rate.from), rate];
}
function removeAccount(a) {
  // A card's own fees go with it.
  const fees = isCard(a) ? cardFees(a) : [];
  const using = [...state.recurring.filter(r => !fees.includes(r)), ...state.plans.filter(p => L.planInfo(state, p).left)].filter(x => x.accountId === a.id);
  if (using.length) {
    const names = using.map(x => x.name).join(', ');
    return show("Can't remove yet", `<p>${esc(a.name)} is still used by ${esc(names)}. Move ${using.length === 1 ? 'it' : 'them'} to another account first.</p>`);
  }
  close();
  if (ui.tab === 'account') ui.tab = ui.from;
  commit(() => {
    a.archived = true;
    state.recurring = state.recurring.filter(r => !fees.includes(r));
    if (a.interest) a.interest.on = false;
  }, `${a.name} removed. Its history stays.`);
}

// ---------- Correcting a balance ----------
// Makes an account land on the balance typed in. For cards, `statement` is the date of the
// statement it was billed on; without it, it's everything owed right now.
function correctBalance(a, amount, statement) {
  const date = statement || today;
  if (statement) {
    const replaced = t => t.type === 'adjust' && t.endOfDay && t.accountId === a.id && t.date === date;
    state.tx = state.tx.filter(t => !replaced(t));
  }
  state.tx.push(newTx({
    type: 'adjust',
    accountId: a.id,
    amount: 0, // worked out when balances are recalculated
    date,
    target: isCard(a) ? -amount : amount,
    ...(statement && { time: '', endOfDay: true }),
  }));
}
// Some banks move a card's dates by a few days each month, so each statement can have its own.
// The last statement's total can be corrected here too.
function statementForm(a, month) {
  const { statement, due, about } = L.cardCycle(a, month), usual = L.cardCycle({ ...a, dates: null }, month).statement;
  const fees = cardFees(a).filter(fee => fee.auto && fee.freq === 'monthly');
  const setDates = dates => L.setCardDates(state, a, month, dates, fees), info = L.cardInfo(state, a, today);
  const isLast = info.last.month === month;
  openForm({
    title: `${day(statement)} statement`,
    values: { statement, due, total: info.billed },
    fields: [
      [{ key: 'statement', label: 'Statement date', type: 'date' }, { key: 'due', label: 'Due date', type: 'date' }],
      ...(isLast ? [{ key: 'total', label: 'Statement total', type: 'money', zeroOk: true, negativeOk: true }] : []),
    ],
    check(v) {
      if (Math.abs(L.diffDays(usual, v.statement)) > 10) return { statement: `Pick a date within 10 days of ${day(usual)}.` };
      const days = L.diffDays(v.statement, v.due);
      return days < 1 || days > 45 ? { due: 'Pick a date within 45 days after the statement.' } : {};
    },
    danger: a.dates?.[month] && {
      label: 'Go back to the usual days',
      ask: 'Reset?',
      run: () => {
        close();
        commit(() => setDates(null), 'Back to the usual days');
      },
    },
    save: v => commit(() => {
      // Saving a guess makes it the real date.
      if (about || v.statement !== statement || v.due !== due) setDates({ statement: v.statement, due: v.due });
      if (isLast && v.total !== info.billed && v.statement <= today) correctBalance(a, v.total, v.statement);
    }, 'Changes saved'),
  });
}
// Changes a correction that was made before.
export function editCorrection(tx) {
  const a = accOf(tx.accountId), owes = isCard(a), forStatement = owes && tx.endOfDay;
  const label = forStatement ? `Total on your ${day(tx.date)} statement` : owes ? 'Total owed at that time' : `What ${esc(accName(a))} really had`;
  openForm({
    title: forStatement ? 'Edit statement total' : 'Edit correction',
    values: { target: owes ? -tx.target : tx.target, date: tx.date, time: L.timeOf(tx) },
    fields: [
      { key: 'target', label, type: 'money', zeroOk: true, negativeOk: true, big: true, hint: 'Anything you logged after this still counts on top.' },
      ...(forStatement ? [] : [dateAndTime()]),
    ],
    check(v) {
      if (forStatement) return {};
      if (v.date < a.openDate) return { date: `You added this account on ${day(a.openDate)}. Pick that day or later.` };
      return inFuture(v);
    },
    danger: { label: 'Delete', run: () => deleteTransaction(tx) },
    save(v) {
      const target = owes ? -v.target : v.target;
      saveEntry(tx, forStatement ? { target, date: tx.date } : { target, date: v.date, time: v.time });
    },
  });
}

export const accountActions = {
  account: d => open('account', d.id),
  chartDays: d => {
    ui.chartDays = +d.id;
    redraw();
    comeIn('.plot .area');
  },
  editAccount: d => accountForm(d.id && byId('accounts', d.id)),
  // The id is the statement's month followed by the card's id.
  statement: d => statementForm(byId('accounts', d.id.slice(7)), d.id.slice(0, 7)),
};

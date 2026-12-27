// Accounts: the list, one account's details, and correcting a balance.
import * as L from '../logic.js';
import { $, esc, toast } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { open } from '../ui/router.js';
import { balanceMoney, day, dueFull, dueWhen, money, overdue, toInput } from '../ui/format.js';
import { ACCOUNT_TYPES, accName, accOf, accounts, byId, cardFees, isAsset, mainFee, newest, newTx, payFrom, sum } from '../ui/lookups.js';
import { accChip, BANKS, iconBtn, svg } from '../ui/icons.js';
import { card, empty, row, section, subHeader, txRow } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountOptions, openForm } from '../ui/form.js';
import { dateAndTime, deleteTransaction, inFuture, saveEntry } from './transaction.js';

const isCard = a => a.type === 'card';

// ---------- The list ----------
// The balance, or the credit left on a card. What's due on it is in Bills. A card with no
// limit saved shows all that's owed on it.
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

export function accountsScreen() {
  const list = accounts();
  if (!list.length) {
    const button = '<button class="btn wide" data-a="editAccount">Add an account</button>';
    return `<div class="top"><h1>Accounts</h1></div>${empty('🏦', 'No accounts yet', 'Add cash, MariBank, GCash, and your credit cards.', button)}`;
  }
  const own = list.filter(isAsset), cards = list.filter(isCard);
  const have = sum(own, a => L.balance(state, a));
  const owe = sum(cards, a => Math.max(0, -L.balance(state, a)))
    + sum(state.plans, p => L.planInfo(state, p).remaining)
    + sum(state.debts.filter(d => d.dir === 'owe'), d => Math.max(0, L.debtLeft(state, d)));
  const total = (label, amount) => `<div><span class="muted">${label}</span><br><b style="font-size:22px">${balanceMoney(amount)}</b></div>`;
  return `<div class="top"><h1>Accounts</h1><div>${iconBtn('plus', 'editAccount', '', 'Add an account')}</div></div>
    <div class="card pad facts num">${total('You have', have)}${total('You owe', owe)}</div>
    ${own.length ? section('Cash and banks', card(own.map(accountRow).join(''))) : ''}
    ${cards.length ? section('Credit cards', card(cards.map(accountRow).join(''))) : ''}`;
}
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
const fact = (label, value, tone) => `<div><dt>${label}</dt><dd${tone ? ` class="${tone}"` : ''}>${value}</dd></div>`;
const facts = list => `<dl class="card pad facts num">${list.join('')}</dl>`;
function figure(a, label, amount, bad) {
  return `<div class="figure"><span class="muted">${label}</span><b class="num ${bad ? 'bad' : ''}">${balanceMoney(amount)}</b><button type="button" class="btn sm soft" data-a="correct" data-id="${esc(a.id)}">Correct balance</button></div>`;
}
// What's owed on a card is its last statement plus what's on the next one so far.
function cardDetails(a) {
  const info = L.cardInfo(state, a, today), { billed, remaining, owed } = info;
  const inside = (title, note, amount, small = '', tone = '') => `<span class="grow"><span class="t">${title}</span><span class="s num ${tone}">${note}</span></span><span class="amt num ${tone}">${amount}${small && `<small>${small}</small>`}</span>`;
  // Tapping a statement sets its real dates.
  const statement = (cycle, ...rest) => {
    const title = `${cycle.about ? 'Around ' : ''}${day(cycle.statement)} statement${svg('edit')}`;
    return `<button type="button" class="row" data-a="statement" data-id="${cycle.month}${esc(a.id)}">${inside(title, ...rest)}</button>`;
  };
  const dueOn = cycle => `Due ${cycle.about ? 'around ' : ''}${day(cycle.due)}`;
  const late = info.status === 'overdue', paid = billed - remaining;
  const lines = [
    remaining
      ? statement(info.last, late ? dueFull(info.due) : dueOn(info.last), balanceMoney(remaining), paid > 0 ? `${balanceMoney(paid)} paid` : '', late ? 'bad' : '')
      : statement(info.last, dueOn(info.last), billed > 0 ? 'Paid' : 'Nothing due', billed > 0 ? balanceMoney(billed) : ''),
    statement(info.next, dueOn(info.next), balanceMoney(Math.max(0, info.unbilled)), 'so far'),
  ];
  if (info.available != null) lines.push(`<div class="row">${inside('Credit left', `Limit ${money(a.limit)}`, balanceMoney(info.available))}</div>`);
  const pay = owed > 0 ? `<button type="button" class="btn wide" style="margin-top:14px" data-a="payCard" data-id="${esc(a.id)}">Mark as paid</button>` : '';
  // A monthly fee adds itself to every statement, so there's nothing to do about it.
  const fees = cardFees(a).filter(fee => !(fee.auto && fee.freq === 'monthly')).map(feeRow).join('');
  return figure(a, owed < 0 ? 'You paid extra' : 'You owe', Math.abs(owed), false) + card(lines.join('')) + pay + (fees && section('Fees', card(fees)));
}
function assetDetails(a, transactions) {
  const balance = L.balance(state, a), top = figure(a, 'Balance', balance, balance < 0);
  if (!a.interest?.on) return top;
  const rate = a.interest.rates.at(-1), earned = transactions.filter(t => t.type === 'interest');
  const thisMonth = earned.filter(t => t.date.startsWith(today.slice(0, 7)));
  return top + facts([
    fact('Interest this month', money(sum(thisMonth, t => t.amount), true), 'good'),
    fact('All interest so far', money(sum(earned, t => t.amount), true), 'good'),
    fact(`Rate, before ${rate.tax}% tax`, `${rate.rate}% a year`),
    fact('Next credit', `${balanceMoney(L.dailyInterest(balance, rate), true)} at midnight`),
  ]);
}
export function accountScreen() {
  const a = byId('accounts', ui.id);
  const list = state.tx.filter(t => t.accountId === a.id || t.toAccountId === a.id).sort(newest);
  const details = isCard(a) ? cardDetails(a) : assetDetails(a, list);
  const latest = list.slice(0, 40).map(t => txRow(t, { date: true, here: a.id })).join('');
  const header = subHeader(esc(accName(a)), '', 'the last screen', iconBtn('edit', 'editAccount', a.id, 'Edit account'), 'back');
  return header + details + (latest ? section('Latest', card(latest)) : '');
}

// ---------- Add or edit ----------
// MariBank's published rates, filled in to start with. `limit` is in centavos.
const MARIBANK_RATE = { rate: 3.25, limit: 100000000, rateAbove: 3.75, tax: 20 };
export const dayOfMonth = (key, label, showIf) => ({ key, label, type: 'whole', min: 1, max: 31, placeholder: '1–31', showIf });

export function accountForm(a) {
  const own = accounts(isAsset), rate = a?.interest?.rates.at(-1) || MARIBANK_RATE;
  const values = {
    type: 'bank',
    earn: a?.interest?.on ? 'yes' : 'no',
    rate: rate.rate,
    tier: rate.limit,
    rateAbove: rate.rateAbove,
    tax: rate.tax,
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
  const forCard = v => typeOf(v) === 'card';
  const hasFee = v => forCard(v) && L.parseMoney(v.fee || '') > 0;
  const canEarn = v => ['bank', 'ewallet'].includes(typeOf(v)), earns = v => canEarn(v) && v.earn === 'yes';
  const percent = (key, label) => ({ key, label, type: 'decimal', min: 0, max: 100, showIf: earns });

  const types = Object.entries(ACCOUNT_TYPES).map(([id, { label }]) => [id, id === 'card' ? 'Card' : label]);
  const type = { key: 'type', label: 'Type', type: 'seg', options: types, hideLabel: true };
  const balance = { type: 'money', big: true, zeroOk: true, negativeOk: true, placeholder: '0' };
  const now = { ...balance, key: 'now', label: a && isCard(a) ? 'You owe' : 'Balance' };
  // Entries dated before today don't change it.
  const opening = { ...balance, key: 'opening', label: 'Balance', showIf: v => !forCard(v) };
  const payFromField = {
    key: 'payFrom',
    label: 'Pay this card from',
    type: 'pills',
    optional: !!a,
    options: accountOptions(own),
    showIf: forCard,
  };
  const openingDebt = [
    { key: 'openDue', label: 'Last statement', type: 'money', zeroOk: true, placeholder: '0 if paid', showIf: forCard },
    { key: 'openUnbilled', label: 'Unbilled since then', type: 'money', zeroOk: true, placeholder: '0 if none', showIf: forCard },
  ];
  const rateNote = a ? 'A new rate applies from today.' : "These are MariBank's rates. Change them if yours differ.";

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
          { key: 'logo', type: 'icon', small: true, optional: true },
          { key: 'name', label: 'Name', type: 'text', placeholder: 'MariBank, GCash, BPI', hideLabel: true },
          a ? now : opening,
        ],
      },
      [dayOfMonth('statementDay', 'Statement day', forCard), dayOfMonth('dueDay', 'Due day', forCard)],
      ...(a ? [] : [openingDebt]),
      ...(own.length ? [payFromField] : []),
      [
        { key: 'limit', label: 'Credit limit', type: 'money', placeholder: 'Optional', showIf: forCard },
        { key: 'fee', label: 'Card fee', type: 'money', placeholder: 'Optional', showIf: forCard },
      ],
      { key: 'feeFreq', label: 'Fee is charged', type: 'seg', options: [['yearly', 'Yearly'], ['monthly', 'Monthly']], showIf: hasFee },
      { key: 'feeDate', label: 'Next charged on', type: 'date', showIf: v => hasFee(v) && v.feeFreq === 'yearly' },
      { key: 'earn', label: 'Add daily interest', type: 'switch', optional: true, showIf: canEarn },
      [percent('rate', 'Interest per year, %'), percent('tax', 'Tax on interest, %')],
      [{ key: 'tier', label: 'Up to this balance', type: 'money', required: true, showIf: earns }, percent('rateAbove', 'Rate above that, %')],
      { key: 'n', type: 'html', showIf: earns, html: `<p class="hint">${rateNote}</p>` },
    ],
    // Typing a known name fills in the type and interest, until you set them yourself.
    onInput(key, value, set) {
      if (key === 'type' || key === 'earn') touched[key] = true;
      if (key !== 'name' || a) return;
      if (!touched.type) set('type', /^\s*cash\s*$/i.test(value) ? 'cash' : /g-?cash|\bmaya\b/i.test(value) ? 'ewallet' : 'bank');
      if (!touched.earn) set('earn', BANKS.maribank[1].test(value) ? 'yes' : 'no');
    },
    check(v) {
      if (!forCard(v)) return {};
      if (v.statementDay === v.dueDay) return { dueDay: 'This should differ from the statement day.' };
      if (v.feeDate && v.feeDate < L.addDays(today, -400)) return { feeDate: 'Pick a date within the past year.' };
      return {};
    },
    danger: a && { label: 'Remove account', ask: 'Remove?', run: () => removeAccount(a) },
    save: v => commit(() => {
      const account = a || { id: L.uid(), type: typeOf(v), openDate: today, opening: v.opening || 0 };
      account.name = v.name;
      account.logo = v.logo || '';
      if (isCard(account)) {
        saveCardDetails(account, v, !a);
        saveCardFee(account, v, fee);
      }
      else if (earns(v)) saveInterest(account, v, !a);
      else if (account.interest) account.interest.on = false;
      if (!a) state.accounts.push(account);
      else if (v.now !== values.now) correctBalance(a, v.now, isCard(a) && L.cardInfo(state, a, today).statement === today);
    }, a ? 'Changes saved' : `${v.name} added`),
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
function saveInterest(account, v, isNew) {
  const tomorrow = L.addDays(today, 1);
  const rate = { from: isNew ? tomorrow : today, rate: v.rate, limit: v.tier, rateAbove: v.rateAbove, tax: v.tax };
  if (!account.interest?.on) {
    account.interest = { on: true, start: tomorrow, rates: [rate] };
    return;
  }
  const { rates } = account.interest, current = rates.at(-1);
  const changed = ['rate', 'limit', 'rateAbove', 'tax'].some(key => rate[key] !== current[key]);
  if (changed) account.interest.rates = [...rates.filter(r => r.from < rate.from), rate];
}
function removeAccount(a) {
  // A card's own fees go with it.
  const fees = isCard(a) ? cardFees(a) : [];
  const using = [...state.recurring.filter(r => !fees.includes(r)), ...state.plans.filter(p => L.planInfo(state, p).left)].filter(x => x.accountId === a.id);
  if (using.length) {
    const names = using.map(x => x.name).join(', ');
    return show("Can't remove yet", `<p>${esc(a.name)} is still used by ${esc(names)}. Move ${using.length === 1 ? 'it' : 'them'} to another account in Bills first.</p>`);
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
// Makes an account land on the balance typed in. For cards, `statement` sets what
// was billed on the last statement; otherwise it's everything owed right now.
function correctBalance(a, amount, statement) {
  const date = statement ? L.cardInfo(state, a, today).statement : today;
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
function statementForm(a, month) {
  const { statement, due } = L.cardCycle(a, month), usual = L.cardCycle({ ...a, dates: null }, month).statement;
  const fees = cardFees(a).filter(fee => fee.auto && fee.freq === 'monthly');
  const save = (dates, message) => commit(() => L.setCardDates(state, a, month, dates, fees), message);
  openForm({
    title: `${day(statement)} statement`,
    values: { statement, due },
    fields: [
      [{ key: 'statement', label: 'Statement date', type: 'date' }, { key: 'due', label: 'Due date', type: 'date' }],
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
        save(null, 'Back to the usual days');
      },
    },
    save: v => save({ statement: v.statement, due: v.due }, 'Dates saved'),
  });
}
function correctionForm(a) {
  const info = isCard(a) && L.cardInfo(state, a, today);
  // On statement day, everything owed is what was billed, so there's one choice.
  const canChoose = info && info.statement !== today;
  const onStatement = v => info && (!canChoose || v.kind === 'statement');
  const current = v => (!info ? L.balance(state, a) : onStatement(v) ? info.billed : info.owed);
  openForm({
    title: 'Correct balance',
    values: { kind: 'now', target: current({ kind: 'now' }) },
    focus: 'target',
    fields: [
      ...(canChoose ? [{ key: 'kind', label: 'What to correct', type: 'seg', hideLabel: true, options: [['now', 'Total owed now'], ['statement', 'Last statement']] }] : []),
      { key: 'target', label: info ? 'Correct amount' : `What ${esc(a.name)} really has`, type: 'money', zeroOk: true, negativeOk: true, big: true },
      { key: 'diff', type: 'html', html: '<p class="hint" id="diff" role="status"></p>' },
    ],
    onInput: (key, value, set) => { if (key === 'kind') set('target', toInput(current({ kind: value }))); },
    refresh(typed) {
      const target = L.parseMoney(typed.target || ''), diff = target === null ? 0 : target - current(typed);
      if (!diff) {
        $('#diff').textContent = 'Type the right amount, and the app records the difference.';
        return;
      }
      let end = diff > 0 ? '' : ' off';
      if (info) end = ` ${diff > 0 ? 'to' : 'off'} what you owe${onStatement(typed) ? ` on your ${day(info.statement)} statement` : ''}`;
      $('#diff').textContent = `${diff > 0 ? 'Adds' : 'Takes'} ${money(Math.abs(diff))}${end}. This won't count as spending or income.`;
    },
    save(v) {
      if (v.target === current(v)) return toast('Nothing to correct');
      commit(() => correctBalance(a, v.target, onStatement(v)), 'Balance corrected');
    },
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
  editAccount: d => accountForm(d.id && byId('accounts', d.id)),
  correct: d => correctionForm(byId('accounts', d.id)),
  // The id is the statement's month followed by the card's id.
  statement: d => statementForm(byId('accounts', d.id.slice(7)), d.id.slice(0, 7)),
};

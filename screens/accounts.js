// Accounts: the list, one account's details, and correcting a balance.
import * as L from '../logic.js';
import { $, esc, toast } from '../ui/dom.js';
import { commit, state, today } from '../ui/state.js';
import { day, dueWhen, money, toInput, when } from '../ui/format.js';
import { ACCOUNT_TYPES, accName, accOf, accounts, byId, cardFees, isAsset, mainFee, newest, newTx, payFrom, sum } from '../ui/lookups.js';
import { accChip, BANKS, iconBtn } from '../ui/icons.js';
import { card, empty, row, section, txRow } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountFieldType, accountOptions, openForm } from '../ui/form.js';
import { dateAndTime, deleteTransaction, inFuture, saveEntry } from './transaction.js';

const isCard = a => a.type === 'card';

// ---------- The list ----------
// Used on Home: the balance, or what's left to pay on a card.
export function accountRow(a) {
  const base = { action: 'account', id: a.id, chip: accChip(a), title: a.name };
  if (!isCard(a)) {
    const balance = L.balance(state, a);
    return row({ ...base, amount: money(balance), tone: balance < 0 ? 'bad' : '' });
  }
  const info = L.cardInfo(state, a, today), overdue = info.status === 'overdue';
  const note = info.status === 'clear' ? 'Nothing due' : `${overdue ? 'Overdue since' : 'Due'} ${day(info.due)}`;
  return row({ ...base, note, amount: money(info.remaining), tone: info.remaining < 0 || overdue ? 'bad' : '' });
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
  const total = (label, amount) => `<div><span class="muted">${label}</span><br><b style="font-size:22px">${money(amount)}</b></div>`;
  return `<div class="top"><h1>Accounts</h1><div>${iconBtn('plus', 'editAccount', '', 'Add an account')}</div></div>
    <div class="card pad facts num">${total('You have', have)}${total('You owe', owe)}</div>
    ${own.length ? section('Cash and banks', card(own.map(accountRow).join(''))) : ''}
    ${cards.length ? section('Credit cards', cards.map(cardBox).join('')) : ''}`;
}
function cardBox(a) {
  const info = L.cardInfo(state, a, today), overdue = info.status === 'overdue';
  const soon = L.diffDays(today, info.due) <= 14 ? ` (${when(info.due)})` : '';
  const note = {
    clear: () => `Nothing due, next statement ${day(info.nextStatement)}`,
    overdue: () => `Overdue since ${day(info.due)}`,
  }[info.status]?.() ?? `Due ${day(info.due)}${soon}`;
  const summary = row({ action: 'account', id: a.id, chip: accChip(a), title: a.name, note, amount: money(info.remaining), small: 'to pay', tone: overdue ? 'bad' : '' });
  const pay = info.owed > 0 ? `<button class="btn sm soft" data-a="payCard" data-id="${esc(a.id)}">Pay</button>` : '';
  return `<div class="card" style="margin-bottom:10px">${summary}
    <div class="row"><span class="grow s num">${money(info.unbilled)} not yet billed. Next statement ${day(info.nextStatement)}.</span>${pay}</div>${cardFees(a).map(feeRow).join('')}</div>`;
}
// A fee that's coming up on a card. Once it's charged, it's part of what's owed.
// The button only shows when the date is near; before that, tapping opens the bill.
function feeRow(fee) {
  const days = L.diffDays(today, fee.next), late = days < 0;
  if (fee.auto || days > (fee.freq === 'yearly' ? 60 : 7)) {
    const note = fee.auto && fee.freq === 'monthly' ? `On your ${day(fee.next)} statement` : `Due ${day(fee.next)}`;
    return row({ action: 'bill', id: fee.id, chip: '', title: fee.name, note, amount: money(fee.amount) });
  }
  return `<div class="row"><span class="grow"><span class="t">${esc(fee.name)}</span><span class="s num ${late ? 'bad' : ''}">${money(fee.amount)}, ${late ? 'was due' : 'due'} ${dueWhen(fee.next)}</span></span><button type="button" class="btn sm soft" data-a="confirm" data-id="${esc(fee.id)}">Mark charged</button></div>`;
}

// ---------- One account ----------
const fact = (label, value, tone) => `<div><dt>${label}</dt><dd${tone ? ` class="${tone}"` : ''}>${value}</dd></div>`;
const facts = list => `<dl class="card pad facts num">${list.join('')}</dl>`;
function figure(a, label, amount, bad) {
  return `<div class="figure"><span class="muted">${label}</span><b class="num ${bad ? 'bad' : ''}">${money(amount)}</b><button type="button" class="btn sm soft" data-a="correct" data-id="${esc(a.id)}">Correct balance</button></div>`;
}
function cardDetails(a) {
  const info = L.cardInfo(state, a, today), overdue = info.status === 'overdue';
  const label = info.status === 'clear' ? 'Nothing to pay right now' : `${overdue ? 'Overdue since' : 'To pay by'} ${day(info.due)}`;
  const list = [
    fact('Statement date', day(info.statement)),
    fact('Statement total', money(info.billed)),
    fact('Not yet billed', money(info.unbilled)),
    fact('Next statement', day(info.nextStatement)),
  ];
  if (info.available != null) list.push(fact('Total owed', money(info.owed)), fact('Credit left', money(info.available)));
  const pay = info.owed > 0 ? `<button type="button" class="btn wide" style="margin-top:14px" data-a="payCard" data-id="${esc(a.id)}">Pay</button>` : '';
  const fees = cardFees(a).map(feeRow).join('');
  return figure(a, label, info.remaining, overdue) + facts(list) + pay + (fees && section('Fees', card(fees)));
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
    fact('Next credit', `${money(L.dailyInterest(balance, rate), true)} at midnight`),
  ]);
}
function showAccount(a) {
  const list = state.tx.filter(t => t.accountId === a.id || t.toAccountId === a.id).sort(newest);
  const details = isCard(a) ? cardDetails(a) : assetDetails(a, list);
  const latest = list.slice(0, 40).map(t => txRow(t, { date: true, here: a.id })).join('');
  show(accName(a), details + (latest ? section('Latest', card(latest)) : ''), { edit: ['editAccount', a.id] });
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
  const type = { key: 'type', label: 'Type', type: 'seg', options: types };
  const now = { key: 'now', label: a && isCard(a) ? 'Total owed right now' : 'Balance right now', type: 'money', zeroOk: true, negativeOk: true };
  const opening = { key: 'opening', label: 'Balance right now', type: 'money', zeroOk: true, negativeOk: true, showIf: v => !forCard(v), hint: "Expenses you log from before today won't change it." };
  const payFromField = {
    key: 'payFrom',
    label: 'Pay this card from',
    type: accountFieldType(own),
    optional: !!a,
    options: [...(own.length > 6 ? [['', 'Choose an account']] : []), ...accountOptions(own)],
    showIf: forCard,
    hint: 'Picked for you when you pay. You can change it each time.',
  };
  const openingDebt = [
    { key: 'openDue', label: 'Left to pay on your last statement', type: 'money', zeroOk: true, showIf: forCard, hint: "Enter 0 if you've paid it." },
    { key: 'openUnbilled', label: 'New purchases since that statement', type: 'money', zeroOk: true, showIf: forCard, hint: "Your bank's app may call this unbilled or outstanding." },
  ];
  const rateNote = a ? 'A new rate applies from today. Past interest stays the same.' : "Filled in with MariBank's published rates. Check your bank's app, because rates change.";

  const touched = {};
  openForm({
    title: a ? 'Edit account' : 'Add account',
    values,
    fields: [
      ...(a ? [] : [type]),
      { key: 'name', label: 'Name', type: 'text', placeholder: 'MariBank, GCash, BPI card' },
      ...(a ? [now] : []),
      { key: 'logo', type: 'icon', optional: true },
      ...(a ? [] : [opening]),
      [dayOfMonth('statementDay', 'Statement day', forCard), dayOfMonth('dueDay', 'Due day', forCard)],
      ...(own.length ? [payFromField] : []),
      ...(a ? [] : openingDebt),
      { key: 'limit', label: 'Credit limit (optional)', type: 'money', showIf: forCard },
      { key: 'fee', label: 'Card fee (optional)', type: 'money', showIf: forCard },
      { key: 'feeFreq', label: 'Fee is charged', type: 'seg', options: [['yearly', 'Yearly'], ['monthly', 'Monthly']], showIf: hasFee },
      { key: 'feeDate', label: 'Next charged on', type: 'date', showIf: v => hasFee(v) && v.feeFreq === 'yearly' },
      { key: 'earn', label: 'Add daily interest automatically', type: 'seg', options: [['no', 'No'], ['yes', 'Yes']], showIf: canEarn },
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
    danger: a && { label: 'Remove account', run: () => removeAccount(a) },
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
  account: d => showAccount(byId('accounts', d.id)),
  editAccount: d => accountForm(d.id && byId('accounts', d.id)),
  correct: d => correctionForm(byId('accounts', d.id)),
};

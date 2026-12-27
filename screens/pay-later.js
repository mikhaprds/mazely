// Pay later: credit cards, and items bought in installments, grouped by the account they're
// paid to.
import * as L from '../logic.js';
import { $, esc, toast } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { day, isLate, money, overdue, plural } from '../ui/format.js';
import { accOf, accounts, byId, catOf, isAsset, providerOf, PROVIDERS, providersInUse, splitPlan, sum, timeFor } from '../ui/lookups.js';
import { accChip, catChip, iconBtn, laterChip, ring } from '../ui/icons.js';
import { card, details, doneTag, dueStatus, empty, figure, muted, payWithLine, row, section, subHeader, track } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { chooseUsual, openForm, payWith } from '../ui/form.js';
import { accountForm } from './accounts.js';

// ---------- The tab ----------
export function payLaterTab() {
  // Items that are fully paid aren't listed: their payments are in the transactions.
  const cards = cardRows(), open = state.plans.map(plan => ({ plan, info: L.planInfo(state, plan) })).filter(item => item.info.left);
  if (!open.length && !cards) {
    return `<section>${empty('🧾', 'No pay later yet', 'Add what you bought on SPayLater, LazPayLater, GGives, Home Credit, Atome, or a card installment.', '<button class="btn" data-a="editPlan">Add an item</button>')}</section>`;
  }
  open.sort((a, b) => (a.info.next < b.info.next ? -1 : 1));
  // A row for each account, in the order they're due. Items that aren't on one have
  // their own rows.
  const providers = [...new Set(open.map(item => providerOf(item.plan) || item))];
  const rows = providers.map(x => (typeof x === 'string' ? providerRow(x, open.filter(item => providerOf(item.plan) === x)) : itemRow(x, true)));
  const items = card(rows.join(''));
  return (cards && section('Credit cards', card(cards)))
    + (!rows.length ? '' : cards ? section('Pay later', items) : `<section>${items}</section>`);
}
// What's left to pay on each card's last statement, in the order they're due. Cards with
// nothing to pay are last.
function cardRows() {
  return accounts(a => !isAsset(a))
    .map(a => ({ a, info: L.cardInfo(state, a, today) }))
    .sort((x, y) => (x.info.status === 'clear') - (y.info.status === 'clear') || (x.info.due < y.info.due ? -1 : 1))
    .map(({ a, info }) => {
      const late = info.status === 'overdue';
      const note = info.status === 'clear' ? 'Nothing due' : late ? overdue(info.due) : `Due ${info.last.about ? 'around ' : ''}${day(info.due)}`;
      return row({ action: 'account', id: a.id, chip: accChip(a), title: a.name, note, amount: money(info.remaining), late });
    }).join('');
}
// The next bill on an account covers everything due in the same month.
function nextBill(items) {
  const end = L.billEnd(state, items.map(x => x.plan), today), { next } = items[0].info;
  return { end, next, late: isLate(next), amount: sum(items, x => L.planDue(state, x.plan, end) * x.plan.amount) };
}
function providerRow(provider, items) {
  const bill = nextBill(items), total = sum(items, x => x.plan.amount * x.plan.count), left = sum(items, x => x.info.remaining);
  return row({
    action: 'openLater',
    id: provider,
    chip: ring(laterChip(provider), 1 - left / total),
    title: provider,
    note: bill.late ? overdue(bill.next) : `Due ${day(bill.next)}`,
    amount: money(bill.amount),
    small: left > bill.amount ? `of ${money(left)} left` : 'last one',
    late: bill.late,
  });
}
function itemRow({ plan, info }, showDate, showAmount = true) {
  const late = showDate && isLate(info.next);
  const left = info.left === 1 ? 'Last payment' : `${info.left} payments left`;
  return row({
    action: 'plan',
    id: plan.id,
    chip: ring(catChip(catOf(plan.categoryId)), info.paid / plan.count),
    title: splitPlan(plan)[1],
    note: showDate ? `${late ? overdue(info.next) : day(info.next)}, ${left.toLowerCase()}` : left,
    amount: showAmount ? money(plan.amount) : '',
    late,
  });
}

// ---------- One account ----------
// Its next bill, then the items on it.
export function laterScreen() {
  const provider = ui.id;
  const items = state.plans
    .filter(plan => providerOf(plan) === provider)
    .map(plan => ({ plan, info: L.planInfo(state, plan) }))
    .filter(item => item.info.left)
    .sort((a, b) => (a.info.next < b.info.next ? -1 : 1));
  const bill = nextBill(items), left = sum(items, x => x.info.remaining);
  const showDates = items.some(x => x.info.next !== bill.next);
  const usual = payWithLine('laterAccount', provider, accOf(items[0].plan.accountId));
  // Its items can have different ones.
  if (items.some(x => x.plan.accountId !== items[0].plan.accountId)) usual.value = 'Different accounts';
  return `${subHeader(esc(provider), '', 'the last screen', iconBtn('plus', 'addItem', provider, `Add to ${provider}`), 'back')}
    ${figure(money(bill.amount), dueStatus(bill.next))}
    ${details([
      usual,
      { label: 'Left to pay', value: money(left) },
    ])}
    <button class="btn wide" data-a="payLater" data-id="${bill.end + esc(provider)}">Mark as paid</button>
    ${section('Items', card(items.map(x => itemRow(x, showDates, items.length > 1)).join('')))}`;
}

// ---------- One item ----------
function showPlan(plan) {
  const info = L.planInfo(state, plan), [, bought] = splitPlan(plan);
  const bar = track(info.paid / plan.count * 100), pay = `<button type="button" class="btn wide" data-a="payPlan" data-id="${esc(plan.id)}">Mark as paid</button>`;
  show(bought, figure(money(plan.amount), info.left ? dueStatus(info.next) : doneTag('Fully paid'), bar) + details([
    info.left && payWithLine('planAccount', plan.id, accOf(plan.accountId)),
    info.left && { label: 'Left to pay', value: money(info.remaining) },
    { label: 'Paid', value: `${info.paid} of ${plan.count} payments` },
  ]) + (info.left ? pay : ''), { edit: ['editPlan', plan.id] });
}

// A new item usually joins the account's next bill, paid from the same place.
export function newPlanDefaults(provider) {
  const [last] = state.plans
    .filter(plan => provider && providerOf(plan) === provider)
    .map(plan => ({ plan, next: L.planInfo(state, plan).next }))
    .filter(x => x.next)
    .sort((a, b) => (a.next < b.next ? -1 : 1));
  let first = last ? last.next : L.addMonths(today, 1);
  while (first <= today) first = L.addMonths(first, 1, last.plan.day);
  const list = accounts();
  const account = list.find(a => a.id === last?.plan.accountId)
    || (provider === 'Card installment' && list.find(a => a.type === 'card'))
    || list.find(isAsset)
    || list[0];
  return { first, accountId: account.id };
}

// `addTo` is the pay later account to add to, when that's already known.
function planForm(plan, addTo) {
  if (!accounts().length) {
    accountForm();
    return toast('Add an account first.');
  }
  const names = [...new Set([...PROVIDERS, ...providersInUse()])];
  let values;
  if (plan) {
    const [provider, name] = splitPlan(plan);
    values = { ...plan, provider, name, auto: plan.auto ? 'yes' : 'no' };
  } else {
    const inUse = state.plans.filter(p => L.planInfo(state, p).left).map(providerOf);
    const provider = addTo || PROVIDERS.find(x => !inUse.includes(x)) || '';
    values = { provider, paidBefore: 0, ...newPlanDefaults(addTo), auto: 'no', categoryId: 'shopping' };
  }
  const logged = plan ? L.planInfo(state, plan).paid - plan.paidBefore : 0;
  openForm({
    page: true,
    title: plan ? 'Edit item' : addTo ? `Add to ${addTo}` : 'Add pay later',
    values,
    fields: [
      { key: 'provider', label: 'Pay later account', type: 'select', optional: true, options: [...names.map(x => [x, x]), ['', 'Other']] },
      { key: 'other', label: 'Its name (optional)', type: 'text', optional: true, placeholder: 'Tita’s store', showIf: v => !v.provider },
      { key: 'name', label: 'What did you buy?', type: 'text', placeholder: 'Rice cooker' },
      [
        { key: 'amount', label: 'Each payment', type: 'money', required: true },
        { key: 'count', label: 'How many payments', type: 'whole', min: 1, max: 120, placeholder: '3' },
      ],
      { key: 'first', label: 'First due date', type: 'date', hint: 'Payments are monthly, on this day.' },
      { key: 'paidBefore', label: 'Already paid before today', type: 'whole', min: 0, max: 120 },
      payWith(accounts(), { hint: 'For a card installment, choose the card. Each payment is added to its bill.' }),
      { key: 'auto', label: 'On the due date', type: 'seg', options: [['no', 'Ask me first'], ['yes', 'Log it for me']] },
      { key: 'categoryId', label: 'Category', type: 'category', kind: 'expense' },
    ],
    check: v => (v.paidBefore + logged > v.count ? { paidBefore: `You already have ${plural(logged, 'logged payment')}. That's more than ${v.count} in total.` } : {}),
    danger: plan && {
      label: 'Delete',
      run() {
        close();
        commit(() => { state.plans = state.plans.filter(x => x !== plan); }, 'Deleted. Past payments stay.');
      },
    },
    save: ({ other, ...v }) => commit(() => {
      const item = plan || { id: L.uid() }, sameDate = plan && plan.first === v.first;
      Object.assign(item, v, {
        provider: v.provider || other || '',
        auto: v.auto === 'yes',
        day: sameDate ? plan.day : +v.first.slice(8),
      });
      if (!plan) state.plans.push(item);
    }, plan ? 'Changes saved' : `${v.name} added`),
  });
}

// ---------- Paying ----------
// Pays one bill, up to the date `end`, or everything that's left on the account.
function payForm(provider, end) {
  const open = state.plans
    .filter(plan => providerOf(plan) === provider)
    .map(plan => ({ plan, info: L.planInfo(state, plan), due: L.planDue(state, plan, end) }))
    .filter(x => x.info.left)
    .sort((a, b) => (a.info.next < b.info.next ? -1 : 1));
  const billed = open.filter(x => x.due), hasMore = open.some(x => x.info.left > x.due);
  const showDates = billed.some(x => x.info.next !== billed[0].info.next);
  const left = sum(open, x => x.info.remaining);

  const line = ({ plan }, count, note) => ({ id: plan.id, chip: catChip(catOf(plan.categoryId)), title: splitPlan(plan)[1], note, amount: plan.amount * count });
  const billNote = ({ plan, info, due }) => {
    const first = info.paid + 1, which = due > 1 ? `Payments ${first} to ${info.paid + due}` : `Payment ${first}`;
    return `${which} of ${plan.count}${showDates ? `, due ${day(info.next)}` : ''}`;
  };
  const lines = {
    bill: billed.map(x => line(x, x.due, billNote(x))),
    all: open.map(x => line(x, x.info.left, plural(x.info.left, 'payment') + ' left')),
  };
  const choice = v => (v.how === 'all' ? 'all' : 'bill');
  const items = key => ({ key, label: 'Items in this payment', type: 'checks', options: lines[key], showIf: v => choice(v) === key });
  openForm({
    page: true,
    title: `${provider} payment`,
    values: { how: 'bill', date: today, accountId: billed[0]?.plan.accountId },
    fields: [
      { key: 'total', type: 'html', html: figure('<span id="pay-total" aria-live="polite"></span>', muted('You paid')) },
      ...(hasMore ? [{ key: 'how', label: 'What did you pay?', type: 'seg', hideLabel: true, options: [['bill', 'This bill'], ['all', 'Everything left']] }] : []),
      items('bill'),
      ...(hasMore ? [items('all')] : []),
      payWith(accounts()),
      { key: 'date', label: 'Date', type: 'date', max: today },
    ],
    refresh(typed) {
      const key = choice(typed), ticked = lines[key].filter(l => typed[`${key}:${l.id}`]);
      $('#pay-total').textContent = money(sum(ticked, l => l.amount));
    },
    save(v) {
      const paying = open
        .filter(x => v[choice(v)].includes(x.plan.id))
        .map(x => ({ plan: x.plan, count: v.how === 'all' ? x.info.left : x.due }));
      const rest = left - sum(paying, x => x.plan.amount * x.count);
      commit(() => {
        for (const { plan, count } of paying) {
          state.tx.push({ ...L.planTx(plan, v.date, count), accountId: v.accountId, time: timeFor(v.date) });
        }
      }, rest ? `Payment saved. ${money(rest)} left.` : `${provider} is fully paid 🎉`);
    },
  });
}
// Pays one item's next payment.
function payOneForm(plan) {
  openForm({
    title: splitPlan(plan)[1],
    values: { date: today, accountId: plan.accountId },
    fields: [
      { key: 'total', type: 'html', html: figure(money(plan.amount), muted('You paid')) },
      payWith(accounts()),
      { key: 'date', label: 'Date', type: 'date', max: today },
    ],
    save(v) {
      const isLast = L.planInfo(state, plan).left === 1;
      commit(() => state.tx.push({ ...L.planTx(plan, v.date), accountId: v.accountId, time: timeFor(v.date) }), isLast ? 'Last payment done 🎉' : 'Payment saved');
    },
  });
}

export const payLaterActions = {
  plan: d => showPlan(byId('plans', d.id)),
  editPlan: d => planForm(d.id && byId('plans', d.id)),
  addItem: d => planForm(null, d.id),
  // For one item, or for everything on a pay later account.
  planAccount: d => {
    const plan = byId('plans', d.id);
    chooseUsual({
      list: accounts(),
      accountId: plan.accountId,
      save(accountId) {
        commit(() => { plan.accountId = accountId; });
        showPlan(plan);
      },
    });
  },
  laterAccount: d => {
    const plans = state.plans.filter(plan => providerOf(plan) === d.id && L.planInfo(state, plan).left);
    const same = plans.every(plan => plan.accountId === plans[0].accountId);
    chooseUsual({
      list: accounts(),
      accountId: same ? plans[0].accountId : '',
      save: accountId => commit(() => { for (const plan of plans) plan.accountId = accountId; }, 'Changes saved'),
    });
  },
  payPlan: d => payOneForm(byId('plans', d.id)),
  // The id is the bill's last day followed by the account, like "2026-12-31SPayLater".
  payLater: d => payForm(d.id.slice(10), d.id.slice(0, 10)),
};

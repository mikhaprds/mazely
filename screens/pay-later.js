// Pay later: items bought in installments, grouped by the account they're paid to.
import * as L from '../logic.js';
import { $, esc, toast } from '../ui/dom.js';
import { commit, state, today } from '../ui/state.js';
import { day, dueWhen, money, plural, when } from '../ui/format.js';
import { accounts, byId, catOf, isAsset, providerOf, PROVIDERS, providersInUse, splitPlan, sum, timeFor } from '../ui/lookups.js';
import { catChip, svg } from '../ui/icons.js';
import { card, empty, section, track } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { accountFieldType, accountOptions, openForm } from '../ui/form.js';
import { accountForm } from './accounts.js';

// ---------- The tab ----------
export function payLaterTab() {
  if (!state.plans.length) {
    return `<section>${empty('🧾', 'No pay later yet', 'Add what you bought on SPayLater, LazPayLater, GGives, Home Credit, Atome, or a card installment.', '<button class="btn" data-a="editPlan">Add an item</button>')}</section>`;
  }
  const list = state.plans.map(plan => ({ plan, info: L.planInfo(state, plan) }));
  list.sort((a, b) => ((a.info.next || '9') < (b.info.next || '9') ? -1 : 1));
  const byProvider = {};
  for (const item of list) if (item.info.left) (byProvider[providerOf(item.plan)] ??= []).push(item);
  const groups = Object.entries(byProvider), paid = list.filter(item => !item.info.left);
  return groups.map(([provider, items]) => providerGroup(provider, items, groups.length > 1)).join('')
    + (paid.length ? section('Fully paid', card(paid.map(paidRow).join(''))) : '');
}
// One pay later account: its next bill with a Pay button, then the items on it.
function providerGroup(provider, items, hasOthers) {
  const end = L.billEnd(state, items.map(x => x.plan), today), { next } = items[0].info, late = next < today;
  const bill = sum(items, x => L.planDue(state, x.plan, end) * x.plan.amount), left = sum(items, x => x.info.remaining);
  // "Other" items are from different places, so there's no shared bill to pay.
  const showDates = !provider || items.some(x => x.info.next !== next);
  const alreadyShown = provider ? bill : items.length === 1 && items[0].plan.amount;
  const head = provider && `<div class="row bill"><span class="grow"><span class="s ${late ? 'bad' : ''}">${late ? 'Was due' : 'Due'} ${dueWhen(next)}</span><b class="num">${money(bill)}</b></span><button class="btn sm" data-a="payLater" data-id="${end + esc(provider)}" aria-label="Pay ${esc(provider)}">Pay</button></div>`;
  const add = provider && `<button class="row add" data-a="addItem" data-id="${esc(provider)}">${svg('plus')}<span>Add an item</span></button>`;
  return section(
    esc(provider || (hasOthers ? 'Other' : 'Pay later')),
    card(head + items.map(x => openRow(x, showDates)).join('') + add),
    left !== alreadyShown ? `<span class="muted num">${money(left)} left</span>` : '',
  );
}
function planRow(plan, { title, note, bar = '', tone = '', amount, small }) {
  return `<button class="row" data-a="plan" data-id="${esc(plan.id)}">${catChip(catOf(plan.categoryId))}<span class="grow"><span class="t">${esc(title)}</span><span class="s">${note}</span>${bar}</span><span class="amt num ${tone}">${money(amount)}<small>${small}</small></span></button>`;
}
function openRow({ plan, info }, showDate) {
  const late = info.next < today;
  const date = showDate ? `, ${late ? 'was due' : 'due'} ${day(info.next)}` : '';
  return planRow(plan, {
    title: splitPlan(plan)[1],
    note: `${info.paid} of ${plan.count} paid${date}`,
    bar: track(info.paid / plan.count * 100),
    tone: late ? 'bad' : '',
    amount: plan.amount,
    small: info.left > 1 ? 'a month' : 'last one',
  });
}
const paidRow = ({ plan }) => planRow(plan, { title: L.planName(plan), note: 'Fully paid 🎉', amount: plan.amount * plan.count, small: 'total' });

// ---------- One item ----------
function showPlan(plan) {
  const info = L.planInfo(state, plan), [provider, bought] = splitPlan(plan);
  const label = !info.left ? 'Fully paid 🎉' : provider ? `Left to pay on ${esc(provider)}` : 'Left to pay';
  const top = `<div class="figure"><span class="muted">${label}</span><b class="num">${money(info.left ? info.remaining : plan.amount * plan.count)}</b><span class="muted">${info.paid} of ${plan.count} payments of ${money(plan.amount)}</span>${track(info.paid / plan.count * 100)}</div>`;
  let next = '';
  if (info.next) {
    const days = L.diffDays(today, info.next), date = days <= 14 && days >= -1 ? ` (${day(info.next)})` : '';
    next = `<p style="text-align:center;margin-bottom:16px">Next payment is due <b>${when(info.next)}</b>${date}.</p>`;
  }
  const pay = info.left ? `<button type="button" class="btn" data-a="payPlan" data-id="${esc(plan.id)}">Mark ${money(plan.amount)} paid</button>` : '';
  show(bought, `${top}${next}<div class="btns">${pay}</div>`, { edit: ['editPlan', plan.id] });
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
      { key: 'accountId', label: 'Pay from', type: accountFieldType(accounts()), options: accountOptions(accounts()), hint: 'For a card installment, choose the card. Each payment is added to its bill.' },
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
    title: `Pay ${provider}`,
    values: { how: 'bill', date: today, accountId: billed[0]?.plan.accountId },
    fields: [
      { key: 'total', type: 'html', html: '<div class="figure"><span class="muted">You\'re paying</span><b class="num" id="pay-total" aria-live="polite"></b></div>' },
      ...(hasMore ? [{ key: 'how', label: 'What are you paying?', type: 'seg', hideLabel: true, options: [['bill', 'This bill'], ['all', 'Everything left']] }] : []),
      items('bill'),
      ...(hasMore ? [items('all')] : []),
      { key: 'accountId', label: 'Paid from', type: accountFieldType(accounts()), options: accountOptions(accounts()) },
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
function payOne(plan) {
  const isLast = L.planInfo(state, plan).left === 1;
  close();
  commit(() => state.tx.push({ ...L.planTx(plan, today), time: timeFor(today) }), isLast ? 'Last payment done 🎉' : 'Payment saved');
}

export const payLaterActions = {
  plan: d => showPlan(byId('plans', d.id)),
  editPlan: d => planForm(d.id && byId('plans', d.id)),
  addItem: d => planForm(null, d.id),
  payPlan: d => payOne(byId('plans', d.id)),
  // The id is the bill's last day followed by the account, like "2026-12-31SPayLater".
  payLater: d => payForm(d.id.slice(10), d.id.slice(0, 10)),
};

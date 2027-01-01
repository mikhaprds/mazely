// Pay later: items bought in installments, grouped by the account they're paid to.
import * as L from '../logic.js';
import { $, esc, toast } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { day, groupDigits, isLate, money, overdue, plural, toInput } from '../ui/format.js';
import { accOf, accounts, byId, catOf, isAsset, keepPayLater, payLaterAccounts, payLaterName, payLaters, providerOf, splitPlan, sum, timeFor } from '../ui/lookups.js';
import { catChip, emoji, iconBtn, laterChip, ring, svg } from '../ui/icons.js';
import { accLabel, card, details, doneTag, dueStatus, empty, figure, muted, row, section, subHeader, track } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { chooseUsual, openForm, payWith, typedValues, USUAL_PAY } from '../ui/form.js';
import { entryCard, nameField, paidWithLines, refreshEntry, suggest } from '../ui/entry.js';
import { accountForm } from './accounts.js';

// ---------- The tab ----------
// The next bill on an account covers everything due in the same month.
function nextBill(items) {
  const end = L.billEnd(state, items.map(x => x.plan), today), { next } = items[0].info;
  return { end, next, late: isLate(next), amount: sum(items, x => L.planDue(state, x.plan, end) * x.plan.amount) };
}
export function itemRow({ plan, info }, showDate, showAmount = true) {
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
  const mine = payLaterAccounts().find(x => x.name === provider), buttons = (mine ? iconBtn('edit', 'editLater', provider, 'Edit pay later') : '') + iconBtn('plus', 'addItem', provider, `Add to ${provider}`);
  const header = subHeader(laterChip(provider) + esc(provider), '', 'the last screen', buttons, 'back');
  if (!items.length) {
    return `${header}${figure(money(0), muted('Nothing to pay'))}<section>${empty('🛍️', 'No items yet', `What you buy with ${esc(provider)} shows up here, and its payments show up in Bills.`, `<button class="btn" data-a="addItem" data-id="${esc(provider)}">Add one</button>`)}</section>`;
  }
  const bill = nextBill(items), left = sum(items, x => x.info.remaining);
  const showDates = items.some(x => x.info.next !== bill.next);
  // Tapping it changes it for every item here. They can also have different ones.
  const { accountId } = items[0].plan, same = items.every(x => x.plan.accountId === accountId);
  const usual = { action: 'laterAccount', id: provider, label: USUAL_PAY + svg('right'), value: same ? accLabel(accOf(accountId)) : 'Different accounts' };
  return `${header}
    ${figure(money(bill.amount), dueStatus(bill.next))}
    ${details([
      usual,
      { label: 'Left to pay', value: money(left) },
    ])}
    <button class="btn wide" data-a="payLater" data-id="${bill.end + esc(provider)}">Mark as paid</button>
    ${section('Items', card(items.map(x => itemRow(x, showDates, items.length > 1)).join('')))}`;
}

// Renames it, or removes it once there's nothing left to pay. It's added in Accounts.
function laterForm(old) {
  const ofThis = state.plans.filter(plan => providerOf(plan) === old), isPaid = !ofThis.some(plan => L.planInfo(state, plan).left);
  openForm({
    title: 'Edit pay later',
    values: { name: old },
    fields: [{ key: 'name', label: 'Name', type: 'text' }],
    check: v => laterNameError(v.name, old),
    danger: isPaid && { label: 'Remove', ask: 'Remove?', run() {
      close();
      commit(() => { state.settings.payLaters = payLaterAccounts().filter(x => x.name !== old); }, `${old} removed. Past payments stay.`);
    } },
    save({ name }) {
      if (ui.tab === 'later' && ui.id === old) ui.id = name;
      commit(() => {
        const list = payLaterAccounts();
        // Older items have both in the name, so they're split first.
        for (const plan of ofThis) Object.assign(plan, { name: splitPlan(plan)[1], provider: name });
        state.settings.payLaters = list.map(x => (x.name === old ? { ...x, name } : x));
      }, 'Changes saved');
    },
  });
}
export const laterNameError = (name, old) => (payLaterAccounts().some(x => x.name !== old && x.name.toLowerCase() === payLaterName(name).toLowerCase()) ? { name: 'You already have this one.' } : {});

// What's left on each one, for its tile in Accounts.
export const payLaterTotals = () => payLaterAccounts().map(({ name }) => ({
  name,
  left: sum(state.plans.filter(plan => providerOf(plan) === name), plan => L.planInfo(state, plan).remaining),
}));

// ---------- One item ----------
function showPlan(plan) {
  const info = L.planInfo(state, plan), [, bought] = splitPlan(plan);
  const bar = track(info.paid / plan.count * 100), pay = `<button type="button" class="btn wide" data-a="payPlan" data-id="${esc(plan.id)}">Mark as paid</button>`;
  show(bought, figure(money(plan.amount), info.left ? dueStatus(info.next) : doneTag('Fully paid'), bar) + details([
    info.left && { label: USUAL_PAY, value: accLabel(accOf(plan.accountId)) },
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
  const usual = payLaterAccounts().find(x => x.name === provider)?.payFrom;
  const account = list.find(a => a.id === last?.plan.accountId)
    || list.find(a => a.id === usual)
    || (provider === 'Card installment' && list.find(a => a.type === 'card'))
    || list.find(isAsset)
    || list[0];
  return { first, accountId: account.id };
}

// The ones you've used, and one to add another by its name. Choosing it asks for the name.
export const payLaterOptions = (prefix = '') => [...payLaters().map(name => [prefix + name, name, laterChip(name)]), [prefix, 'Other pay later', emoji('🧾')]];
export const LATER_NAME = { key: 'other', label: 'Its name (optional)', type: 'text', optional: true, placeholder: 'SPayLater' };
export const installmentFields = showIf => [
  [
    { key: 'count', label: 'How many payments', type: 'whole', min: 1, max: 120, showIf },
    { key: 'each', label: 'Each payment', type: 'money', required: true, showIf },
  ],
  { key: 'first', label: 'First due date', type: 'date', showIf, hint: 'Payments are monthly. With interest, change "Each payment" to what your app shows.' },
  { key: 'paidBefore', label: 'Payments already made', type: 'whole', min: 0, max: 120, showIf },
];
const perPayment = typed => {
  const total = L.parseMoney(typed.amount || ''), count = +typed.count;
  return total > 0 && count >= 1 ? groupDigits(toInput(Math.round(total / count))) : '';
};
// For a new one: splits the amount evenly, until a different payment is typed in. Until a first date
// is typed in, it's the one where what's next is on `provider`'s next bill.
export function newInstallments() {
  let eachTyped = false, firstTyped = false;
  return (key, value, typed, set, provider) => {
    if (key === 'first') firstTyped = true;
    if (!firstTyped && ['accountId', 'provider', 'paidBefore'].includes(key)) set('first', L.addMonths(newPlanDefaults(provider).first, -Math.min(120, +typed.paidBefore || 0)));
    if (key === 'each') eachTyped = !!value;
    if (!eachTyped && key !== 'each') set('each', perPayment(typed));
  };
}

// The amount at the top is the whole price, like in a transaction. What's kept is each payment.
// A new one is added to the pay later account `addTo`, from its page. Anywhere else, it's added like
// any other purchase.
function planForm(plan, addTo) {
  if (!accounts().length) {
    accountForm();
    return toast('Add an account first.');
  }
  let values;
  if (plan) {
    const [provider, name] = splitPlan(plan);
    values = { ...plan, provider, name, amount: plan.amount * plan.count, each: plan.amount, cat: plan.categoryId, auto: plan.auto ? 'yes' : 'no' };
  } else {
    values = { provider: addTo, count: 3, paidBefore: 0, ...newPlanDefaults(addTo), auto: 'no' };
  }
  const categories = [{ key: 'cat', label: 'Category', type: 'category', kind: 'expense', drawer: true }], fillIn = newInstallments();
  const logged = plan ? L.planInfo(state, plan).paid - plan.paidBefore : 0;
  openForm({
    page: true,
    title: plan ? 'Edit item' : `Add to ${addTo}`,
    values,
    focus: plan ? null : 'name',
    fields: [
      entryCard([nameField({ label: 'What did you buy? (optional)', placeholder: 'What did you buy?' })], { categories }),
      ...categories,
      { key: 'provider', label: 'Pay later account', type: 'pills', optional: true, options: payLaterOptions() },
      { ...LATER_NAME, showIf: v => !v.provider },
      ...installmentFields(),
      payWith([], { ...paidWithLines(accounts()), label: USUAL_PAY, hint: 'For a card installment, choose the card. Each payment is added to its bill.' }),
      { key: 'auto', label: 'On the due date', type: 'seg', options: [['no', 'Ask me first'], ['yes', 'Log it for me']] },
    ],
    refresh: typed => refreshEntry(byId('categories', typed.catSub || typed.cat)),
    onInput(key, value, set) {
      const typed = typedValues();
      if (key === 'name') suggest(value, 'expense', typed.catSub || typed.cat, true);
      if (!plan) {
        fillIn(key, value, typed, set, typed.provider);
        if (key === 'provider') set('accountId', newPlanDefaults(value).accountId);
        return;
      }
      // What each payment was stays the same when only the number of them is changed.
      if (key === 'amount') set('each', perPayment(typed));
      const each = L.parseMoney(typed.each || '');
      if ((key === 'each' || key === 'count') && each > 0 && +typed.count >= 1) set('amount', groupDigits(toInput(each * typed.count)));
    },
    check: v => (v.paidBefore + logged > v.count ? { paidBefore: `You already have ${plural(logged, 'logged payment')}. That's more than ${v.count} in total.` } : {}),
    danger: plan && {
      label: 'Delete',
      run() {
        close();
        commit(() => { state.plans = state.plans.filter(x => x !== plan); }, 'Deleted. Past payments stay.');
      },
    },
    save(v) {
      const name = v.name || catOf(v.cat).name;
      commit(() => {
        const item = plan || { id: L.uid() }, sameDate = plan && plan.first === v.first;
        Object.assign(item, {
          provider: v.provider || payLaterName(v.other),
          name,
          amount: v.each,
          count: v.count,
          paidBefore: v.paidBefore,
          first: v.first,
          day: sameDate ? plan.day : +v.first.slice(8),
          auto: v.auto === 'yes',
          accountId: v.accountId,
          categoryId: v.cat,
        });
        if (!plan) state.plans.push(item);
        keepPayLater(item.provider);
      }, plan ? 'Changes saved' : `${name} added`);
    },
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
    saveLabel: 'Pay',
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
    saveLabel: 'Pay',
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
  editPlan: d => planForm(byId('plans', d.id)),
  addItem: d => planForm(null, d.id),
  editLater: d => laterForm(d.id),
  // For everything on a pay later account
  laterAccount: d => {
    const plans = state.plans.filter(plan => providerOf(plan) === d.id && L.planInfo(state, plan).left);
    const same = plans.every(plan => plan.accountId === plans[0].accountId);
    chooseUsual({
      list: accounts(),
      accountId: same ? plans[0].accountId : '',
      save: accountId => commit(() => {
        for (const plan of plans) plan.accountId = accountId;
        keepPayLater(d.id, accountId);
      }, 'Changes saved'),
    });
  },
  payPlan: d => payOneForm(byId('plans', d.id)),
  // The id is the bill's last day followed by the account, like "2026-12-31SPayLater".
  payLater: d => payForm(d.id.slice(10), d.id.slice(0, 10)),
};

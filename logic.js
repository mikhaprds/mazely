// Money rules. No screen code in here, so it can be tested on its own.
// All amounts are whole centavos. All dates are 'YYYY-MM-DD' strings.

const pad = n => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const clampDay = (y, m, d) => ymd(y, m, Math.min(d, daysInMonth(y, m)));
const parts = s => [+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)];
const utc = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d); };
const fromUtc = t => { const d = new Date(t); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };

export const todayStr = (d = new Date()) => ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
export const addDays = (s, n) => fromUtc(utc(s) + n * 864e5);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export function addMonths(s, n, day) {
  const [y, m, d] = parts(s);
  const t = y * 12 + m - 1 + n;
  return clampDay(Math.floor(t / 12), (t % 12) + 1, day || d);
}

let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
export const stamp = () => Date.now() * 1000 + (seq++ % 1000);

// ---------- Time of day ----------
export const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// The time to show, or '' if unknown. Entries from before times existed use the
// moment they were typed in, if that was on the same day.
export function timeOf(t) {
  if (t.type === 'interest') return t.time || '00:00';
  if (t.time != null) return t.time;
  const d = new Date((t.created || 0) / 1000);
  return t.created && !t.recurringId && !t.planId && todayStr(d) === t.date ? clock(d) : '';
}
// Place within the day: by time, else by when it was typed in. Ones typed in on
// a later day with no time go last.
function placeInDay(t) {
  if (!t.created) return t.time || '';
  if (t.time) return t.time;
  const d = new Date(t.created / 1000), day = todayStr(d);
  return day === t.date ? clock(d) : day < t.date ? '' : '24:00';
}
export function inOrder(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const x = placeInDay(a), y = placeInDay(b);
  return x === y ? a.created - b.created : x < y ? -1 : 1;
}

// ---------- Money ----------
export function parseMoney(v) {
  const s = String(v ?? '').replace(/[₱,\s]/g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

// ---------- Periods ----------
export function paydayPeriod(date, paydays) {
  const starts = [];
  for (let n = -2; n <= 2; n++) {
    paydays.forEach((d, idx) => {
      const [y, m] = parts(addMonths(date.slice(0, 8) + '01', n));
      starts.push({ start: clampDay(y, m, d), idx });
    });
  }
  starts.sort((a, b) => (a.start < b.start ? -1 : 1));
  const i = starts.findLastIndex(s => s.start <= date);
  return { ...starts[i], end: addDays(starts[i + 1].start, -1) };
}
export function monthPeriod(date) {
  const start = date.slice(0, 8) + '01';
  return { start, end: addDays(addMonths(start, 1), -1) };
}

// ---------- Balances ----------
// How much a transaction moves an account's balance. Every balance asks this about every
// transaction, so it's kept quick. The balance typed in when an account was added already
// includes everything before that day, so older entries count as spending but don't move it again.
export function deltaFor(t, a) {
  if (t.date < a.openDate && t.type !== 'adjust') return 0;
  const from = t.accountId === a.id;
  switch (t.type) {
    case 'expense': return from ? -t.amount : 0;
    case 'income':
    case 'interest':
    case 'adjust': return from ? t.amount : 0;
    case 'transfer': return (from ? -t.amount : 0) + (t.toAccountId === a.id ? t.amount : 0);
    case 'debt': return from ? t.sign * t.amount : 0;
    default: return 0;
  }
}
const opening = a => (a.type === 'card' ? -(a.openDue + a.openUnbilled) : a.opening);
export const balance = (state, a) => state.tx.reduce((s, t) => s + deltaFor(t, a), opening(a));

// ---------- Interest ----------
// Each day earns interest on the previous day's closing balance. It's added daily, monthly,
// or every 3 months, less final withholding tax.
//
// `a.interest.rates` has the rate and when it's added, each kept with the day it started
// (`from`), so a change never touches the past: `every` is 'day', 'month', or 'quarter',
// `next` is a date it's added on (not for 'day'), and `time` is when on that day.
// `a.interest.fixed` has the amounts typed in for the days a bank gave something else, like
// { '2026-12-28': 932 }. An entry with one keeps what was worked out in `worked`.
// `a.interest.gone` has the days whose interest was deleted, or made into a regular entry.
const MONTHS_APART = { month: 1, quarter: 3 };
const earned = (bal, r) => (bal <= 0 ? 0 : (Math.min(bal, r.limit) * r.rate + Math.max(0, bal - r.limit) * r.rateAbove) / 100 / 365);
function lessTax(amount, r) {
  const gross = Math.round(amount);
  return gross - Math.round(gross * r.tax / 100);
}
export const dailyInterest = (bal, r) => lessTax(earned(bal, r), r);
const rateOn = (rates, day) => rates.findLast(r => r.from <= day) || rates[0];
const addedAt = r => r.time || '00:00';
// The first day on or after `date` that interest is added.
export function interestDate(r, date) {
  const step = MONTHS_APART[r.every];
  if (!step || date <= r.next) return step ? r.next : date;
  // The last day of a month stays the last day.
  const day = addDays(r.next, 1).endsWith('-01') ? 31 : +r.next.slice(8);
  let n = 0, next = r.next;
  while (next < date) next = addMonths(r.next, n += step, day);
  return next;
}
// The next one still to come.
export const nextInterest = (r, today, now) => interestDate(r, now >= addedAt(r) ? addDays(today, 1) : today);
// Changes one to what the bank really gave. Typing what was worked out takes the change back.
export function fixInterest(state, tx, amount) {
  const { interest } = state.accounts.find(a => a.id === tx.accountId), worked = tx.worked ?? tx.amount;
  Object.assign(tx, { amount, worked });
  // Older ones, from before interest was turned off, aren't worked out again.
  if (!interest?.on || tx.date < interest.start) return;
  interest.fixed = { ...interest.fixed, [tx.date]: amount };
  if (amount === worked) delete interest.fixed[tx.date];
}
// What else can be changed on one. These stay on it when interest is worked out again.
const INTEREST_DETAILS = ['name', 'note', 'categoryId', 'goalId', 'skip'];
const detailsOf = tx => Object.fromEntries(INTEREST_DETAILS.filter(key => tx?.[key] != null).map(key => [key, tx[key]]));
export function changeInterest(state, tx, { amount, ...details }) {
  for (const key of INTEREST_DETAILS) delete tx[key];
  Object.assign(tx, detailsOf(details));
  fixInterest(state, tx, amount);
}
// Takes one out, and keeps it from being added again.
export function dropInterest(state, tx) {
  const { interest } = state.accounts.find(a => a.id === tx.accountId) || {};
  state.tx = state.tx.filter(t => t.id !== tx.id);
  if (!interest?.on || tx.date < interest.start) return;
  interest.gone = [...(interest.gone || []), tx.date];
  if (interest.fixed) delete interest.fixed[tx.date];
}
// Whether any was due to be added today after `since`, and by `now`.
export const interestDue = (state, today, since, now) => state.accounts.some(a => {
  const at = a.interest?.on && addedAt(rateOn(a.interest.rates, today));
  return at && at > since && at <= now;
});

// Replays one account from the start: fills in interest, and makes each
// "update balance" entry land exactly on the balance the user typed.
function settleAccount(state, a, today, now) {
  const live = a.interest?.on, categoryId = interestCategory(state)?.id, before = {};
  if (live) {
    const isOurs = t => t.type === 'interest' && t.accountId === a.id && t.date >= a.interest.start;
    for (const t of state.tx) if (isOurs(t)) before[t.date] = t;
    state.tx = state.tx.filter(t => !isOurs(t));
  }
  const events = state.tx.filter(t => deltaFor(t, a) !== 0 || (t.type === 'adjust' && t.accountId === a.id));
  let bal = opening(a);
  if (a.type === 'card') {
    bal = -a.openDue;
    events.push({ type: 'opening', date: a.unbilledDate, created: 0, amount: -a.openUnbilled });
  }
  events.sort((x, y) => (x.date === y.date && !!x.endOfDay - !!y.endOfDay) || inOrder(x, y));
  let i = 0;
  const applyWhile = isBefore => {
    for (; i < events.length && isBefore(events[i]); i++) {
      const t = events[i];
      if (t.type === 'adjust') { t.amount = t.target - bal; bal = t.target; }
      else bal += t.type === 'opening' ? t.amount : deltaFor(t, a);
    }
  };
  if (live) {
    let waiting = 0, days = 0; // earned, but not added yet
    for (let d = a.interest.start; d <= today; d = addDays(d, 1)) {
      const rate = rateOn(a.interest.rates, d), time = addedAt(rate);
      applyWhile(t => t.date < d);
      waiting += earned(bal, rate);
      days++;
      if (interestDate(rate, d) !== d || (d === today && now < time)) continue;
      // A balance typed in earlier that day didn't have it yet.
      if (time > '00:00') applyWhile(t => t.date === d && !t.endOfDay && placeInDay(t) < time);
      if (a.interest.gone?.includes(d)) { waiting = days = 0; continue; }
      const worked = lessTax(waiting, rate), fixed = a.interest.fixed?.[d], amount = fixed ?? worked;
      if (amount > 0 || fixed != null) state.tx.push({ id: `int-${a.id}-${d}`, type: 'interest', date: d, time, created: 0, amount, accountId: a.id, categoryId, days, ...detailsOf(before[d]), ...(fixed != null && { worked }) });
      bal += amount;
      waiting = days = 0;
    }
  }
  applyWhile(() => true);
}

// ---------- Credit cards ----------
export function lastStatement(day, today) {
  const [y, m] = parts(today);
  const s = clampDay(y, m, day);
  return s <= today ? s : addMonths(today.slice(0, 8) + '01', -1, day);
}
// One month's statement: its real dates if they were typed in (`a.dates`), or else a guess
// from the card's usual days. `month` is the usual statement day's month, like "2026-12".
export function cardCycle(a, month) {
  const first = month + '-01', statement = addMonths(first, 0, a.statementDay);
  let due = addMonths(first, 0, a.dueDay);
  if (due <= statement) due = addMonths(first, 1, a.dueDay);
  const real = a.dates?.[month];
  // It's only called a guess on cards whose dates are known to change.
  return { month, statement, due, about: !real && Object.keys(a.dates || {}).length > 0, ...real };
}
// The latest statement and the one after it.
function cardCycles(a, today) {
  const at = n => cardCycle(a, addMonths(today.slice(0, 8) + '01', n).slice(0, 7));
  // Next month's can come early, so it starts there.
  let n = 1;
  while (n > -3 && at(n).statement > today) n--;
  return { last: at(n), next: at(n + 1) };
}
// Saves a statement's real dates, or goes back to the guess without them. The card's monthly
// `fees` and corrections made on the statement stay on it when it moves to an earlier day.
export function setCardDates(state, a, month, dates, fees = []) {
  const before = cardCycle(a, month).statement;
  a.dates = { ...a.dates };
  if (dates) a.dates[month] = dates;
  else delete a.dates[month];
  const after = cardCycle(a, month).statement;
  if (after >= before) return;
  for (const t of state.tx) {
    const onStatement = fees.some(r => r.id === t.recurringId) || (t.type === 'adjust' && t.accountId === a.id);
    if (onStatement && t.date === before) t.date = after;
  }
  for (const r of fees) if (r.next === before && after.slice(0, 7) === before.slice(0, 7)) r.next = after;
}
export function cardInfo(state, a, today) {
  const { last, next } = cardCycles(a, today), { statement, due } = last;
  let billed = a.openDue + (a.unbilledDate <= statement ? a.openUnbilled : 0);
  let paid = 0;
  for (const t of state.tx) {
    const d = deltaFor(t, a);
    if (t.date <= statement) billed -= d;
    else if (d > 0) paid += d;
  }
  const remaining = Math.max(0, billed - paid);
  const owed = -balance(state, a);
  return {
    statement, due, billed, remaining, owed,
    unbilled: owed - remaining,
    last, next,
    nextStatement: next.statement,
    available: a.limit ? a.limit - owed : null,
    status: remaining <= 0 ? 'clear' : due < today ? 'overdue' : 'due',
  };
}

// What a card's bill is made of: its entries, what was owed `before` them, the `fees` still to come,
// and what's `paid` already. Together they're the bill's amount. It's the last statement, or once
// that's paid, what's on the next one so far.
export function cardBillItems(state, a, today, fees = []) {
  const { last, next, billed, remaining, owed } = cardInfo(state, a, today), isLast = remaining > 0;
  const before = addMonths(last.month + '-01', -1).slice(0, 7), from = isLast ? cardCycle(a, before).statement : last.statement;
  const isPayment = t => t.type === 'transfer' && t.toAccountId === a.id;
  const items = state.tx.filter(t => t.date > from && (!isLast || t.date <= last.statement) && !isPayment(t) && deltaFor(t, a))
    .map(t => ({ tx: t, amount: -deltaFor(t, a) }));
  const rest = (isLast ? billed : owed) - items.reduce((all, x) => all + x.amount, 0);
  return {
    cycle: isLast ? last : next,
    isLast,
    items,
    before: Math.max(0, rest),
    fees: isLast ? [] : fees.filter(r => r.next <= next.statement),
    paid: (isLast ? billed - remaining : 0) + Math.max(0, -rest),
  };
}

// A card's bill that hasn't come yet: what's on it so far, and the card's own `fees` that will
// be added by then. A late fee isn't marked as charged yet, so it still counts.
export function nextCardBill(state, a, today, fees = []) {
  const info = cardInfo(state, a, today), { next, unbilled } = info;
  const coming = fees.filter(r => r.next <= next.statement);
  return { info, amount: Math.max(0, unbilled + coming.reduce((all, r) => all + r.amount, 0)) };
}

// ---------- Recurring ----------
// Something that happens only once has no next date. It leaves the list once it's paid.
const NEVER = '9999-12-31';
export function nextOccurrence(r, date, paydays) {
  if (r.freq === 'once') return NEVER;
  if (r.freq === 'weekly') return addDays(date, 7);
  if (r.freq === 'payday') return addDays(paydayPeriod(date, paydays).end, 1);
  return addMonths(date, r.freq === 'yearly' ? 12 : 1, r.day);
}
export const monthlyCost = r => r.amount * ({ weekly: 52 / 12, payday: 2, monthly: 1, yearly: 1 / 12, once: 0 })[r.freq];

// Unpaid leave: `leaves` are { id, date, days, amount }, and each comes off the pay on its date.
// One whose date was passed by comes off the next pay.
export const leavesOn = (r, date) => (r.leaves || []).filter(l => l.date === date || (date === r.next && l.date < date));
export const daysOff = leaves => leaves.reduce((all, l) => all + l.days, 0);
export const amountOn = (r, date = r.next) => Math.max(0, r.amount - leavesOn(r, date).reduce((all, l) => all + l.amount, 0));
// A day's pay, from what's paid in a year of 261 workdays.
export const dayRate = r => r.dayRate || Math.round(monthlyCost(r) * 12 / 261);
const leaveNote = days => (days ? `${days} ${days === 1 ? 'day' : 'days'} unpaid leave` : '');
export function moveOn(r, paydays) {
  if (r.leaves) r.leaves = r.leaves.filter(l => l.date > r.next);
  r.next = nextOccurrence(r, r.next, paydays);
}

export function recurringTx(r, date, amount = amountOn(r)) {
  const note = [r.more?.note, leaveNote(daysOff(leavesOn(r, r.next)))].filter(Boolean).join(', ');
  // `dueDate` is only kept when it was paid on another day. `more` is what else was typed in for
  // an upcoming one: its note, goal, and budget.
  return { id: uid(), type: r.type, date, created: stamp(), amount, accountId: r.accountId, categoryId: r.categoryId, name: r.name, recurringId: r.id, time: '', ...(date !== r.next && { dueDate: r.next }), ...r.more, ...(note && { note }) };
}
// The latest payment, if nothing more is due this month. Something skipped has none.
export function settledBy(state, r, today) {
  if (r.next.slice(0, 7) <= today.slice(0, 7)) return null;
  const counts = t => t.recurringId === r.id && (t.dueDate || t.date).slice(0, 7) >= today.slice(0, 7);
  return state.tx.filter(counts).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
}

// ---------- Pay later ----------
export function planInfo(state, p) {
  const paid = Math.min(p.count, p.paidBefore + state.tx.reduce((n, t) => n + (t.planId === p.id ? t.times || 1 : 0), 0));
  return { paid, left: p.count - paid, remaining: (p.count - paid) * p.amount, next: paid < p.count ? addMonths(p.first, paid, p.day) : null };
}
export const planName = p => (p.provider ? `${p.provider}: ${p.name}` : p.name);
// How many unpaid installments are due by a date.
export function planDue(state, p, by) {
  const { paid } = planInfo(state, p);
  let k = paid;
  while (k < p.count && addMonths(p.first, k, p.day) <= by) k++;
  return k - paid;
}
// A pay later account's next bill covers everything due in the same month as
// its earliest unpaid installment, plus anything already overdue.
export function billEnd(state, plans, today) {
  const next = plans.map(p => planInfo(state, p).next).filter(Boolean).sort()[0];
  if (!next) return null;
  const [y, m] = parts(next), end = clampDay(y, m, 31);
  return end > today ? end : today;
}
export function planTx(p, date, times = 1) {
  return { id: uid(), type: 'expense', date, created: stamp(), amount: p.amount * times, accountId: p.accountId, categoryId: p.categoryId, name: planName(p), planId: p.id, time: '', ...(times > 1 && { times }) };
}

// ---------- Utang ----------
export const debtLeft = (state, d) => d.amount - state.tx.reduce((s, t) => s + (t.debtId === d.id && t.role === 'pay' ? t.amount : 0), 0);

// Brings everything up to date. Runs when the app opens and after every change.
// `now` is the time of day, which decides if today's interest was added yet.
export function settle(state, today, now = '24:00') {
  for (const r of state.recurring) {
    for (let n = 0; r.auto && r.next <= today && n < 600; n++) {
      state.tx.push(recurringTx(r, r.next));
      moveOn(r, state.settings.paydays);
    }
  }
  for (const p of state.plans) {
    for (let info = planInfo(state, p); p.auto && info.next && info.next <= today; info = planInfo(state, p)) {
      state.tx.push(planTx(p, info.next));
    }
  }
  if (state.recurring.some(r => r.next === NEVER)) state.recurring = state.recurring.filter(r => r.next !== NEVER);
  for (const a of state.accounts) settleAccount(state, a, today, now);
  return state;
}

// ---------- What's due ----------
export function needsYou(state, today) {
  const out = [];
  for (const r of state.recurring) if (!r.auto && r.next <= today) out.push({ kind: 'recurring', id: r.id, name: r.name, date: r.next, amount: amountOn(r), income: r.type === 'income' });
  for (const p of state.plans) {
    const { paid } = planInfo(state, p);
    for (let k = paid; !p.auto && k < p.count && addMonths(p.first, k, p.day) <= today; k++)
      out.push({ kind: 'plan', id: p.id, name: planName(p), date: addMonths(p.first, k, p.day), amount: p.amount, n: k + 1, of: p.count });
  }
  for (const d of state.debts) {
    const left = debtLeft(state, d);
    if (d.dir === 'owe' && d.due && d.due <= today && left > 0) out.push({ kind: 'debt', id: d.id, name: d.person, date: d.due, amount: left });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
// Charged to a credit card, so it's paid as part of that card's bill.
export const onCard = (state, x) => state.accounts.find(a => a.id === x.accountId)?.type === 'card';
export const cardBills = (state, today) => state.accounts
  .filter(a => a.type === 'card' && !a.archived)
  .map(a => ({ card: a, info: cardInfo(state, a, today) }))
  .filter(({ info }) => info.remaining > 0)
  .map(({ card, info }) => ({ kind: 'card', id: card.id, name: card.name, date: info.due, about: info.last.about, amount: info.remaining }));
// What Home shows: due by today, and due in the next few days. Things that are
// charged by themselves or to a card are left out of what's next.
export function homeDues(state, today, days = 3) {
  const cards = cardBills(state, today), end = addDays(today, days);
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  return {
    now: [...needsYou(state, today), ...cards.filter(due => due.date <= today)].sort(byDate),
    soon: [...upcoming(state, today, end).filter(due => !due.auto && !due.charged), ...cards]
      .filter(due => due.date > today && due.date <= end).sort(byDate),
  };
}
// Card bills are left out: they show with the account, and they already include
// any subscription charged to the card.
export function upcoming(state, today, end) {
  const out = [];
  for (const r of state.recurring) {
    if (r.type !== 'expense') continue;
    for (let d = r.next, n = 0; d <= end && n < 60; d = nextOccurrence(r, d, state.settings.paydays), n++)
      out.push({ kind: 'recurring', id: r.id, name: r.name, date: d, amount: r.amount, auto: r.auto, charged: onCard(state, r) });
  }
  for (const p of state.plans) {
    const { paid } = planInfo(state, p);
    for (let k = paid; k < p.count; k++) {
      const d = addMonths(p.first, k, p.day);
      if (d > end) break;
      out.push({ kind: 'plan', id: p.id, name: planName(p), date: d, amount: p.amount, n: k + 1, of: p.count, auto: p.auto, charged: onCard(state, p) });
    }
  }
  for (const d of state.debts) {
    const left = debtLeft(state, d);
    if (d.dir === 'owe' && d.due && d.due <= end && left > 0) out.push({ kind: 'debt', id: d.id, name: d.person, date: d.due, amount: left });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------- Totals ----------
// An entry with `skip` still moves its account's balance, but isn't counted as spending or income.
export function totals(state, start, end) {
  const byCat = {}, inByCat = {};
  let spent = 0, income = 0, interest = 0;
  for (const t of state.tx) {
    if (t.date < start || t.date > end || t.skip) continue;
    if (t.type === 'expense') { spent += t.amount; byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount; }
    if (t.type === 'income') income += t.amount;
    if (t.type === 'interest') interest += t.amount;
    if (cameIn(t)) inByCat[t.categoryId] = (inByCat[t.categoryId] || 0) + t.amount;
  }
  return { spent, income, interest, byCat, inByCat };
}
export const cameIn = t => t.type === 'income' || t.type === 'interest';
// What was spent on each day, or what came in, for days with any.
export function amountByDay(state, start, end, incoming) {
  const days = {};
  for (const t of state.tx) if ((incoming ? cameIn(t) : t.type === 'expense') && !t.skip && t.date >= start && t.date <= end) days[t.date] = (days[t.date] || 0) + t.amount;
  return days;
}
// All accounts together at the end of each day: cash and banks, minus what's owed on cards.
// It's worked out backwards from today, so an account added later doesn't look like a jump.
export function balanceHistory(state, today, days) {
  const live = state.accounts.filter(a => !a.archived), changed = {};
  let total = live.reduce((s, a) => s + balance(state, a), 0);
  for (const t of state.tx) for (const a of live) {
    const change = deltaFor(t, a);
    if (change) changed[t.date] = (changed[t.date] || 0) + change;
  }
  for (const [date, change] of Object.entries(changed)) if (date > today) total -= change;
  const out = [];
  for (let n = 0, date = today; n <= days; n++, date = addDays(date, -1)) {
    out.push({ date, total });
    total -= changed[date] || 0;
  }
  return out.reverse();
}

// ---------- Budgets ----------
// A budget repeats every `period` ('monthly', 'payday', 'weekly', or 'yearly'), counted from its
// `start`, or is for one stretch of days ('once', until `end`). It counts:
//   mode 'all'    everything spent, or only on some accounts (`accounts`) and categories (`cats`,
//                 which are the ones left out if `except` is on)
//   mode 'added'  only what was added to it
// `limits` has the most to spend on each main category.
export function budgetPeriod(b, date, paydays) {
  if (b.period === 'once') return { start: b.start, end: b.end };
  if (b.period === 'payday') { const { start, end } = paydayPeriod(date, paydays); return { start, end }; }
  if (b.period === 'weekly') {
    const start = addDays(b.start, Math.floor(diffDays(b.start, date) / 7) * 7);
    return { start, end: addDays(start, 6) };
  }
  const step = b.period === 'yearly' ? 12 : 1, [y, m, day] = parts(b.start), [toY, toM] = parts(date);
  let n = Math.floor(((toY - y) * 12 + toM - m) / step) * step;
  if (addMonths(b.start, n, day) > date) n -= step;
  return { start: addMonths(b.start, n, day), end: addDays(addMonths(b.start, n + step, day), -1) };
}
export function mainCatId(state, id) {
  const parent = state.categories.find(c => c.id === id)?.parentId;
  return parent && state.categories.some(c => c.id === parent) ? parent : id;
}
export function inBudget(state, b, t) {
  if (t.type !== 'expense' || t.skip) return false;
  if (b.mode === 'added') return t.budgetId === b.id;
  if (b.accounts?.length && !b.accounts.includes(t.accountId)) return false;
  return !b.cats?.length || b.cats.includes(mainCatId(state, t.categoryId)) !== !!b.except;
}
// How a budget is doing in the period that `date` is in.
export function budgetInfo(state, b, today, date = today) {
  const { start, end } = budgetPeriod(b, date, state.settings.paydays);
  const list = state.tx.filter(t => t.date >= start && t.date <= end && inBudget(state, b, t));
  const spent = list.reduce((s, t) => s + t.amount, 0), left = b.amount - spent;
  const now = start <= today && today <= end, days = diffDays(start, end) + 1, daysLeft = now ? diffDays(today, end) + 1 : 0;
  const byCat = {};
  for (const t of list) byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
  return { start, end, list, spent, left, now, days, daysLeft, byCat, perDay: left > 0 && daysLeft ? Math.floor(left / daysLeft) : 0 };
}
// Its latest periods, oldest first. It goes back only as far as there's something in it.
export function budgetHistory(state, b, today, most = 6) {
  const first = state.tx.filter(t => inBudget(state, b, t)).reduce((min, t) => (t.date < min ? t.date : min), today);
  const out = [];
  for (let date = today; out.length < most; date = addDays(out[0].start, -1)) {
    if (out.length && (b.period === 'once' || date < first)) break;
    const { start, end, spent } = budgetInfo(state, b, today, date);
    out.unshift({ start, end, spent });
  }
  return out;
}

// ---------- Goals ----------
// Money put toward something: 'save' adds up what's set aside, 'spend' what's paid toward it.
// `already` is what it started with.
export function towardGoal(g, t) {
  if (t.type === 'transfer') return t.amount;
  if (!['expense', 'income', 'interest'].includes(t.type)) return 0;
  return (t.type !== 'expense') === (g.kind === 'save') ? t.amount : -t.amount;
}
export function goalInfo(state, g, today) {
  const list = state.tx.filter(t => t.goalId === g.id);
  const saved = (g.already || 0) + list.reduce((s, t) => s + towardGoal(g, t), 0), left = Math.max(0, g.target - saved);
  const months = g.due && g.due > today ? Math.max(1, Math.ceil(diffDays(today, g.due) / 30.5)) : 0;
  return { list, saved, left, done: left === 0, aMonth: months && left ? Math.ceil(left / months) : 0 };
}

// ---------- Starting data and backups ----------
// The category that all interest goes to.
const interestCategory = state => state.categories.find(c => c.forInterest);
const newInterestCategory = () => ({ ...cat('interest', '🌱', 'Interest', 'income'), forInterest: true });
const newRewards = () => cat('rewards', '🪙', 'Interest & rewards', 'income');
const newCashback = () => ({ ...cat('cashback', '💸', 'Cashback', 'income'), parentId: 'rewards' });
// It's a subcategory of "Interest & rewards". In older data it was a category of its own. Ones you
// made yourself are used if there are any. This only happens once, as it's a subcategory after.
function moveInterest(state) {
  const old = interestCategory(state), { categories } = state, named = (c, name) => c.name.trim().toLowerCase() === name;
  if (old.parentId) return;
  const live = categories.filter(c => c.type === 'income' && !c.archived), mains = live.filter(c => !c.parentId);
  const isRewards = c => /interest|reward/i.test(c?.name), homeOf = c => mains.find(m => m.id === c.parentId);
  const mine = live.filter(c => named(c, 'interest') && homeOf(c)).sort((a, b) => isRewards(homeOf(b)) - isRewards(homeOf(a)))[0];
  if (mine) {
    mine.forInterest = true;
    delete old.forInterest;
    for (const t of state.tx) if (t.type === 'interest' && t.categoryId === old.id) t.categoryId = mine.id;
    // The one that was added by itself isn't needed anymore, unless something else is in it.
    const used = [...state.tx, ...state.recurring, ...state.plans, ...state.pins].some(x => x.categoryId === old.id) || categories.some(c => c.parentId === old.id);
    if (old.id === 'interest' && named(old, 'interest') && !used) old.archived = true;
    return;
  }
  const hasSubs = categories.some(c => c.parentId === old.id);
  let home = mains.find(c => c !== old && /^interest (&|and) rewards?$/i.test(c.name.trim()));
  if (!named(old, 'interest') || hasSubs) {
    // It has a name or subcategories of your own, so it stays, and interest gets a place inside it.
    const added = { ...newInterestCategory(), id: old.id === 'interest' ? 'interest-in' : 'interest', parentId: old.id };
    if (named(old, 'interest')) old.name = newRewards().name;
    delete old.forInterest;
    categories.push(added);
    for (const t of state.tx) if (t.type === 'interest' && t.categoryId === old.id) t.categoryId = added.id;
    return;
  }
  if (!home) {
    home = { ...newRewards(), ...(old.color && { color: old.color }) };
    categories.splice(categories.indexOf(old), 0, home);
    categories.splice(categories.indexOf(old) + 1, 0, newCashback());
  }
  old.parentId = home.id;
  delete old.color;
}
// Data saved by older versions doesn't have these yet.
export function upgrade(state) {
  for (const list of ['budgets', 'goals', 'pins']) state[list] ??= [];
  if (!interestCategory(state)) {
    // One you made yourself is used if there is one, or else it's added before "Other income".
    const mine = state.categories.find(c => c.type === 'income' && !c.archived && c.name.trim().toLowerCase() === 'interest');
    const last = state.categories.findIndex(c => c.id === 'otherin');
    if (mine) mine.forInterest = true;
    else state.categories.splice(last < 0 ? state.categories.length : last, 0, newInterestCategory());
  }
  moveInterest(state);
  for (const t of state.tx) if (t.type === 'interest') t.categoryId ??= interestCategory(state).id;
  for (const c of state.categories) if (!c.parentId) c.color ||= categoryColor(state.categories, c);
  // Banks get theirs first, so nothing else takes it.
  for (const a of state.accounts) if (!a.color && bankColor(a) && !state.accounts.some(x => x.color === bankColor(a))) a.color = bankColor(a);
  for (const a of state.accounts) a.color ||= accountColor(state.accounts, a);
  return state;
}

// ---------- Colors ----------
// Every main category and account has one. Subcategories use their category's, unless they have
// their own. The order
// keeps neighbors easy to tell apart, also for people who are color-blind.
export const COLORS = ['blue', 'orange', 'aqua', 'yellow', 'pink', 'green', 'violet', 'red', 'sky', 'lime', 'brown', 'navy', 'lilac', 'teal', 'peach', 'plum', 'gray'];
export const isColor = color => COLORS.includes(color) || /^#[0-9a-f]{6}$/i.test(color); // or any other
const USUAL_COLOR = {
  groceries: 'green', food: 'orange', transport: 'aqua', bills: 'lime', load: 'sky', subs: 'brown', shopping: 'pink',
  home: 'blue', health: 'red', family: 'yellow', fun: 'violet', fees: 'gray', other: 'gray', otherin: 'gray', rewards: 'green',
};
const BANK_COLOR = [
  [/g-?cash/i, 'blue'], [/mari ?bank|sea ?bank|union ?bank/i, 'orange'], [/maya|land ?bank/i, 'green'], [/\bbpi\b|china ?bank/i, 'red'],
  [/\bbdo\b/i, 'yellow'], [/metro ?bank|\brcbc\b|\bpnb\b/i, 'sky'], [/security ?bank/i, 'lime'], [/go ?tyme/i, 'aqua'],
  [/east ?west|tonik/i, 'violet'],
];
// The wished one if nothing else has it, or else the one used least.
function freeColor(others, wish) {
  const uses = color => others.filter(x => x.color === color).length;
  if (wish && !uses(wish)) return wish;
  const least = Math.min(...COLORS.map(uses)), free = COLORS.filter(color => uses(color) === least);
  // When all are taken, it's shared with one from the end, as the first ones have the most spending.
  return least ? free.at(-1) : free[0];
}
export function categoryColor(categories, { id, type }) {
  if (USUAL_COLOR[id]) return USUAL_COLOR[id];
  // Ones that don't have theirs yet still keep their usual color free.
  const others = categories.filter(c => c.id !== id && c.type === type && !c.parentId && !c.archived);
  return freeColor(others.map(c => ({ color: c.color || USUAL_COLOR[c.id] })));
}
// Like its logo. An uploaded picture says nothing about the bank.
const bankColor = ({ name = '', logo = '' }) => BANK_COLOR.find(([bank]) => bank.test(`${name} ${logo.length < 20 ? logo : ''}`))?.[1];
export const accountColor = (accounts, account) => freeColor(accounts.filter(a => a.id !== account.id && !a.archived), bankColor(account));
const cat = (id, icon, name, type = 'expense') => ({ id, icon, name, type });
export function freshState() {
  return {
    app: 'kinsenas', version: 1,
    settings: { paydays: [15, 30], hide: false, lastBackup: null, lastAccount: null },
    categories: [
      cat('groceries', '🛒', 'Groceries'), cat('food', '🍜', 'Eating out'), cat('transport', '🚌', 'Transport'),
      cat('bills', '💡', 'Utilities'), cat('load', '📶', 'Load & data'), cat('subs', '📺', 'Subscriptions'),
      cat('shopping', '🛍️', 'Shopping'), cat('home', '🏠', 'Rent & home'), cat('health', '💊', 'Health'),
      cat('family', '💛', 'Family'), cat('fun', '🎬', 'Fun'), cat('fees', '🏦', 'Bank fees'), cat('other', '📦', 'Other'),
      cat('salary', '💼', 'Salary', 'income'), cat('bonus', '🎁', '13th month & bonus', 'income'),
      cat('side', '💻', 'Side income', 'income'), newRewards(), { ...newInterestCategory(), parentId: 'rewards' }, newCashback(), cat('otherin', '💰', 'Other income', 'income'),
    ],
    accounts: [], tx: [], recurring: [], plans: [], debts: [], budgets: [], goals: [], pins: [],
  };
}
export function readBackup(text) {
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  const lists = ['categories', 'accounts', 'tx', 'recurring', 'plans', 'debts'];
  const ok = s && s.app === 'kinsenas' && s.version === 1 && lists.every(k => Array.isArray(s[k]))
    && Array.isArray(s.settings?.paydays) && s.settings.paydays.length === 2
    && s.tx.every(t => Number.isInteger(t.amount) && /^\d{4}-\d\d-\d\d$/.test(t.date));
  return ok ? s : null;
}

// Adds subcategory spending into its category. `own` is what was logged on the
// category itself. Sorted from most to least spent.
export function groupCats(byCat, categories) {
  const known = new Map(categories.map(c => [c.id, c])), out = new Map();
  for (const [id, sum] of Object.entries(byCat)) {
    const parent = known.get(id)?.parentId, top = known.has(parent) ? parent : id;
    if (!out.has(top)) out.set(top, { id: top, sum: 0, own: 0, subs: [] });
    const g = out.get(top);
    g.sum += sum;
    if (top === id) g.own += sum; else g.subs.push({ id, sum });
  }
  for (const g of out.values()) g.subs.sort((a, b) => b.sum - a.sum);
  return [...out.values()].sort((a, b) => b.sum - a.sum);
}

// ---------- Keywords ----------
// Each category can have its own `keywords`, like "Home" for Transport.
export const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '');
// The ones that fit what's typed so far, with the name each would fill in: "ho" finds "Home", and
// "Grab to work" has all of "Grab" in it, so that name stays. Those that start the same come first.
export function keywordMatches(categories, text) {
  const typed = plain(text).trim().replace(/\s+/g, ' '), found = [];
  if (typed.length < 2) return found;
  const gone = c => c.archived || categories.some(p => p.id === c.parentId && p.archived);
  for (const category of categories) {
    if (!category.keywords?.length || gone(category)) continue;
    for (const word of category.keywords) {
      const key = plain(word), whole = ` ${typed} `.includes(` ${key} `);
      if (whole || ` ${key}`.includes(` ${typed}`)) found.push({ category, name: whole && key !== typed ? text.trim() : word, whole, starts: key.startsWith(typed), size: key.length });
    }
  }
  return found.sort((a, b) => b.starts - a.starts || (a.whole && b.whole ? b.size - a.size : 0));
}

// Parts of a whole under 2%, joined into one at the end. A single one stays as it is.
export function joinTiny(parts, least = .02) {
  const tiny = parts.filter(p => p.share < least);
  if (tiny.length < 2) return parts;
  return [...parts.filter(p => p.share >= least), { share: tiny.reduce((all, p) => all + p.share, 0), off: tiny.every(p => p.off) }];
}

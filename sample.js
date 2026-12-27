// Made-up data for looking around before adding your own. It fills every screen, and
// its dates are counted back from `T`, today.
import * as L from './logic.js';

export function sampleState(T) {
  const START = L.addDays(T, -95);
  const ago = n => L.addDays(T, -n), later = n => L.addDays(T, n), dayOf = d => +d.slice(8);
  const P = pesos => Math.round(pesos * 100);
  const state = L.freshState();
  let count = 0;
  const id = kind => `sample-${kind}-${++count}`;
  const createdAt = (date, time) => new Date(`${date}T${time || '12:00'}:00`).getTime() * 1000 + ++count;
  const add = (type, date, time, amount, rest) => {
    const entry = { id: id('tx'), type, date, time, created: createdAt(date, time), amount: P(amount), name: '', note: '', ...rest };
    state.tx.push(entry);
    return entry;
  };

  // ---------- Categories: subcategories with app icons, emoji, and a category of its own ----------
  const sub = (key, parentId, name, icon = '') => state.categories.push({ id: key, type: 'expense', name, icon, parentId });
  state.categories.push({ id: 'hobbies', type: 'expense', name: 'Hobbies', icon: '🎨' }, { id: 'pets', type: 'expense', name: 'Pets', icon: '🐶' });
  [['grab', 'transport', 'Grab'], ['angkas', 'transport', 'Angkas'], ['jeep', 'transport', 'Jeep & bus'], ['gas', 'transport', 'Gas'],
    ['coffee', 'food', 'Coffee'], ['mcdo', 'food', "McDonald's"], ['panda', 'food', 'foodpanda'], ['boba', 'food', 'Milk tea'],
    ['netflix', 'subs', 'Netflix'], ['spotify', 'subs', 'Spotify'], ['icloud', 'subs', 'iCloud+'],
    ['meralco', 'bills', 'Meralco'], ['water', 'bills', 'Manila Water'], ['wifi', 'bills', 'Converge'],
    ['shopee', 'shopping', 'Shopee'], ['lazada', 'shopping', 'Lazada'], ['clothes', 'shopping', 'Clothes'],
    ['pickle', 'hobbies', 'Pickleball'], ['tennis', 'hobbies', 'Tennis'], ['movies', 'fun', 'Movies'], ['vet', 'pets', 'Vet', '🩺'],
  ].forEach(x => sub(...x));

  // ---------- Accounts ----------
  const asset = (key, type, name, opening, more) => ({ id: key, type, name, logo: '', openDate: START, opening: P(opening), ...more });
  const creditCard = (key, name, statement, due, more) => ({ id: key, type: 'card', name, logo: '', openDate: START, statementDay: dayOf(statement), dueDay: dayOf(due), openDue: 0, openUnbilled: 0, unbilledDate: START, ...more });
  state.accounts = [
    asset('cash', 'cash', 'Cash', 4200),
    asset('mari', 'bank', 'MariBank', 86500, { interest: { on: true, start: L.addDays(START, 1), rates: [{ from: START, rate: 3.25, limit: P(1000000), rateAbove: 3.75, tax: 20 }] } }),
    asset('gcash', 'ewallet', 'GCash', 7650),
    asset('bpi', 'bank', 'BPI', 24800), // shares its name with the card, so both say which is which
    asset('fund', 'bank', 'Emergency fund', 60000, { logo: 'emoji:🐷' }),
    creditCard('bpicard', 'BPI', ago(7), later(15), { limit: P(80000), openUnbilled: P(3280), payFrom: 'mari' }), // bill due soon
    creditCard('bdocard', 'BDO', ago(24), ago(2), { limit: P(50000), openUnbilled: P(1950), payFrom: 'bpi' }), // overdue
    creditCard('ubcard', 'UnionBank', ago(12), later(9), { limit: P(40000), payFrom: 'mari' }), // all paid
  ];

  // ---------- Everyday spending ----------
  const E = (n, time, amount, categoryId, accountId, name = '', note = '') => add('expense', ago(n), time, amount, { categoryId, accountId, name, note });
  const groceries = [2140.75, 1865.5, 2410, 1720.25, 2295.6, 1988, 2530.4, 1640.9, 2215, 1902.35, 2360.8, 2075.5, 1810.25];
  groceries.forEach((amount, i) => E(3 + i * 7, '10:40', amount, 'groceries', i % 3 ? 'bpicard' : 'ubcard', i % 2 ? 'SM Supermarket' : 'Puregold'));
  for (let n = 1; n < 94; n++) {
    const weekday = new Date(ago(n) + 'T12:00').getDay();
    if (weekday % 5 === 1) E(n, '08:10', 165 + (n * 7) % 40, 'coffee', 'gcash', n % 4 ? 'Starbucks' : 'Pickup Coffee');
    if ([2, 4].includes(weekday)) E(n, '07:35', 26 + (n % 3) * 4, 'jeep', 'cash');
    if (weekday === 3) E(n, '12:25', 189 + (n * 3) % 60, 'mcdo', 'cash', 'Lunch');
    if (weekday === 5) E(n, '19:15', 238 + (n * 11) % 130, 'grab', 'gcash', 'Ride home');
    if (weekday === 6 && n % 2) E(n, '16:00', 350, 'pickle', 'gcash', 'Court rental', 'Split with 3 friends');
    if (weekday === 0 && n % 3) E(n, '18:45', 420 + (n * 13) % 260, 'panda', 'bdocard', 'Family dinner');
  }
  [[2, '20:05', 549, 'shopee', 'bpicard', 'Phone case'], [5, '15:20', 1299, 'clothes', 'bpicard', 'Uniqlo shirt'], [6, '11:10', 850, 'vet', 'gcash', 'Rabies shot'],
    [9, '21:00', 780, 'movies', 'bpicard', 'Movie date'], [11, '13:30', 650, 'tennis', 'cash', 'Tennis lesson'], [14, '17:45', 145, 'boba', 'gcash'],
    [16, '09:00', 1450, 'health', 'bdocard', 'Dental cleaning'], [19, '18:10', 2000, 'family', 'mari', 'For Mama', 'Noche Buena groceries'],
    [22, '14:00', 1200, 'gas', 'bpicard', 'Full tank'], [27, '20:40', 899, 'lazada', 'bdocard', 'Desk lamp'], [31, '10:00', 299, 'load', 'gcash', 'Smart load'],
    [38, '19:30', 1650, 'food', 'bpicard', 'Birthday dinner'], [44, '16:15', 3200, 'clothes', 'bdocard', 'Running shoes'], [52, '09:20', 720, 'health', 'cash', 'Vitamins'],
    [58, '18:00', 1200, 'gas', 'bpicard', 'Full tank'], [66, '12:00', 499, 'load', 'gcash', 'Smart load'], [71, '15:00', 1880, 'home', 'mari', 'Rice cooker'], [83, '20:00', 960, 'fun', 'gcash', 'Karaoke night'],
  ].forEach(x => E(...x));
  E(0, '08:20', 175, 'coffee', 'gcash', 'Starbucks');
  E(0, '08:55', 212, 'angkas', 'gcash', 'To the office');
  E(0, '09:30', 96.5, 'other', 'cash');

  // ---------- Income, transfers, a fee, and a corrected balance ----------
  add('income', ago(12), '09:00', 42000, { categoryId: 'bonus', accountId: 'mari', name: '13th month pay' });
  [[8, 6500, 'Logo design'], [49, 4800, 'Wedding invites']].forEach(([n, amount, name]) => add('income', ago(n), '14:30', amount, { categoryId: 'side', accountId: 'gcash', name }));
  const move = (n, amount, accountId, toAccountId, name = '', fee = 0) => {
    const entry = add('transfer', ago(n), '12:10', amount, { accountId, toAccountId, name });
    if (fee) add('expense', ago(n), '12:10', fee, { accountId, categoryId: 'fees', name: 'Transfer fee', feeOf: entry.id });
  };
  [4, 26, 47, 68, 89].forEach(n => move(n, 1500, 'mari', 'cash', 'ATM withdrawal', n === 4 ? 18 : 0));
  [10, 33, 55, 78].forEach(n => move(n, 6000, 'mari', 'gcash', '', n === 10 ? 15 : 0));
  [13, 43, 73].forEach(n => { move(n, 5000, 'mari', 'fund', 'Savings'); state.tx.at(-1).goalId = 'goal-fund'; });
  [13, 74].forEach(n => move(n, 9000, 'mari', 'bpi'));

  // ---------- Recurring: automatic, ask first, late, weekly, payday, and yearly ----------
  const recurring = (name, amount, freq, next, accountId, categoryId, more) => {
    const item = { id: id('bill'), type: 'expense', name, amount: P(amount), freq, next, day: dayOf(next), auto: false, accountId, categoryId, ...more };
    state.recurring.push(item);
    return item;
  };
  const monthsBack = (date, n) => L.addMonths(date, -n, dayOf(date));
  // Automatic ones start in the past, so the app fills in their history by itself.
  recurring('Netflix', 549, 'monthly', monthsBack(later(4), 3), 'bpicard', 'netflix', { auto: true });
  recurring('Spotify', 169, 'monthly', monthsBack(later(11), 3), 'gcash', 'spotify', { auto: true });
  recurring('iCloud+', 49, 'monthly', monthsBack(later(18), 3), 'bpicard', 'icloud', { auto: true });
  const asks = [
    recurring('Rent', 9500, 'monthly', later(5), 'mari', 'home'),
    recurring('Meralco', 2180, 'monthly', later(3), 'gcash', 'meralco'),
    recurring('Manila Water', 410, 'monthly', later(9), 'gcash', 'water'),
    recurring('Converge', 1500, 'monthly', ago(1), 'mari', 'wifi'), // late
  ];
  asks.forEach((r, i) => [1, 2, 3].forEach(n => {
    const date = monthsBack(r.next, n);
    if (date >= START) state.tx.push({ ...L.recurringTx(r, date, r.amount + (r.name === 'Meralco' ? P(n * 95.4) : 0)), id: id('tx'), created: createdAt(date, '18:30') + i, time: '18:30' });
  }));
  recurring('Laundry', 260, 'weekly', later(2), 'cash', 'home');
  recurring('Life insurance', 18500, 'yearly', later(21), 'bpi', 'health');
  recurring('BPI annual fee', 2500, 'yearly', later(40), 'bpicard', 'fees');
  recurring('BDO monthly fee', 150, 'monthly', monthsBack(L.addMonths(L.lastStatement(dayOf(ago(24)), T), 1, dayOf(ago(24))), 2), 'bdocard', 'fees', { auto: true, day: dayOf(ago(24)) });
  let payday = L.paydayPeriod(START, state.settings.paydays).end;
  payday = L.addDays(payday, 1);
  const salary = recurring('Salary', 21000, 'payday', payday, 'mari', 'salary', { type: 'income' });
  while (salary.next <= T) {
    state.tx.push({ ...L.recurringTx(salary, salary.next), id: id('tx'), created: createdAt(salary.next, '07:00'), time: '07:00' });
    salary.next = L.nextOccurrence(salary, salary.next, state.settings.paydays);
  }
  salary.day = dayOf(salary.next);

  // ---------- Pay later: one bill for several items, late, automatic, on a card, other, and fully paid ----------
  const plan = (provider, name, amount, months, paid, next, accountId, categoryId, auto = false) => {
    const item = { id: id('plan'), provider, name, amount: P(amount), count: months, paidBefore: Math.max(0, paid - 1), first: monthsBack(next, paid), day: dayOf(next), auto, accountId, categoryId };
    state.plans.push(item);
    if (!paid) return;
    const date = monthsBack(next, 1);
    state.tx.push({ ...L.planTx(item, date), id: id('tx'), created: createdAt(date, '20:15'), time: '20:15' });
  };
  plan('SPayLater', 'Air fryer', 833, 3, 1, later(6), 'gcash', 'home');
  plan('SPayLater', 'Office chair', 749.5, 6, 2, later(6), 'gcash', 'shopee');
  plan('SPayLater', 'Christmas gifts', 1120, 3, 0, later(6), 'gcash', 'shopee');
  plan('LazPayLater', 'Bluetooth speaker', 465, 3, 1, ago(3), 'gcash', 'lazada'); // late
  plan('GGives', 'New phone', 1899, 12, 4, later(13), 'gcash', 'shopping', true);
  plan('Card installment', 'Aircon', 2150, 12, 5, later(17), 'bpicard', 'home', true);
  plan('Tita’s store', 'Pots and pans', 500, 4, 2, later(20), 'cash', 'home');
  plan('Home Credit', 'Electric fan', 620, 6, 6, later(24), 'cash', 'home'); // fully paid

  // ---------- Utang: both ways, part paid, late, no due date, and settled ----------
  const utang = (dir, person, amount, n, due, note, accountId, payments = []) => {
    const debt = { id: id('utang'), dir, person, amount: P(amount), date: ago(n), due: due || '', note }, sign = dir === 'owe' ? 1 : -1;
    state.debts.push(debt);
    if (accountId) add('debt', ago(n), '13:00', amount, { role: 'start', debtId: debt.id, sign, accountId });
    for (const [when, paid] of payments) add('debt', ago(when), '17:20', paid, { role: 'pay', debtId: debt.id, sign: -sign, accountId: accountId || 'cash' });
  };
  utang('owe', 'Ate Joy', 6000, 40, later(10), 'Laptop repair', 'mari', [[25, 2000], [10, 1500]]);
  utang('owe', 'Marco', 850, 15, ago(1), 'Concert ticket', '');
  utang('owed', 'Ana', 3000, 30, later(7), 'Emergency', 'gcash', [[14, 1000]]);
  utang('owed', 'Paolo', 1250, 20, '', 'Beach trip share', '');
  utang('owed', 'Bea', 1800, 60, ago(35), 'Groceries', 'cash', [[45, 800], [36, 1000]]);

  // ---------- Upcoming once, budgets, goals, and pins ----------
  recurring('Dentist', 1800, 'once', later(8), 'mari', 'health', { more: { note: 'Cleaning' } });
  const month = L.monthPeriod(T).start;
  state.budgets = [
    { id: 'budget-month', name: 'Monthly spending', icon: '💰', amount: P(35000), mode: 'all', period: 'monthly', start: month, end: '', cats: ['bills', 'home', 'fees'], except: true, accounts: [], limits: { food: P(4000), groceries: P(9000), transport: P(2500) } },
    { id: 'budget-food', name: 'Eating out', icon: '🍜', amount: P(1500), mode: 'all', period: 'weekly', start: L.addDays(T, -4), end: '', cats: ['food'], except: false, accounts: [], limits: {} },
    { id: 'budget-gifts', name: 'Holiday gifts', icon: '🎁', amount: P(5000), mode: 'added', period: 'once', start: ago(25), end: later(10), cats: [], except: false, accounts: [], limits: {} },
  ];
  E(4, '15:10', 1450, 'family', 'gcash', 'Gift for Mama').budgetId = 'budget-gifts';
  E(7, '17:30', 899, 'family', 'bpicard', 'Gift for Paolo').budgetId = 'budget-gifts';
  state.goals = [
    { id: 'goal-fund', name: 'Emergency fund', icon: '🐷', target: P(120000), kind: 'save', already: P(60000), due: L.addMonths(T, 9) },
    { id: 'goal-trip', name: 'Japan trip', icon: '✈️', target: P(45000), kind: 'save', already: P(8000), due: '' },
  ];
  state.pins = [
    { id: 'pin-coffee', pinned: true, type: 'expense', amount: P(175), name: 'Starbucks', note: '', accountId: 'gcash', categoryId: 'coffee' },
    { id: 'pin-jeep', pinned: true, type: 'expense', amount: P(26), name: '', note: '', accountId: 'cash', categoryId: 'jeep' },
  ];

  // ---------- Card payments and a corrected balance, worked out from the numbers so far ----------
  const byId = key => state.accounts.find(a => a.id === key);
  const upTo = date => {
    const copy = structuredClone(state);
    copy.tx = copy.tx.filter(t => t.date <= date);
    copy.recurring.forEach(r => { if (r.auto && r.next > date) r.auto = false; });
    return L.settle(copy, date);
  };
  const payBill = (key, n, part = 1) => {
    const past = upTo(ago(n)), info = L.cardInfo(past, byId(key), ago(n)), amount = Math.round(info.remaining * part);
    if (amount > 0) add('transfer', ago(n), '19:00', amount / 100, { accountId: byId(key).payFrom, toAccountId: key });
  };
  payBill('bpicard', 48); payBill('bpicard', 17);
  payBill('bdocard', 64); payBill('bdocard', 34); payBill('bdocard', 5, 0.4); // part paid, so the rest is late
  payBill('ubcard', 70); payBill('ubcard', 40); payBill('ubcard', 9);
  const cashThen = L.balance(upTo(ago(7)), byId('cash'));
  add('adjust', ago(7), '21:30', 0, { accountId: 'cash', target: cashThen - P(45) });

  L.settle(state, T);
  state.settings.lastAccount = 'gcash';
  return state;
}

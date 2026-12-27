// Reading and writing spreadsheets (CSV). No screen code in here, so it can be tested on its own.
import { parseMoney, timeOf, inOrder, ymd } from './logic.js';

// ---------- Reading ----------
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0], count = c => firstLine.split(c).length;
  const comma = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === comma) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}

// Which column is which, from its title. This covers Cashew's export, this app's own, and
// most banks'.
const COLUMNS = {
  date: /^((transaction|posting|posted|value) )?date|^posted$/,
  time: /^time$/,
  amount: /^(amount|value)\b/,
  out: /^(debit|withdrawals?|money out|paid out)\b/,
  in: /^(credit|deposits?|money in|paid in)\b/,
  income: /^income$/,
  type: /^(transaction )?type$/,
  name: /^(title|name|description|payee|merchant|details|particulars)$/,
  note: /^(notes?|memo|remarks)$/,
  category: /^category( name)?$/,
  sub: /^sub-?category( name)?$/,
  emoji: /^emoji$/,
  account: /^(account|wallet)( name)?$/,
};
const pad = n => String(n).padStart(2, '0');
function realDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return y > 1970 && y < 2200 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? ymd(y, m, d) : '';
}
const SLASHED = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/;
function readDate(text, dayFirst) {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text);
  if (m) return realDate(+m[1], +m[2], +m[3]);
  m = SLASHED.exec(text);
  if (m) return dayFirst ? realDate(+m[3], +m[2], +m[1]) : realDate(+m[3], +m[1], +m[2]);
  const d = /[a-z]{3}/i.test(text) ? new Date(text) : null;
  return d && !isNaN(d) ? realDate(d.getFullYear(), d.getMonth() + 1, d.getDate()) : '';
}
function readTime(text) {
  const m = /(?:^|[T ])(\d{1,2}):(\d{2})(?::[\d.]+)?\s*([ap]m)?/i.exec(text);
  if (!m || +m[1] > 23) return '';
  const hour = m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1];
  return `${pad(hour)}:${m[2]}`;
}
function readAmount(text = '') {
  const amount = parseMoney(text.replace(/−/g, '-').replace(/[a-z₱$()+]/gi, ''));
  return amount && /^\(.*\)$/.test(text) ? -Math.abs(amount) : amount;
}

// What's in the file as expenses and income, or { error }. Transfers, loans, and things that
// aren't paid yet are left out and counted in `skipped`, because a list of rows doesn't say
// enough to add them correctly.
export function readTransactions(text) {
  const [titles, ...lines] = parseCsv(text);
  if (!titles) return { error: 'That file is empty.' };
  const at = {};
  titles.forEach((title, i) => {
    const key = Object.keys(COLUMNS).find(k => at[k] === undefined && COLUMNS[k].test(title.toLowerCase()));
    if (key) at[key] = i;
  });
  if (at.date === undefined) return { error: 'It needs a column named Date.' };
  if (at.amount === undefined && at.out === undefined && at.in === undefined) return { error: 'It needs a column named Amount.' };
  const get = (line, key) => (at[key] === undefined ? '' : line[at[key]] || '');
  const dayFirst = lines.some(line => +SLASHED.exec(get(line, 'date'))?.[1] > 12);

  const rows = [], skipped = { other: 0, unread: 0 };
  // Without a minus sign or a type anywhere, everything is taken as spending.
  const says = at.income !== undefined || lines.some(line => readAmount(get(line, 'amount')) < 0 || /^(expense|income)$/i.test(get(line, 'type')));
  for (const line of lines) {
    const date = readDate(get(line, 'date'), dayFirst), type = get(line, 'type'), category = get(line, 'category');
    const out = readAmount(get(line, 'out')), into = readAmount(get(line, 'in'));
    const amount = readAmount(get(line, 'amount')) ?? (out ? -Math.abs(out) : into && Math.abs(into));
    if (!date || amount == null || !Number.isSafeInteger(amount)) { skipped.unread++; continue; }
    const known = /^(|null|expense|income|default|debit|credit|subscription|repetitive)$/i.test(type) || at.income === undefined && !/transfer|interest|utang|lent|borrow|loan|correction|upcoming/i.test(type);
    // Cashew uses "credit" and "debt" for lent and borrowed.
    const loan = at.income !== undefined && /^(credit|debt|debit)$/i.test(type);
    if (!amount || !known || loan || /^balance correction$/i.test(category)) { skipped.other++; continue; }
    let income = amount > 0 && (says || !!into);
    if (/^income$/i.test(type)) income = true;
    else if (/^expense$/i.test(type)) income = false;
    else if (at.income !== undefined) income = /^(true|1|yes)$/i.test(get(line, 'income'));
    rows.push({
      date,
      time: readTime(get(line, 'time')) || readTime(get(line, 'date')),
      type: income ? 'income' : 'expense',
      amount: Math.abs(amount),
      name: get(line, 'name').slice(0, 80),
      note: get(line, 'note').slice(0, 80),
      category: category.slice(0, 40),
      sub: get(line, 'sub').slice(0, 40),
      emoji: get(line, 'emoji'),
      account: get(line, 'account'),
    });
  }
  return rows.length ? { rows, skipped } : { error: 'No expenses or income were found in it.' };
}

// Leaves out rows that are already in the app: same day, type, amount, and name. Two real
// purchases that look the same both stay.
export function newRows(rows, tx) {
  const key = t => [t.date, t.type, t.amount, (t.name || '').trim().toLowerCase()].join('|'), have = {};
  for (const t of tx) have[key(t)] = (have[key(t)] || 0) + 1;
  return rows.filter(r => !(have[key(r)] > 0 && have[key(r)]--));
}

// ---------- Writing ----------
const TYPES = { expense: 'Expense', income: 'Income', interest: 'Interest', transfer: 'Transfer', debt: 'Utang', adjust: 'Balance correction' };
export function toCsv(state) {
  const find = (list, id) => (state[list] || []).find(x => x.id === id);
  const lines = [...state.tx].sort(inOrder).map(t => {
    const category = find('categories', t.categoryId), main = find('categories', category?.parentId) || category;
    const amount = t.type === 'expense' ? -t.amount : t.type === 'debt' ? t.sign * t.amount : t.amount;
    return [
      t.date, timeOf(t), TYPES[t.type], t.name || find('debts', t.debtId)?.person, (amount / 100).toFixed(2),
      main?.name, main === category ? '' : category?.name,
      find('accounts', t.accountId)?.name, find('accounts', t.toAccountId)?.name,
      t.note, find('budgets', t.budgetId)?.name, find('goals', t.goalId)?.name,
    ];
  });
  const titles = ['Date', 'Time', 'Type', 'Name', 'Amount', 'Category', 'Subcategory', 'Account', 'To account', 'Note', 'Budget', 'Goal'];
  const cell = x => (/[",\r\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  return '\uFEFF' + [titles, ...lines].map(line => line.map(x => cell(String(x ?? ''))).join(',')).join('\r\n') + '\r\n';
}

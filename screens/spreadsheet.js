// Moving transactions in and out as a spreadsheet file (CSV), from Settings.
import * as L from '../logic.js';
import { newRows, readTransactions, toCsv } from '../csv.js';
import { $, esc, toast, view } from '../ui/dom.js';
import { commit, state, today } from '../ui/state.js';
import { day, isEmoji, plural } from '../ui/format.js';
import { accounts, accName, addCategory, isAsset } from '../ui/lookups.js';
import { details } from '../ui/parts.js';
import { show } from '../ui/sheet.js';
import { openForm } from '../ui/form.js';
import { shareFile } from './settings.js';
import { accountForm } from './accounts.js';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function exportCsv() {
  if (!state.tx.length) return toast('There are no transactions to export yet.');
  const file = new File([toCsv(state)], `mazely-${today}.csv`, { type: 'text/csv' });
  if (await shareFile(file)) toast('Spreadsheet saved');
}

function importForm(text) {
  const { error, rows: all, skipped } = readTransactions(text);
  const problem = message => show("Can't import that file", `<p>${message}</p><p class="hint">Save it as CSV with titles in the first row, like Date, Amount, Title, Category, and Account.</p>`);
  if (error) return problem(error);
  const rows = newRows(all, state.tx).filter(r => r.date <= today), future = all.filter(r => r.date > today).length;
  if (!rows.length) return problem('Everything in it is already in the app.');

  // Accounts are matched by name. Any that aren't here yet are asked about.
  const own = accounts(), match = name => own.find(a => same(a.name, name) && isAsset(a)) || own.find(a => same(a.name, name));
  const unknown = [...new Set(rows.map(r => r.account).filter(name => !match(name)))];
  const options = own.map(a => [a.id, accName(a)]);
  const field = (name, i) => ({ key: 'account' + i, label: name ? `“${esc(name)}” goes to` : 'Account', type: 'select', options });
  const spent = rows.filter(r => r.type === 'expense').length, sorted = rows.map(r => r.date).sort();
  const left = [
    all.length - rows.length - future > 0 && `${all.length - rows.length - future} already in the app`,
    skipped.other && `${skipped.other} marked as a transfer, loan, or unpaid`,
    skipped.unread && `${skipped.unread} that couldn't be read`,
    future && `${future} dated in the future`,
  ].filter(Boolean);
  const summary = details([
    { label: 'From', value: day(sorted[0]) },
    { label: 'To', value: day(sorted.at(-1)) },
    { label: 'Expenses', value: spent },
    { label: 'Income', value: rows.length - spent },
  ]) + (left.length ? `<p class="hint">Left out: ${left.join(', ')}.</p>` : '');
  openForm({
    page: true,
    saveLabel: 'Import',
    title: `Import ${plural(rows.length, 'transaction')}`,
    values: Object.fromEntries(unknown.map((_, i) => ['account' + i, own[0].id])),
    fields: [
      { key: 'summary', type: 'html', html: summary },
      ...unknown.map(field),
      { key: 'about', type: 'html', html: "<p class=\"hint\">Ones from before you added an account here count as spending, but don't change its balance. Newer ones do.</p>" },
    ],
    save(v) {
      const accountFor = name => match(name)?.id || v['account' + unknown.indexOf(name)];
      commit(() => rows.forEach(r => state.tx.push({
        id: L.uid(), created: L.stamp(), type: r.type, date: r.date, time: r.time, amount: r.amount,
        name: r.name, note: r.note, accountId: accountFor(r.account), categoryId: categoryFor(r),
      })), `${plural(rows.length, 'transaction')} imported`);
    },
  });
}
// Finds the category by name, or adds it.
function categoryFor({ type, category, sub, emoji }) {
  if (!category) return type === 'income' ? 'otherin' : 'other';
  const found = state.categories.find(c => c.type === type && !c.archived && same(c.name, category));
  const main = found || addCategory(type, category, isEmoji(emoji) ? emoji : '');
  return sub ? addCategory(type, sub, '', main.parentId || main.id).id : main.id;
}

view.addEventListener('change', async e => {
  const file = e.target.id === 'csv' && e.target.files[0];
  if (!file) return;
  const text = await file.text();
  e.target.value = '';
  importForm(text);
});

export const spreadsheetActions = {
  exportCsv,
  importCsv: () => {
    if (accounts().length) return $('#csv').click();
    accountForm();
    toast('Add an account first.');
  },
};

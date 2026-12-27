// Settings: categories, Home, backups, and starting over.
import * as L from '../logic.js';
import { $, toast, view } from '../ui/dom.js';
import { commit, persist, resetFilters, setState, state, today } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { day, plural } from '../ui/format.js';
import { parentOf } from '../ui/lookups.js';
import { emoji, svg } from '../ui/icons.js';
import { card, section, subHeader } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';

export function settingsScreen() {
  const { hideTotal, lastBackup, theme } = state.settings;
  const all = state.categories.filter(c => !c.archived), subs = all.filter(parentOf).length;
  const subCount = subs ? `, ${subs} ${subs === 1 ? 'subcategory' : 'subcategories'}` : '';
  const text = (title, note) => `<span class="grow"><span class="t">${title}</span><span class="s">${note}</span></span>`;
  const button = (action, icon, title, note) => `<button type="button" class="row" data-a="${action}" data-id="">${emoji(icon)}${text(title, note)}</button>`;
  const page = (action, id, icon, title, note) => `<button type="button" class="row go" data-a="${action}" data-id="${id}">${emoji(icon)}${text(title, note)}${svg('right')}</button>`;
  const count = (list, word) => (list.length ? plural(list.length, word) : 'None yet');
  const categories = page('categories', 'settings', '🏷️', 'Categories', `${all.length - subs} categories${subCount}`)
    + page('seeList', 'budgets', '💰', 'Budgets', count(state.budgets, 'budget')) + page('seeList', 'goals', '🎯', 'Goals', count(state.goals, 'goal'));
  const toggle = (action, icon, title, on) => `<button type="button" class="row" role="switch" aria-checked="${on}" data-a="${action}">${emoji(icon)}<span class="grow"><span class="t wrap">${title}</span></span><span class="switch" aria-hidden="true"></span></button>`;
  const home = card(toggle('hideTotal', '💰', 'Show total balance', !hideTotal) + page('arrange', '', '🧩', 'Arrange Home', 'What shows, and in what order'));
  const look = ([id, icon, title]) => `<button type="button" class="row" role="radio" aria-checked="${id === (theme || '')}" data-a="theme" data-id="${id}">${emoji(icon)}<span class="grow"><span class="t">${title}</span></span>${svg('check')}</button>`;
  const looks = `<div class="card looks" role="radiogroup" aria-label="Appearance">${[['', '📱', 'Same as phone'], ['light', '☀️', 'Light'], ['dark', '🌙', 'Dark']].map(look).join('')}</div>`;
  const sheets = button('importCsv', '📄', 'Import a spreadsheet', 'CSV from Cashew, a bank, or Excel')
    + button('exportCsv', '📊', 'Export to a spreadsheet', 'All your transactions as CSV');
  const backup = button('backup', '☁️', 'Save a backup', lastBackup ? `Last saved ${day(lastBackup)}` : 'Not saved yet')
    + button('restore', '📥', 'Restore a backup', 'Replaces what is in the app now');
  const backupNote = '<p class="hint">Your data stays on this phone. If you delete the app icon, it goes too, so keep a backup. Backup files are not locked with a password.</p>';
  return `${subHeader('Settings', 'home', 'Home')}
    <section>${card(categories)}</section>
    ${section('Home', home)}
    ${section('Appearance', looks)}
    ${section('Backup', card(backup) + backupNote)}
    ${section('Spreadsheets', card(sheets))}
    ${state.accounts.length || state.tx.length ? `<section>${card(button('startOver', '🧹', 'Start over', state.sample ? 'Clears the sample data' : 'Clears everything in the app'))}</section>` : ''}
    <input type="file" id="file" accept=".json,application/json" hidden>
    <input type="file" id="csv" accept=".csv,text/csv,text/plain" hidden>`;
}

// ---------- Backups ----------
// The only way data leaves the phone: a file the user saves where they choose. True once it's saved.
export async function shareFile(file) {
  const onPhone = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] });
  try {
    if (onPhone) await navigator.share({ files: [file] });
    else download(file);
    return true;
  } catch (error) {
    if (error.name !== 'AbortError') toast("Couldn't save the file. Try again.");
    return false;
  }
}
async function saveBackup() {
  const copy = { ...state, settings: { ...state.settings, lastBackup: today } };
  const file = new File([JSON.stringify(copy)], `mazely-${today}.json`, { type: 'application/json' });
  if (!await shareFile(file)) return;
  state.settings.lastBackup = today;
  persist();
  close();
  render();
  toast('Backup saved');
}
function download(file) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

let restoring = null; // what's in the chosen file, until it's confirmed
async function readBackup(file) {
  restoring = L.readBackup(await file.text());
  if (!restoring) return show("Can't read that file", '<p>Choose a file named like mazely-2026-12-27.json that was saved from this app.</p>');
  const entries = restoring.tx.filter(t => t.type !== 'interest').length;
  show('Restore this backup?', `<p>It has ${plural(restoring.accounts.length, 'account')} and ${entries} ${entries === 1 ? 'entry' : 'entries'}. It will replace everything in the app now.</p><div class="btns" style="margin-top:16px"><button type="button" class="btn danger" data-a="doRestore">Replace my data</button></div>`);
}
view.addEventListener('change', e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  readBackup(e.target.files[0]);
  e.target.value = '';
});

// ---------- Starting over ----------
function askToStartOver() {
  const text = state.sample
    ? 'This clears the sample data and anything you added to it.'
    : 'This clears your accounts, transactions, bills, and categories from this phone. Save a backup first if you might want them back.';
  const backup = state.sample ? '' : '<button type="button" class="btn soft" data-a="backup">Save a backup</button>';
  show('Start over?', `<p>${text}</p><div class="btns" style="margin-top:16px">${backup}<button type="button" class="btn danger" data-a="doStartOver">Clear everything</button></div>`);
}
function startOver() {
  close();
  resetFilters();
  commit(() => setState({ ...L.freshState(), ...state.sample }), 'Everything cleared');
  go('home');
}

// Home's switches are saved by what they hide, so everything shows unless turned off.
function flip(key) {
  state.settings[key] = !state.settings[key];
  persist();
  $(`[data-a=${key}]`).setAttribute('aria-checked', !state.settings[key]);
}

export const settingsActions = {
  settings: () => go('settings'),
  hideTotal: () => flip('hideTotal'),
  theme: d => {
    state.settings.theme = d.id;
    persist();
    render();
  },
  backup: saveBackup,
  restore: () => $('#file').click(),
  startOver: askToStartOver,
  doStartOver: startOver,
  doRestore: () => {
    close();
    commit(() => setState(restoring), 'Backup restored');
  },
};

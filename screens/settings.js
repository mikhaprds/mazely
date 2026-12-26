// Settings: paydays, what Home shows, and backups.
import * as L from '../logic.js';
import { $, toast, view } from '../ui/dom.js';
import { commit, persist, setState, state, today } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { day, ordinal, plural } from '../ui/format.js';
import { parentOf } from '../ui/lookups.js';
import { emoji, svg } from '../ui/icons.js';
import { card, section, subHeader } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { openForm } from '../ui/form.js';
import { dayOfMonth } from './accounts.js';

export function settingsScreen() {
  const { paydays, cashOnly, lastBackup } = state.settings;
  const all = state.categories.filter(c => !c.archived), subs = all.filter(parentOf).length;
  const subCount = subs ? `, ${subs} ${subs === 1 ? 'subcategory' : 'subcategories'}` : '';
  const text = (title, note) => `<span class="grow"><span class="t">${title}</span><span class="s">${note}</span></span>`;
  const toPage = (tab, icon, title, note) => `<button type="button" class="row go" data-a="tab" data-id="${tab}">${emoji(icon)}${text(title, note)}${svg('right')}</button>`;
  const button = (action, icon, title, note) => `<button type="button" class="row" data-a="${action}" data-id="">${emoji(icon)}${text(title, note)}</button>`;
  const general = toPage('categories', '🏷️', 'Categories', `${all.length - subs} categories${subCount}`)
    + button('paydays', '📅', 'Paydays', `The ${ordinal(paydays[0])} and ${ordinal(paydays[1])}`);
  const home = `<button type="button" class="row" role="switch" aria-checked="${!cashOnly}" data-a="cashOnly">${emoji('💳')}<span class="grow"><span class="t wrap">Show credit cards and pay later</span></span><span class="switch" aria-hidden="true"></span></button>`;
  const backup = button('backup', '☁️', 'Save a backup', lastBackup ? `Last saved ${day(lastBackup)}` : 'Not saved yet')
    + button('restore', '📥', 'Restore a backup', 'Replaces what is in the app now');
  const backupNote = '<p class="hint">Your data stays on this phone. If you delete the app icon, it goes too, so keep a backup. Backup files are not locked with a password.</p>';
  return `${subHeader('Settings', 'home', 'Home')}
    <section>${card(general)}</section>
    ${section('Home', card(home))}
    ${section('Backup', card(backup) + backupNote)}
    <input type="file" id="file" accept=".json,application/json" hidden>`;
}

function paydayForm() {
  const [first, second] = state.settings.paydays;
  openForm({
    title: 'Paydays',
    values: { a: first, b: second },
    fields: [
      [dayOfMonth('a', 'First payday'), dayOfMonth('b', 'Second payday')],
      { key: 'n', type: 'html', html: '<p class="hint">In shorter months, a payday on the 30th or 31st moves to the last day.</p>' },
    ],
    check: v => (v.b - v.a < 5 || v.a + 31 - v.b < 5 ? { b: 'Make this later in the month, at least 5 days apart.' } : {}),
    save: v => commit(() => { state.settings.paydays = [v.a, v.b]; }, 'Paydays saved'),
  });
}

// ---------- Backups ----------
// The only way data leaves the phone: a file the user saves where they choose.
async function saveBackup() {
  const copy = { ...state, settings: { ...state.settings, lastBackup: today } };
  const file = new File([JSON.stringify(copy)], `mazely-${today}.json`, { type: 'application/json' });
  const onPhone = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] });
  try {
    if (onPhone) await navigator.share({ files: [file] });
    else download(file);
  } catch (error) {
    if (error.name !== 'AbortError') toast("Couldn't save the backup. Try again.");
    return;
  }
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
  show('Restore this backup?', `<p>It has ${plural(restoring.accounts.length, 'account')} and ${entries} ${entries === 1 ? 'entry' : 'entries'}. It will replace everything in the app now.</p><div class="btns" style="margin-top:18px"><button type="button" class="btn danger" data-a="doRestore">Replace my data</button></div>`);
}
view.addEventListener('change', e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  readBackup(e.target.files[0]);
  e.target.value = '';
});

export const settingsActions = {
  settings: () => go('settings'),
  paydays: paydayForm,
  cashOnly: () => {
    state.settings.cashOnly = !state.settings.cashOnly;
    persist();
    $('[data-a=cashOnly]').setAttribute('aria-checked', !state.settings.cashOnly);
  },
  backup: saveBackup,
  restore: () => $('#file').click(),
  doRestore: () => {
    close();
    commit(() => setState(restoring), 'Backup restored');
  },
};

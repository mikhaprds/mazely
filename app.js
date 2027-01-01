// Starts the app. How the code is laid out:
//   logic.js    the money rules: balances, interest, due dates, budgets (no screen code)
//   csv.js      reads and writes spreadsheets (no screen code)
//   store.js    saves everything on this phone
//   ui/         shared pieces: state, forms, the drawer, icons, formatting
//   screens/    one file for each part of the app
//   sw.js       keeps a copy of the app so it opens without signal
import * as L from './logic.js';
import { load } from './store.js';
import { $, sheet, view } from './ui/dom.js';
import { persist, resetFilters, saving, setState, setToday, state, today, ui, undo } from './ui/state.js';
import { calm, smooth } from './ui/motion.js';
import './ui/mouse-drag.js';
import './ui/swipe-back.js';
import { back, go, render } from './ui/router.js';
import { cancel } from './ui/sheet.js';
import { formActions, nextField, remove } from './ui/form.js';
import { categoryActions } from './ui/category-field.js';
import { iconActions } from './ui/icon-field.js';
import { homeActions } from './screens/home.js';
import { spendingActions } from './screens/spending.js';
import { transactionActions } from './screens/transaction.js';
import { accountActions } from './screens/accounts.js';
import { billsActions } from './screens/bills.js';
import { recurringActions } from './screens/recurring.js';
import { payLaterActions } from './screens/pay-later.js';
import { utangActions } from './screens/utang.js';
import { categoriesActions } from './screens/categories.js';
import { settingsActions } from './screens/settings.js';
import { appearanceActions } from './screens/appearance.js';
import { arrangeActions } from './screens/arrange.js';
import { budgetActions } from './screens/budgets.js';
import { goalActions } from './screens/goals.js';
import { upcomingActions } from './screens/upcoming.js';
import { spreadsheetActions } from './screens/spreadsheet.js';

// ---------- Buttons ----------
// A button says what it does with data-a="name", and which item with data-id.
const actions = {
  tab: d => {
    ui.seenFrom = '';
    // Another tab opens where you left it. Tapping the one you're on goes to the top,
    // then starts it over.
    if (d.id !== ui.tab) {
      // "See all" on Home opened that list, so Summary itself starts at its overview.
      if (d.id === 'spending' && ui.view === 'all') {
        resetFilters();
        Object.assign(ui, { view: 'summary', listFrom: '' });
      }
      return go(d.id, ui.scrolled[d.id]);
    }
    if (scrollY > 4) return scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
    resetFilters();
    if (d.id === 'spending') Object.assign(ui, { view: 'summary', flow: 'out', anchor: today, day: '', seenCat: '' });
    render();
  },
  back,
  close: cancel,
  undo,
  danger: remove,
  nextField,
  ...formActions,
  ...categoryActions,
  ...iconActions,
  ...homeActions,
  ...spendingActions,
  ...transactionActions,
  ...accountActions,
  ...billsActions,
  ...recurringActions,
  ...payLaterActions,
  ...utangActions,
  ...categoriesActions,
  ...settingsActions,
  ...appearanceActions,
  ...arrangeActions,
  ...budgetActions,
  ...goalActions,
  ...upcomingActions,
  ...spreadsheetActions,
};
document.addEventListener('click', e => {
  const button = e.target.closest('[data-a]');
  if (button) smooth(() => actions[button.dataset.a](button.dataset));
});

// ---------- Installed on the Home Screen ----------
// There it should feel like an app, so pinching doesn't zoom it. In a browser tab
// zooming still works.
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
  document.documentElement.classList.add('installed');
  $('meta[name=viewport]').content += ', maximum-scale=1, user-scalable=no';
  const stop = e => e.preventDefault();
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) stop(e); }, { passive: false });
}

// ---------- A new day ----------
// Catches up on interest and bills when the app is opened again on a later day, or when
// it's time for today's interest.
let checked = L.clock();
function wake() {
  const date = L.todayStr(), now = L.clock();
  if (document.hidden || sheet.open) return;
  if (date === today && !L.interestDue(state, today, checked, now)) return;
  checked = now;
  if (date !== today) ui.anchor = date;
  setToday(date);
  L.settle(state, today, L.clock());
  persist();
  render();
}
document.addEventListener('visibilitychange', wake);
sheet.addEventListener('close', wake);
setInterval(wake, 60000);

// ---------- Start ----------
try {
  setState((await load()) || L.freshState());
  L.settle(state, today, L.clock());
  render();
  if (state.accounts.length) persist();
  navigator.storage?.persist?.();
} catch (error) {
  console.error(error);
  view.innerHTML = '<div class="empty"><h3>mazely couldn\'t open your data</h3><p class="muted">Close the app and open it again. If you use Private Browsing, switch to a normal tab.</p></div>';
}

// ---------- Updates ----------
// Looks for a new version whenever the app is opened, and switches to it as soon as
// nothing is being typed.
if ('serviceWorker' in navigator) {
  const worker = navigator.serviceWorker;
  // The first copy saved to the phone is this same version, so only later ones count.
  let hasCopy = !!worker.controller, ready = false;
  const refresh = async () => {
    if (!ready || sheet.open) return;
    await saving.catch(() => {});
    location.reload();
  };
  worker.addEventListener('controllerchange', () => {
    ready = hasCopy;
    hasCopy = true;
    refresh();
  });
  sheet.addEventListener('close', () => setTimeout(refresh, 300));
  worker.register('sw.js').then(registration => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => {}); });
  }).catch(console.error);
}

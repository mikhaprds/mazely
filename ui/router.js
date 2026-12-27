// Draws the current screen and the bottom bar, and moves between screens.
import { $, view } from './dom.js';
import * as L from '../logic.js';
import { state, ui } from './state.js';
import { byId, providerOf } from './lookups.js';
import { move } from './motion.js';
import { solidSvg, svg } from './icons.js';
import { homeScreen } from '../screens/home.js';
import { spendingScreen } from '../screens/spending.js';
import { billsScreen } from '../screens/bills.js';
import { accountScreen, accountsScreen } from '../screens/accounts.js';
import { laterScreen } from '../screens/pay-later.js';
import { settingsScreen } from '../screens/settings.js';
import { categoriesScreen } from '../screens/categories.js';

// Settings is inside Home, and Categories is inside Settings or Spending.
const DEPTH = { account: 1, later: 1, settings: 1, categories: 2 };
// Pages without the bottom bar. The back arrow leaves them.
const NO_NAV = ['settings', 'categories'];
// One account's page, or one pay later account's. They're inside whichever tab they
// were opened from (`ui.from`), and show the one in `ui.id` for as long as it exists.
const OPENED = {
  account: id => byId('accounts', id),
  later: provider => state.plans.some(plan => providerOf(plan) === provider && L.planInfo(state, plan).left),
};

export function render() {
  const screens = {
    home: homeScreen,
    spending: spendingScreen,
    bills: billsScreen,
    accounts: accountsScreen,
    account: accountScreen,
    later: laterScreen,
    settings: settingsScreen,
    categories: categoriesScreen,
  };
  if (OPENED[ui.tab] && !OPENED[ui.tab](ui.id)) ui.tab = ui.from;
  view.innerHTML = screens[ui.tab]();
  const current = OPENED[ui.tab] ? ui.from : DEPTH[ui.tab] ? 'home' : ui.tab;
  const tab = (id, label) => (current === id
    ? `<button data-a="tab" data-id="${id}" aria-current="page">${solidSvg(id)}${label}</button>`
    : `<button data-a="tab" data-id="${id}">${svg(id)}${label}</button>`);
  $('#nav').hidden = NO_NAV.includes(ui.tab);
  $('#nav').innerHTML = `<div>${tab('home', 'Home')}${tab('spending', 'Spending')}<button class="add" data-a="add" aria-label="Add expense, income, or transfer">${svg('plus')}</button>${tab('bills', 'Bills')}${tab('accounts', 'Accounts')}</div>`;
}

// Going deeper slides in from the right, and going back slides in from the left.
let entering;
export function go(tab, y = 0) {
  ui.scrolled[ui.tab] = scrollY;
  const direction = Math.sign((DEPTH[tab] || 0) - (DEPTH[ui.tab] || 0));
  ui.tab = tab;
  render();
  scrollTo(0, y);
  const from = direction ? `translateX(${direction * 28}px)` : 'translateY(8px)';
  move(view, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], 220);
  document.body.classList.add('enter');
  clearTimeout(entering);
  entering = setTimeout(() => document.body.classList.remove('enter'), 600);
}
export function open(tab, id) {
  if (!OPENED[ui.tab]) Object.assign(ui, { from: ui.tab, fromY: scrollY });
  ui.id = id;
  go(tab);
}
export const back = () => go(ui.from, ui.fromY);

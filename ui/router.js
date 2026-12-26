// Draws the current screen and the bottom bar, and moves between screens.
import { $, view } from './dom.js';
import { ui } from './state.js';
import { move } from './motion.js';
import { svg } from './icons.js';
import { homeScreen } from '../screens/home.js';
import { spendingScreen } from '../screens/spending.js';
import { billsScreen } from '../screens/bills.js';
import { accountsScreen } from '../screens/accounts.js';
import { settingsScreen } from '../screens/settings.js';
import { categoriesScreen } from '../screens/categories.js';

// Settings is inside Home, and Categories is inside Settings.
const DEPTH = { settings: 1, categories: 2 };

export function render() {
  const screens = {
    home: homeScreen,
    spending: spendingScreen,
    bills: billsScreen,
    accounts: accountsScreen,
    settings: settingsScreen,
    categories: categoriesScreen,
  };
  view.innerHTML = screens[ui.tab]();
  const current = DEPTH[ui.tab] ? 'home' : ui.tab;
  const tab = (id, label) => `<button data-a="tab" data-id="${id}" ${current === id ? 'aria-current="page"' : ''}>${svg(id)}${label}</button>`;
  $('#nav').innerHTML = `<div>${tab('home', 'Home')}${tab('spending', 'Spending')}<button class="add" data-a="add" aria-label="Add expense, income, or transfer">${svg('plus')}</button>${tab('bills', 'Bills')}${tab('accounts', 'Accounts')}</div>`;
}

// Going deeper slides in from the right, and going back slides in from the left.
let entering;
export function go(tab) {
  const direction = Math.sign((DEPTH[tab] || 0) - (DEPTH[ui.tab] || 0));
  ui.tab = tab;
  render();
  scrollTo(0, 0);
  const from = direction ? `translateX(${direction * 28}px)` : 'translateY(8px)';
  move(view, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], 220);
  document.body.classList.add('enter');
  clearTimeout(entering);
  entering = setTimeout(() => document.body.classList.remove('enter'), 600);
}

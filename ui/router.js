// Draws the current screen and the dock, and moves between screens.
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
import { arrangeScreen } from '../screens/arrange.js';
import { categoriesScreen } from '../screens/categories.js';
import { budgetScreen, budgetsScreen } from '../screens/budgets.js';
import { goalScreen, goalsScreen } from '../screens/goals.js';
import { applyTheme } from './theme.js';

// Settings, Budgets, and Goals are inside Home, Arrange Home is inside Settings, and Categories is inside Settings or Summary.
const DEPTH = { account: 1, later: 1, settings: 1, arrange: 2, categories: 2, budgets: 2, goals: 2, budget: 3, goal: 3 };
// Pages without the dock. The back arrow leaves them.
const NO_NAV = ['settings', 'arrange', 'categories'];
// The page of one account, pay later account, budget, or goal. They're inside whichever tab they
// were opened from (`ui.from`), and show the one in `ui.id` for as long as it exists.
const OPENED = {
  account: id => byId('accounts', id),
  budget: id => byId('budgets', id),
  goal: id => byId('goals', id),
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
    budgets: budgetsScreen,
    budget: budgetScreen,
    goals: goalsScreen,
    goal: goalScreen,
    settings: settingsScreen,
    arrange: arrangeScreen,
    categories: categoriesScreen,
  };
  if (OPENED[ui.tab] && !OPENED[ui.tab](ui.id)) ui.tab = ui.from;
  applyTheme(state.settings.theme);
  view.innerHTML = screens[ui.tab]();
  // Bills: the filter that's on stays in view.
  const kind = view.querySelector('.kinds [aria-pressed=true]'), line = kind?.parentNode;
  if (kind) line.scrollLeft = kind.offsetLeft - line.offsetLeft - (line.clientWidth - kind.offsetWidth) / 2;
  const page = OPENED[ui.tab] ? ui.from : ui.tab, current = DEPTH[page] ? 'home' : page;
  const tab = (id, label) => (current === id
    ? `<button data-a="tab" data-id="${id}" aria-current="page">${solidSvg(id)}${label}</button>`
    : `<button data-a="tab" data-id="${id}">${svg(id)}${label}</button>`);
  $('#nav').hidden = NO_NAV.includes(ui.tab);
  $('#nav').innerHTML = `<button class="add" data-a="add" aria-label="Add expense, income, or transfer">${svg('plus')}</button><div>${tab('home', 'Home')}${tab('spending', 'Summary')}${tab('bills', 'Bills')}${tab('accounts', 'Accounts')}</div>`;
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

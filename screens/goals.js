// Goals: saving up for something, or paying it off. The list is a page of its own, and each
// one has a page.
import * as L from '../logic.js';
import { esc } from '../ui/dom.js';
import { commit, state, today, ui } from '../ui/state.js';
import { open } from '../ui/router.js';
import { day, dueWhen, money } from '../ui/format.js';
import { accounts, byId, isAsset, newest } from '../ui/lookups.js';
import { iconBtn, iconChip, iconOf } from '../ui/icons.js';
import { card, details, doneTag, empty, figure, muted, section, subHeader, track, txRow } from '../ui/parts.js';
import { close } from '../ui/sheet.js';
import { openForm } from '../ui/form.js';
import { transactionForm } from './transaction.js';

const saves = g => g.kind === 'save';
const doneWord = g => (saves(g) ? 'Reached' : 'Fully paid');
export const openGoals = () => state.goals.filter(g => !L.goalInfo(state, g, today).done);

export function goalsScreen() {
  // An empty one has its own button instead.
  const header = subHeader('Goals', ui.pageFrom, ui.pageFrom === 'settings' ? 'Settings' : 'Home', state.goals.length ? iconBtn('plus', 'editGoal', '', 'Add a goal') : '');
  if (!state.goals.length) {
    return header + `<section>${empty('🏁', 'No goals yet', 'Save up for a trip or an emergency fund, or pay something off bit by bit.', '<button class="btn" data-a="editGoal">Add a goal</button>')}</section>`;
  }
  const active = openGoals(), done = state.goals.filter(g => !active.includes(g));
  return header + (active.length ? `<section>${goalCard(active)}</section>` : '') + (done.length ? section('Done', goalCard(done)) : '');
}
export const goalCard = list => card(list.map(goalRow).join(''));
function goalRow(g) {
  const { saved, left, done } = L.goalInfo(state, g, today), percent = Math.max(0, Math.floor(saved / g.target * 100));
  return `<button class="row progress" data-a="goal" data-id="${esc(g.id)}">${iconChip(iconOf(g))}<span class="grow"><span class="t">${esc(g.name)}</span><span class="s num">${money(saved)} of ${money(g.target)}${g.due && !done ? `, <span class="keep">by ${day(g.due)}</span>` : ''}</span></span><span class="amt num ${done ? 'good' : ''}">${done ? doneWord(g) : `${percent}%<small>${money(left)} to go</small>`}</span>${track(percent)}</button>`;
}

export function goalScreen() {
  const g = byId('goals', ui.id), { list, saved, left, done, aMonth } = L.goalInfo(state, g, today), late = g.due && g.due < today && !done;
  const top = figure(money(saved), done ? doneTag(doneWord(g)) : muted(`${saves(g) ? 'saved' : 'paid'} of ${money(g.target)}`), track(saved / g.target * 100));
  const lines = details([
    !done && { label: 'To go', value: money(left) },
    g.due && !done && { label: 'By', value: late ? `${day(g.due)}, past` : dueWhen(g.due), tone: late ? 'bad' : '' },
    aMonth && { label: saves(g) ? 'Set aside each month' : 'Pay each month', value: money(Math.ceil(aMonth / 100) * 100) },
    g.already && { label: 'Started with', value: money(g.already) },
  ]);
  const sorted = [...list].sort(newest);
  return subHeader(esc(g.name), '', 'the last screen', iconBtn('edit', 'editGoal', g.id, 'Edit goal'), 'back')
    + top + (done && !g.already ? '' : lines)
    + (done ? '' : `<button type="button" class="btn wide" data-a="addToGoal" data-id="${esc(g.id)}">${saves(g) ? 'Add money' : 'Add a payment'}</button>`)
    + (sorted.length ? section('Transactions', card(sorted.map(t => txRow(t, { date: true })).join(''))) : '');
}

function goalForm(g) {
  openForm({
    page: true,
    title: g ? 'Edit goal' : 'Add goal',
    values: { icon: '🎯', kind: 'save', ...g },
    focus: g ? null : 'name',
    fields: [
      { group: 'entry', fields: [
        { key: 'icon', type: 'icon', small: true, optional: true },
        { key: 'name', label: 'Name', type: 'text', maxLength: 40, placeholder: 'Emergency fund', hideLabel: true },
        { key: 'target', label: 'Target in pesos', type: 'money', required: true, big: true, placeholder: '0', hideLabel: true },
      ] },
      { key: 'kind', label: 'Type', type: 'seg', options: [['save', 'Save up'], ['spend', 'Pay off']], hideLabel: true },
      [
        { key: 'already', label: 'Already there', type: 'money', placeholder: 'Optional' },
        { key: 'due', label: 'By (optional)', type: 'date', optional: true },
      ],
      { key: 'about', type: 'html', html: '<p class="hint">A goal only keeps count. The money stays in your accounts.</p>' },
    ],
    danger: g && { label: 'Delete goal', run: () => removeGoal(g) },
    save: v => commit(() => {
      const item = g || { id: L.uid() };
      Object.assign(item, { name: v.name, icon: v.icon, target: v.target, kind: v.kind, already: v.already || 0, due: v.due || '' });
      if (!g) state.goals.push(item);
    }, g ? 'Changes saved' : `${v.name} added`),
  });
}
function removeGoal(g) {
  close();
  if (ui.tab === 'goal') ui.tab = ui.from;
  commit(() => {
    state.goals = state.goals.filter(x => x !== g);
    for (const t of state.tx) if (t.goalId === g.id) delete t.goalId;
  }, 'Goal deleted. Its transactions stay.');
}
// Saving is usually moving money to a savings account. With only one account, it's income.
// It starts with the accounts used the last time.
function addToGoal(g) {
  const canMove = accounts(isAsset).length > 1, last = L.goalInfo(state, g, today).list.sort(newest)[0];
  if (last) return transactionForm(null, { type: last.type, name: last.name, accountId: last.accountId, toAccountId: last.toAccountId, categoryId: last.categoryId, goalId: g.id });
  transactionForm(null, { type: !saves(g) ? 'expense' : canMove ? 'transfer' : 'income', name: canMove || !saves(g) ? g.name : '', goalId: g.id });
}

export const goalActions = {
  goal: d => open('goal', d.id),
  editGoal: d => goalForm(d.id && byId('goals', d.id)),
  addToGoal: d => addToGoal(byId('goals', d.id)),
};

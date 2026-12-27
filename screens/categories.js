// Categories and their subcategories. The list is a page opened from Settings
// or Spending.
import { esc } from '../ui/dom.js';
import { commit, state, ui } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { splitIcon, splitNames } from '../ui/format.js';
import { addCategory, byId, mainCats, parentOf, subsOf } from '../ui/lookups.js';
import { catChip, iconBtn, svg } from '../ui/icons.js';
import { openArrow, row, segmented, subHeader, withIcon } from '../ui/parts.js';
import { close, show } from '../ui/sheet.js';
import { openForm } from '../ui/form.js';

const TYPES = [['expense', 'Spending'], ['income', 'Income']];

export function categoriesScreen() {
  const from = ui.catsFrom === 'spending' ? 'Spending' : 'Settings';
  return `${subHeader('Categories', ui.catsFrom, from, iconBtn('plus', 'editCategory', '', 'Add a category'))}
    ${segmented('catType', TYPES, ui.cats)}
    <div class="card" style="margin-top:14px">${mainCats(ui.cats).map(categoryRow).join('')}</div>`;
}
// Tapping a category edits it, and its arrow shows its subcategories. One without any
// has a plus there instead.
function categoryRow(c) {
  const subs = subsOf(c.id), id = esc(c.id), label = `Add a subcategory to ${esc(c.name)}`;
  const main = row({ action: 'editCategory', id: c.id, chip: catChip(c), title: c.name, amount: '' });
  if (!subs.length) return `<div class="cat"><div class="head">${main}<button type="button" class="arrow" data-a="addSub" data-id="${id}" aria-label="${label}">${svg('plus')}</button></div></div>`;
  const pills = subs.map(s => `<button type="button" data-a="editCategory" data-id="${esc(s.id)}">${withIcon(s)}</button>`).join('');
  return `<div class="cat"><div class="head">${main}${openArrow(c, ui.openSubs.includes(c.id))}</div>
    <div class="fold"><div><div class="subs">${pills}<button type="button" data-a="addSub" data-id="${id}" aria-label="${label}">+ New</button></div></div></div></div>`;
}
// Shows what was just added.
const openSubs = c => { ui.openSubs = [...new Set([...ui.openSubs, c.id])]; };

// Adds each name in "🏓 Pickleball, Tennis" under a category.
function addSubs(parent, text, icon = '') {
  for (const [name, ownIcon] of splitNames(text).map(splitIcon)) addCategory(parent.type, name, ownIcon || icon, parent.id);
}
function subcategoryForm(parent) {
  openForm({
    title: `Add to ${parent.name}`,
    values: { parentId: parent.id },
    focus: 'name',
    fields: [
      { key: 'name', label: 'Subcategory name', type: 'text', maxLength: 200, placeholder: 'Pickleball, Tennis', hint: 'To add several, put a comma between them, like 🏓 Pickleball, 🎾 Tennis.' },
      { key: 'icon', type: 'icon', optional: true },
    ],
    check: v => (!splitNames(v.name).length ? { name: 'Enter a name.' } : {}),
    save: v => {
      openSubs(parent);
      commit(() => addSubs(parent, v.name, v.icon), 'Added');
    },
  });
}

function categoryForm(c) {
  const parent = parentOf(c), subs = c ? subsOf(c.id) : [];
  // Transfer fees are logged under "fees", so that one always stays where it is.
  const canMove = c && c.id !== 'fees' && !subs.length;
  const canRemove = c && c.id !== 'fees' && (parent || mainCats(c.type).length > 1);
  const homes = canMove ? mainCats(c.type).filter(x => x !== c) : [];
  const type = { key: 'type', label: 'Type', type: 'seg', options: TYPES };
  const newSubs = { key: 'subs', label: 'Subcategories (optional)', type: 'text', optional: true, maxLength: 200, placeholder: 'Pickleball, Tennis', hint: 'Put a comma between them. You can start each with an emoji.' };
  const inside = { key: 'parentId', label: 'Inside', type: 'select', optional: true, options: [['', 'Nothing, it\'s a main category'], ...homes.map(x => [x.id, x.name])] };
  openForm({
    title: !c ? 'Add category' : parent ? 'Edit subcategory' : 'Edit category',
    values: c || { type: ui.cats },
    focus: c ? null : 'name',
    fields: [
      ...(c ? [] : [type]),
      { key: 'name', label: 'Name', type: 'text', placeholder: 'Hobbies' },
      { key: 'icon', type: 'icon', optional: true },
      ...(c ? [] : [newSubs]),
      ...(homes.length ? [inside] : []),
    ],
    danger: canRemove && { label: parent ? 'Remove subcategory' : 'Remove category', ask: 'Remove?', run: () => removeCategory(c, subs) },
    save: v => commit(() => {
      if (!c) {
        ui.cats = v.type;
        const added = addCategory(v.type, v.name, v.icon);
        openSubs(added);
        addSubs(added, v.subs);
        return;
      }
      Object.assign(c, { name: v.name, icon: v.icon });
      if (!homes.length) return;
      if (v.parentId) c.parentId = v.parentId;
      else delete c.parentId;
    }, c ? 'Changes saved' : `${v.name} added`),
  });
}
function removeCategory(c, subs) {
  const removed = [c, ...subs];
  const using = [...state.recurring, ...state.plans].filter(x => removed.some(r => r.id === x.categoryId));
  if (using.length) {
    const names = using.map(x => x.name).join(', ');
    return show("Can't remove yet", `<p>${esc(c.name)} is still used by ${esc(names)}. Change ${using.length === 1 ? 'its' : 'their'} category first.</p>`);
  }
  close();
  commit(() => { for (const r of removed) r.archived = true; }, `${c.name} removed. Past entries stay.`);
}

export const categoriesActions = {
  categories: d => {
    ui.catsFrom = d.id;
    go('categories');
  },
  catType: d => {
    ui.cats = d.id;
    render();
  },
  editCategory: d => categoryForm(d.id && byId('categories', d.id)),
  addSub: d => subcategoryForm(byId('categories', d.id)),
};

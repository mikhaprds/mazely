// The category picker: a grid that folds into one row once a category is chosen, with
// its subcategories below. Tapping a chosen subcategory again clears it.
// New ones can be added right here, without losing what's typed in the form.
import { $, esc, sheet } from './dom.js';
import { firstSymbol } from './format.js';
import { smooth } from './motion.js';
import { forgetUndo, persist } from './state.js';
import { addCategory, byId, mainCats, parentOf, subsOf } from './lookups.js';
import { catChip, svg } from './icons.js';
import { withIcon } from './parts.js';
import { fieldBox, form, refreshForm, typedValues } from './form.js';

// The small "new category" row: an emoji, a name, and Add.
function adder(id, key, isSub) {
  const label = isSub ? 'Subcategory name' : 'Category name';
  return `<div class="adder" id="${id}" hidden><input class="em" placeholder="🙂" aria-label="Emoji, optional" autocomplete="off"><input class="nm" maxlength="40" placeholder="${label}" aria-label="${label}" autocomplete="off"><button type="button" class="btn sm" data-a="saveCat" data-k="${key}" data-sub="${isSub ? 1 : ''}">Add</button></div>`;
}

export function categoryField(f, value) {
  const current = byId('categories', value), main = parentOf(current) || current;
  const list = mainCats(f.kind);
  if (main?.archived) list.push(main);
  const choice = c => `<label><input type="radio" name="${f.key}" value="${esc(c.id)}" ${c === main ? 'checked' : ''}>${catChip(c)}<span>${esc(c.name)}</span></label>`;
  return `<fieldset class="field pick" data-f="${f.key}"><legend>Category</legend><div class="card">
    <div class="cat-grid" ${main ? 'hidden' : ''}><div class="cats">${list.map(choice).join('')}<button type="button" data-a="openAdder" data-id="add-${f.key}"><span class="chip">${svg('plus')}</span><span>New</span></button></div>${adder('add-' + f.key, f.key)}</div>
    <div class="cat-now" ${main ? '' : 'hidden'}></div></div><p class="err" id="f-${f.key}-e" role="alert"></p></fieldset>`;
}

// Fills in the folded row and the subcategories of the category that's chosen.
export function refreshSubcategories(f) {
  const box = fieldBox(f.key).querySelector('.cat-now'), main = byId('categories', typedValues()[f.key]);
  if (!main || box.dataset.top === main.id) return;
  box.dataset.top = main.id;
  const value = form.values[f.key], current = byId('categories', value), subs = subsOf(main.id);
  if (current?.archived && current.parentId === main.id) subs.push(current);
  const choice = c => `<label><input type="checkbox" name="${f.key}Sub" value="${esc(c.id)}" ${c.id === value ? 'checked' : ''}>${withIcon(c)}</label>`;
  box.innerHTML = `<button type="button" class="row" data-a="openCats" data-id="${f.key}" aria-label="Category: ${esc(main.name)}. Change">${catChip(main)}<span class="grow"><span class="t">${esc(main.name)}</span></span>${svg('down')}</button>
    <div class="cat-subs"><div class="pills" role="group" aria-label="${esc(main.name)} subcategory, optional">${subs.map(choice).join('')}<button type="button" data-a="openAdder" data-id="addsub-${f.key}">+ ${subs.length ? 'New' : 'Add subcategory'}</button></div>${adder('addsub-' + f.key, f.key, true)}</div>`;
}

// Switches between the full grid and the folded row.
function openGrid(key, open) {
  const box = fieldBox(key), grid = box.querySelector('.cat-grid'), row = box.querySelector('.cat-now');
  grid.hidden = !open;
  row.hidden = open;
  const target = open ? grid.querySelector('.cats :checked') : row.querySelector('button');
  target?.focus({ preventScroll: true });
}
function openAdder(id) {
  const box = $('#' + id);
  box.hidden = !box.hidden;
  if (!box.hidden) box.querySelector('.nm').focus();
}
function saveNew(key, isSub) {
  const box = $((isSub ? '#addsub-' : '#add-') + key), nameInput = box.querySelector('.nm'), name = nameInput.value.trim();
  if (!name) return nameInput.focus();
  const f = form.flatFields.find(x => x.key === key), icon = firstSymbol(box.querySelector('.em').value);
  form.values[key] = addCategory(f.kind, name, icon, isSub && typedValues()[key]).id;
  forgetUndo();
  persist();
  fieldBox(key).outerHTML = categoryField(f, form.values[key]);
  refreshForm();
}
// A new category that was typed but not added yet still counts when the form is saved.
export function addPendingCategories() {
  for (const box of sheet.querySelectorAll('.adder:not([hidden])')) {
    const { k, sub } = box.querySelector('button').dataset;
    const waiting = box.isConnected && !box.closest('fieldset').hidden && box.querySelector('.nm').value.trim();
    if (waiting) saveNew(k, sub);
  }
}

export const categoryActions = {
  openCats: d => openGrid(d.id, true),
  openAdder: d => openAdder(d.id),
  saveCat: d => saveNew(d.k, d.sub),
};
// Fold the grid after a tap. The tap reaches the label first, then picks the category.
sheet.addEventListener('click', e => {
  const label = e.target.tagName !== 'INPUT' && e.target.closest('.cats label');
  if (!label) return;
  setTimeout(() => {
    if (label.isConnected) smooth(() => openGrid(label.closest('[data-f]').dataset.f, false));
  });
});
// Enter in the "new category" row adds it instead of saving the whole form.
sheet.addEventListener('keydown', e => {
  const box = e.key === 'Enter' && !e.isComposing && e.target.closest('.adder');
  if (!box || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  box.querySelector('button').click();
});

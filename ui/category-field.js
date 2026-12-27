// The category picker: two rows of categories to swipe through, and a line with the
// chosen one's subcategories. Tapping a chosen subcategory again clears it.
// A field with `drawer` has its picker in a drawer of its own, which the circle beside a
// transaction's name opens.
// New ones can be added right here, without losing what's typed in the form.
import { $, esc, sheet } from './dom.js';
import { firstSymbol, isEmoji, lastSymbol } from './format.js';
import { forgetUndo, persist } from './state.js';
import { addCategory, byId, mainCats, parentOf, subsOf } from './lookups.js';
import { catChip, emojiFor, svg } from './icons.js';
import { closeOver, openOver } from './over-form.js';
import { withIcon } from './parts.js';
import { clearError, fieldBox, form, refreshForm, typedValues } from './form.js';

// The small "new category" row: an emoji, a name, and Add.
function adder(id, key, isSub) {
  const label = isSub ? 'Subcategory name' : 'Category name';
  return `<div class="adder" id="${id}" hidden><input class="em" placeholder="🙂" aria-label="Emoji, optional" autocomplete="off"><input class="nm" maxlength="40" placeholder="${label}" aria-label="${label}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><button type="button" class="btn sm" data-a="saveCat" data-k="${key}" data-sub="${isSub ? 1 : ''}">Add</button></div>`;
}

export function categoryField(f, value) {
  const current = byId('categories', value), main = parentOf(current) || current;
  const list = mainCats(f.kind);
  if (main?.archived) list.push(main);
  const choice = c => `<label><input type="radio" name="${f.key}" value="${esc(c.id)}" ${c === main ? 'checked' : ''}>${catChip(c)}<span>${esc(c.name)}</span></label>`;
  const layout = f.drawer ? 'grid' : list.length > 4 ? '' : 'one', error = f.drawer ? '' : errorLine(f);
  return `<fieldset class="field pick" data-f="${f.key}"><legend class="${f.drawer ? 'vh' : ''}">Category</legend><div class="card">
    <div class="cats ${layout}">${list.map(choice).join('')}<button type="button" data-a="openAdder" data-id="add-${f.key}"><span class="chip">${svg('plus')}</span><span>New</span></button></div>${adder('add-' + f.key, f.key)}
    <div class="cat-subs" hidden></div></div>${error}</fieldset>`;
}
const errorLine = f => `<p class="err" id="f-${f.key}-e" role="alert"></p>`;

// ---------- In a drawer of its own ----------
export const categoryDrawer = fields => `<dialog id="cat-drawer" aria-labelledby="cat-title">
  <div class="sheet-top"><span></span><h2 id="cat-title" tabindex="-1" autofocus>Category</h2><button type="button" class="btn sm" data-a="doneCategories">Done</button></div>
  <div class="body">${fields.map(f => categoryField(f, form.values[f.key] ?? '')).join('')}</div></dialog>`;
// The line in the form that says what's chosen, and what's wrong.
export const categoryLine = fields => `<button type="button" class="picker" data-a="openCategories"><span id="cat-name"></span></button>${fields.map(errorLine).join('')}`;
export function refreshCategoryLine(category) {
  $('#cat-name').textContent = category?.name || 'Category';
  $('#entry-icon').setAttribute('aria-label', category ? `Category: ${category.name}` : 'Choose a category');
}
function closeCategories() {
  // Something typed for a new category but not added is dropped.
  for (const box of sheet.querySelectorAll('#cat-drawer .adder')) {
    box.hidden = true;
    box.querySelectorAll('input').forEach(input => { input.value = ''; });
  }
  closeOver($('#cat-drawer'));
}
// A tap on the dimmed area above it closes it, unless a new category is being typed.
sheet.addEventListener('click', e => {
  const typing = [...sheet.querySelectorAll('.adder:not([hidden]) .nm')].some(input => input.value);
  if (e.target.id === 'cat-drawer' && !typing) closeCategories();
});
// Choosing goes back to the form, unless there are subcategories to choose from first.
sheet.addEventListener('click', e => {
  const input = e.target;
  if (!input.matches('#cat-drawer .pick input[type=radio], #cat-drawer .pick input[type=checkbox]')) return;
  const subs = input.closest('fieldset').querySelector('.cat-subs');
  const again = subs.dataset.top === input.value;
  setTimeout(() => {
    const done = input.type === 'checkbox' ? input.checked : again || !subsOf(input.value).length;
    if (done) closeCategories();
    else subs.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, 120);
});

// Fills in the subcategories of the category that's chosen.
export function refreshSubcategories(f) {
  const box = fieldBox(f.key).querySelector('.cat-subs'), main = byId('categories', typedValues()[f.key]);
  if (!main || box.dataset.top === main.id) return;
  box.dataset.top = main.id;
  box.hidden = false;
  const value = form.values[f.key], current = byId('categories', value), subs = subsOf(main.id);
  if (current?.archived && current.parentId === main.id) subs.push(current);
  const choice = c => `<label><input type="checkbox" name="${f.key}Sub" value="${esc(c.id)}" ${c.id === value ? 'checked' : ''}>${withIcon(c)}</label>`;
  const title = f.drawer ? `<h3>${esc(main.name)}</h3>` : '';
  box.innerHTML = `${title}<div class="pills" role="group" aria-label="${esc(main.name)} subcategory, optional">${subs.map(choice).join('')}<button type="button" data-a="openAdder" data-id="addsub-${f.key}">+ ${subs.length ? 'New' : 'Add subcategory'}</button></div>${adder('addsub-' + f.key, f.key, true)}`;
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
  const { id } = addCategory(f.kind, name, icon, isSub && typedValues()[key]);
  forgetUndo();
  persist();
  chooseCategory(key, id);
}
// Picks a category or subcategory for the field.
export function chooseCategory(key, id) {
  form.values[key] = id;
  fieldBox(key).outerHTML = categoryField(form.flatFields.find(f => f.key === key), id);
  clearError(key);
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
  openAdder: d => openAdder(d.id),
  saveCat: d => {
    saveNew(d.k, d.sub);
    if (sheet.querySelector('.adder:not([hidden])')) return; // it still needs a name
    if ($('#cat-drawer')?.open) return closeCategories();
    const amount = $('#f-amount');
    if (amount && !amount.value) amount.focus();
  },
  openCategories: () => openOver($('#cat-drawer'), closeCategories),
  doneCategories: () => {
    addPendingCategories();
    closeCategories();
  },
};
// The emoji follows the name until you pick one. Picking one moves on to the name.
sheet.addEventListener('input', e => {
  const box = e.target.closest('.adder');
  if (!box || e.isComposing) return;
  const icon = box.querySelector('.em'), name = box.querySelector('.nm');
  if (e.target === name) {
    const guess = emojiFor(name.value);
    icon.placeholder = guess || '🙂';
    icon.classList.toggle('guess', !!guess);
    return;
  }
  const symbol = lastSymbol(icon.value);
  icon.value = isEmoji(symbol) ? symbol : '';
  if (icon.value && !name.value) name.focus();
});
// Enter in the "new category" row adds it instead of saving the whole form.
sheet.addEventListener('keydown', e => {
  const box = e.key === 'Enter' && !e.isComposing && e.target.closest('.adder');
  if (!box || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  box.querySelector('button').click();
});

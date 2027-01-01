// The card at the top when adding or editing a transaction, a bill, pay later, or utang: its icon,
// name, amount, and category. It's the same in all of them, and so are the suggestions that show
// while the name is typed.
import { $, sheet } from './dom.js';
import { byId, isAsset, nameOf } from './lookups.js';
import { catChip, emoji, svg } from './icons.js';
import { reveal } from './sheet.js';
import { accountOptions, form, showChosen } from './form.js';
import { categoryLine, chooseCategory, refreshCategoryLine } from './category-field.js';
import { finishedName, matches, matchList, showMatches } from './category-match.js';

export const nameField = more => ({ key: 'name', label: 'Name (optional)', type: 'text', optional: true, placeholder: 'Name', hideLabel: true, ...more });
// `names` is the name field, or one for each kind. `categories` are chosen in a drawer, so they also
// have to be in the form's own list. `hasCategory` says when there's one to choose.
export const entryCard = (names, { categories = [], hasCategory, amount = { required: true } } = {}) => ({
  group: 'entry',
  fields: [
    ...names,
    ...(categories.length ? [{ key: 'matches', type: 'html', html: matchList }] : []),
    { key: 'amount', label: 'Amount in pesos', type: 'money', big: true, placeholder: '0', hideLabel: true, ...amount },
    ...(categories.length ? [{ key: 'catLine', type: 'html', html: categoryLine(categories), showIf: hasCategory }] : []),
  ],
});
// The icon is the one it will have in lists. Tapping it chooses the category. With a `symbol`,
// there's no category to choose.
export function refreshEntry(category, symbol) {
  const icon = $('#entry-icon');
  icon.disabled = !!symbol;
  if (symbol) icon.innerHTML = emoji(symbol);
  else icon.innerHTML = category ? `${catChip(category)}<span class="pen">${svg('pen')}</span>` : `<span class="chip blank">${svg('plus')}</span>`;
  if ($('#cat-name')) refreshCategoryLine(category);
}

// Cards are on a second line, under the accounts with your own money.
export function paidWithLines(list) {
  const own = list.filter(isAsset), cards = own.length ? list.filter(a => !isAsset(a)) : [];
  return { options: accountOptions(own.length ? own : list), more: cards.length && { label: 'Credit cards', options: accountOptions(cards) } };
}

// Lists things you've added before and categories that match the name, under the card. `only` leaves
// out the other type's categories, where that type can't be chosen.
export function suggest(name, kind, chosen, only) {
  showMatches(matches(name, kind, chosen).filter(m => !only || m.category.type === kind), kind);
  // iPhones drop a scroll that starts during a keystroke.
  setTimeout(reveal, 50);
}
export const hideSuggestions = () => showMatches([]);
// Choosing one from before also fills in the account it was paid with, if the form is `isNew`.
export function useMatch({ id, tx, name }) {
  const past = tx && byId('tx', tx), { type } = byId('categories', id), fields = sheet.querySelector('form').elements;
  const kind = fields.kind || fields.type;
  if (kind) kind.value = type;
  fields.name.value = past ? nameOf(past) : name || finishedName(fields.name.value, id);
  if (past && form.isNew) (type === 'income' && fields.inAccount || fields.accountId).value = past.accountId;
  hideSuggestions();
  chooseCategory(type === 'income' ? 'catIn' : 'cat', id);
  sheet.querySelectorAll('.pills').forEach(showChosen);
  if (!$('#f-amount').value) $('#f-amount').focus();
}
// The list goes away when you move on, but not when it's the list you tapped.
sheet.addEventListener('mousedown', e => { if (e.target.closest('#matches')) e.preventDefault(); });
sheet.addEventListener('focusout', e => {
  const list = $('#matches');
  if (list && !list.contains(e.relatedTarget) && (e.target.id === 'f-name' || list.contains(e.target))) list.hidden = true;
});

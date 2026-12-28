// Suggests what a transaction could be as its name is typed: one of your keywords, something
// added before, or a category with a matching name.
import { keywordMatches, plain } from '../logic.js';
import { $, esc } from './dom.js';
import { state } from './state.js';
import { accOf, byId, nameOf, parentOf } from './lookups.js';
import { appFor, catChip } from './icons.js';

const MOST = 3;
const wordsOf = text => plain(text).split(/[^\p{L}\p{N}+]+/u).filter(Boolean);

// How well a category fits, or 0. The word still being typed counts from its second
// letter. Short words before it, like "to", have to match fully.
function fit(category, text, typed) {
  const name = plain(category.name), words = wordsOf(category.name);
  if (name.startsWith(plain(text).trim())) return 3;
  const app = appFor(text);
  if (app && app === appFor(category.name)) return 2;
  const matches = (word, i) => words.some(w => {
    const typing = i === typed.length - 1 ? 2 : 4;
    return w === word || (word.length >= typing && w.startsWith(word)) || (w.length >= 4 && word.startsWith(w));
  });
  return typed.some(matches) ? 1 : 0;
}

// `kind` is the type being added. Its categories come before the other type's.
function matchingCategories(text, kind, chosen) {
  const typed = wordsOf(text);
  return state.categories
    .filter(c => !c.archived && !parentOf(c)?.archived && c.id !== chosen)
    .map(category => ({ category, score: fit(category, text, typed), same: category.type === kind }))
    .filter(x => x.score)
    .sort((a, b) => b.same - a.same || b.score - a.score)
    .map(({ category }) => ({ category, name: category.name }));
}
// Things typed in before that start the same way, newest first. Bills and fees that
// added themselves don't count.
function matchingPast(text, kind) {
  const typed = plain(text).trim(), found = new Map();
  const newest = [...state.tx].sort((a, b) => (a.date + (a.time || '') < b.date + (b.time || '') ? 1 : -1));
  for (const tx of newest) {
    const name = nameOf(tx), key = plain(name), category = byId('categories', tx.categoryId);
    if (tx.type !== kind || !name || !category || category.archived || tx.recurringId || tx.planId || tx.feeOf) continue;
    if (!key.startsWith(typed) || found.has(key) || accOf(tx.accountId).archived) continue;
    found.set(key, { tx, category, name });
    if (found.size === 2) break;
  }
  return [...found.values()];
}
export function matches(text, kind, chosen) {
  if (wordsOf(text).join('').length < 2) return [];
  const past = matchingPast(text, kind);
  // One you've also added before fills in its account too.
  const keywords = keywordMatches(state.categories, text).sort((a, b) => (b.category.type === kind) - (a.category.type === kind))
    .map(k => past.find(x => x.category.id === k.category.id && plain(x.name) === plain(k.name)) || { category: k.category, name: k.name, keyword: true });
  const names = new Set(), isNew = x => !names.has(plain(x.name)) && names.add(plain(x.name));
  // The same keyword can be in two categories, so those are both kept.
  const first = keywords.filter((x, i) => keywords.findIndex(y => y.category === x.category && plain(y.name) === plain(x.name)) === i);
  for (const x of first) names.add(plain(x.name));
  const asTyped = x => x.category.id === chosen && plain(x.name) === plain(text).trim();
  return [...first, ...past.filter(isNew), ...matchingCategories(text, kind, chosen).filter(isNew)].filter(x => !asTyped(x)).slice(0, MOST);
}

export const matchList = '<div id="matches" role="group" aria-label="Matching categories" hidden></div>';
export function showMatches(list, kind) {
  const typeName = c => (c.type === kind ? '' : c.type === 'income' ? 'Income' : 'Expense');
  const note = ({ tx, keyword, category: c }) => (tx || keyword ? c.name : parentOf(c)?.name || typeName(c));
  const line = m => `<button type="button" class="row" data-a="useMatch" data-id="${esc(m.category.id)}"${m.tx ? ` data-tx="${esc(m.tx.id)}"` : ''}${m.keyword ? ` data-name="${esc(m.name)}"` : ''}>${catChip(m.category)}<span class="grow t">${esc(m.name)}</span><span class="s">${esc(note(m))}</span></button>`;
  $('#matches').innerHTML = list.map(line).join('');
  $('#matches').hidden = !list.length;
}
// "gro" becomes "Groceries". Anything longer or different stays as typed.
export function finishedName(text, id) {
  const { name } = byId('categories', id), typed = plain(text).trim();
  return plain(name).startsWith(typed) ? name : text;
}

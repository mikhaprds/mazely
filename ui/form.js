// Every form in the app is described as a list of fields, then drawn, checked, and
// saved here.
//
// openForm({
//   title, values, fields,
//   page       true for a full page instead of a drawer
//   focus      the field to start typing in
//   onInput    (key, value, set) => …   runs when something is typed or chosen
//   refresh    (typed) => …             runs after every change
//   check      (values) => ({ key: 'What is wrong' })
//   save       (values) => …            runs once everything is fine
//   danger     { label, run }           the red button at the bottom
// })
//
// A field is { key, label, type } and optionally:
//   showIf       (typed) => boolean
//   optional     may be left blank
//   options      [[value, label, icon], …] for seg, pills, and select
//   hint, placeholder, hideLabel, maxLength
//   required     money: must be more than 0
//   zeroOk       money: must be filled in, but 0 is fine
//   negativeOk   money: may be below 0
//   big          money: the large centered amount
//   min, max     whole, decimal: the allowed range. date: the latest day
// Two fields in a list of their own sit side by side.
import * as L from '../logic.js';
import { $, esc, sheet } from './dom.js';
import { money, toInput } from './format.js';
import { glide, smooth } from './motion.js';
import { accName } from './lookups.js';
import { accChip } from './icons.js';
import { close, show } from './sheet.js';
import { addPendingCategories, categoryField, refreshSubcategories } from './category-field.js';
import { iconField, refreshIcon } from './icon-field.js';

export let form = null;
// What's typed in right now, as plain text.
export const typedValues = () => Object.fromEntries(new FormData(sheet.querySelector('form')));
export const fieldBox = key => sheet.querySelector(`[data-f="${key}"]`);

// ---------- Options for account fields ----------
export const accountOptions = list => list.map(a => [a.id, accName(a), accChip(a)]);
// Accounts are pills everywhere, unless there are too many to show at once.
export const accountFieldType = list => (list.length > 6 ? 'select' : 'pills');

// ---------- Drawing ----------
const INPUT_TYPE = {
  text: f => `type="text" maxlength="${f.maxLength || 80}"`,
  money: () => 'type="text" inputmode="decimal"',
  decimal: () => 'type="text" inputmode="decimal"',
  whole: () => 'type="text" inputmode="numeric"',
  time: () => 'type="time"',
  date: f => `type="date" ${f.max ? `max="${f.max}"` : ''}`,
};
const isChosen = (value, option) => String(value) === String(option);
const labelClass = f => (f.hideLabel ? 'vh' : '');

function choices(f, value) {
  const choice = ([id, label, icon]) => `<label><input type="radio" name="${f.key}" value="${esc(id)}" ${isChosen(value, id) ? 'checked' : ''}>${icon || ''}${esc(label)}</label>`;
  return `<fieldset class="field pick" data-f="${f.key}"><legend class="${labelClass(f)}">${f.label}</legend><div class="${f.type}">${f.options.map(choice).join('')}</div>${footer(f)}</fieldset>`;
}
function checklist(f) {
  const line = o => `<label class="row check">${o.chip}<span class="grow"><span class="t">${esc(o.title)}</span><span class="s">${esc(o.note)}</span></span><span class="amt num">${money(o.amount)}</span><input type="checkbox" name="${f.key}:${esc(o.id)}" checked></label>`;
  return `<fieldset class="field" data-f="${f.key}"><legend>${f.label}</legend><div class="card">${f.options.map(line).join('')}</div>${footer(f)}</fieldset>`;
}
function dropdown(f, value) {
  const option = ([id, label]) => `<option value="${esc(id)}" ${isChosen(value, id) ? 'selected' : ''}>${esc(label)}</option>`;
  return `<select id="f-${f.key}" name="${f.key}">${f.options.map(option).join('')}</select>`;
}
function textInput(f, value) {
  const text = f.type === 'money' ? toInput(value) : value;
  const placeholder = f.placeholder ?? (f.type === 'money' ? '0.00' : '');
  return `<input id="f-${f.key}" name="${f.key}" value="${esc(text)}" placeholder="${esc(placeholder)}" autocomplete="off" aria-describedby="f-${f.key}-e" ${INPUT_TYPE[f.type](f)}>`;
}
const footer = f => `${f.hint ? `<p class="hint">${f.hint}</p>` : ''}<p class="err" id="f-${f.key}-e" role="alert"></p>`;

function drawField(f, value) {
  switch (f.type) {
    case 'seg':
    case 'pills': return choices(f, value ?? '');
    case 'checks': return checklist(f);
    case 'category': return categoryField(f, value ?? '');
    case 'icon': return iconField(f, value ?? '');
    case 'html': return `<div class="field" data-f="${f.key}">${f.html}</div>`;
  }
  const input = f.type === 'select' ? dropdown(f, value ?? '') : textInput(f, value);
  const control = f.big ? `<div><label class="money-box"><span aria-hidden="true">₱</span>${input}</label></div>` : input;
  return `<div class="field" data-f="${f.key}"><label for="f-${f.key}" class="${labelClass(f)}">${f.label}</label>${control}${footer(f)}</div>`;
}

export function openForm(description) {
  form = description;
  form.flatFields = form.fields.flat();
  const draw = f => drawField(f, form.values[f.key]);
  const body = form.fields.map(f => (Array.isArray(f) ? `<div class="two">${f.map(draw).join('')}</div>` : draw(f))).join('');
  const danger = form.danger ? `<button type="button" class="btn danger wide" data-a="danger">${form.danger.label}</button>` : '';
  show(form.title, body + danger, { save: 'Save', page: form.page });
  refreshForm();
  if (form.focus) $('#f-' + form.focus)?.focus();
}

// Shows, hides, and updates fields to match what's typed in.
export function refreshForm() {
  const typed = typedValues();
  for (const f of form.flatFields) if (f.showIf) fieldBox(f.key).hidden = !f.showIf(typed);
  for (const f of form.flatFields) if (f.type === 'category') refreshSubcategories(f);
  for (const input of sheet.querySelectorAll('.money-box input')) input.style.width = `${textWidth(input.value)}ch`;
  refreshIcon();
  form.refresh?.(typed);
}
// The big amount is as wide as its digits, so it stays centered next to the peso sign.
function textWidth(text) {
  const width = [...text].reduce((total, c) => total + (/[.,]/.test(c) ? .5 : 1), 0);
  return Math.max(1, width) + .1;
}

// ---------- Checking ----------
// Turns what was typed into the value to save, or says what's wrong with it.
const READERS = {
  checks(f, text, typed) {
    const value = f.options.map(o => o.id).filter(id => typed[`${f.key}:${id}`]);
    return { value, error: value.length ? '' : 'Choose at least one.' };
  },
  money(f, text) {
    const value = text === '' ? null : L.parseMoney(text);
    let error = '';
    if (text !== '' && value === null) error = 'Use numbers only, like 1250.50.';
    else if (value < 0 && !f.negativeOk) error = "This can't be negative.";
    else if (Math.abs(value) > 1e13) error = 'That amount is too large.';
    else if (f.required && !value) error = 'Enter an amount.';
    else if (value === null && f.zeroOk) error = 'Enter an amount. 0 is fine.';
    return { value, error };
  },
  whole: (f, text) => readNumber(f, text, /^\d+$/),
  decimal: (f, text) => readNumber(f, text, /^\d+(\.\d+)?$/),
  date(f, text) {
    let error = '';
    if (!text && !f.optional) error = 'Pick a date.';
    else if (text && f.max && text > f.max) error = "This can't be in the future.";
    return { value: text || null, error };
  },
  text: (f, text) => ({ value: text, error: text || f.optional ? '' : 'Enter a name.' }),
  choice: (f, text) => ({ value: text, error: text || f.optional ? '' : 'Choose one.' }),
};
function readNumber(f, text, pattern) {
  const ok = pattern.test(text) && +text >= f.min && +text <= f.max;
  return { value: +text, error: ok ? '' : `Enter a number from ${f.min} to ${f.max}.` };
}

function submitForm() {
  addPendingCategories();
  const typed = typedValues(), values = {}, errors = {};
  for (const f of form.flatFields) {
    if (f.type === 'html') continue;
    if (f.showIf && !f.showIf(typed)) { values[f.key] = null; continue; }
    const subcategory = f.type === 'category' && typed[f.key + 'Sub'];
    const text = (subcategory || typed[f.key] || '').trim();
    const { value, error } = (READERS[f.type] || READERS.choice)(f, text, typed);
    values[f.key] = value;
    if (error) errors[f.key] = error;
  }
  if (!Object.keys(errors).length) Object.assign(errors, form.check?.(values));
  showErrors(errors);
  if (form.flatFields.some(f => errors[f.key])) return;
  const { save } = form;
  close();
  save(values);
}
function showErrors(errors) {
  for (const f of form.flatFields) {
    const message = $(`#f-${f.key}-e`);
    if (!message) continue;
    message.textContent = errors[f.key] || '';
    $('#f-' + f.key)?.setAttribute('aria-invalid', !!errors[f.key]);
  }
  const first = form.flatFields.find(f => errors[f.key]);
  if (!first) return;
  const box = fieldBox(first.key);
  box.scrollIntoView({ block: 'center' });
  box.querySelector('input,select')?.focus({ preventScroll: true });
}

// ---------- Typing and choosing ----------
sheet.addEventListener('submit', e => {
  e.preventDefault();
  glide(submitForm, 260);
});
sheet.addEventListener('input', e => {
  const { name, value, type } = e.target;
  if (!form || !name) return;
  // Only one of a group can be ticked, and tapping it again clears it.
  if (type === 'checkbox') {
    for (const other of sheet.querySelectorAll(`[name="${name}"]`)) if (other !== e.target) other.checked = false;
  }
  smooth(() => {
    form.onInput?.(name, value, (key, next) => {
      const input = sheet.querySelector('form').elements[key];
      if (input) input.value = next;
    });
    refreshForm();
  });
});
// Return on a transaction's name goes on to the amount instead of saving.
sheet.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || e.target.id !== 'f-name') return;
  const amount = $('#f-amount');
  if (!amount || amount.value) return;
  e.preventDefault();
  amount.focus();
});

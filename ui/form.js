// Every form in the app is described as a list of fields, then drawn, checked, and
// saved here.
//
// openForm({
//   title, values, fields,
//   page       true for a full page instead of a drawer
//   focus      the field to start typing in
//   saveLabel  the button's words, if not 'Save'
//   onInput    (key, value, set) => …   runs when something is typed or chosen
//   refresh    (typed) => …             runs after every change
//   check      (values) => ({ key: 'What is wrong' })
//   save       (values) => …            runs once everything is fine
//   menu       [[icon, action, id, label], …]  more to do, behind three dots. `danger` is in it too
//   danger     { label, ask, run }      the trash can. It asks first: 'Delete?', or `ask`
// })
//
// A field is { key, label, type } and optionally:
//   showIf       (typed) => boolean
//   optional     may be left blank
//   options      [[value, label, icon], …] for seg, pills, and select
//   more         pills: { label, options } for a second line of the same choice
//   hint, placeholder, hideLabel, maxLength
//   required     money: must be more than 0
//   zeroOk       money: must be filled in, but 0 is fine
//   negativeOk   money: may be below 0
//   big          money: the large amount
//   small        icon: just the icon, for an 'entry' group
//   drawer       category: chosen in a drawer of its own, opened by an 'entry' group's circle
//   words        date, time: plain words that open the phone's own picker
//   min, max     whole, decimal: the allowed range. date: the latest day
// A 'color' field is a circle for each color, and one for any other.
// A 'many' field is like pills, but any number of them can be chosen.
// Two fields in a list of their own sit side by side. For other groups, use
// { group: 'entry' or 'when', fields }: a card with an icon, or date and time.
import * as L from '../logic.js';
import { $, esc, sheet } from './dom.js';
import { groupDigits, money, timeText, toInput, weekday } from './format.js';
import { today } from './state.js';
import { glide, move, smooth } from './motion.js';
import { accName } from './lookups.js';
import { accChip, svg, tint } from './icons.js';
import { askFirst, close, show, toggleMenu } from './sheet.js';
import { figure, muted } from './parts.js';
import { addPendingCategories, categoryActions, categoryField, categoryDrawer, refreshSubcategories } from './category-field.js';
import { iconField, refreshIcon } from './icon-field.js';

export let form = null;
// What's typed in right now, as plain text.
export const typedValues = () => Object.fromEntries(new FormData(sheet.querySelector('form')));
export const fieldBox = key => sheet.querySelector(`[data-f="${key}"]`);

// ---------- Options for account fields ----------
export const accountOptions = list => list.map(a => [a.id, accName(a), accChip(a)]);
// What a bill, a pay later account, or a credit card is paid with. Each has a usual one, and every
// payment starts with it but can use another. It's "Pay with" only when paying.
export const USUAL_PAY = 'Usually paid with';
export const payWith = (list, more) => ({ key: 'accountId', label: 'Pay with', type: 'pills', options: accountOptions(list), ...more });
// Changes the usual one.
export function chooseUsual({ list, accountId, save }) {
  openForm({
    title: USUAL_PAY,
    values: { accountId },
    fields: [payWith(list, { label: USUAL_PAY, hideLabel: true, hint: 'You can pick another each time.' })],
    save: v => save(v.accountId),
  });
}

// An amount that's known already, like a subscription's or a card's bill, is shown and not asked for.
// Only "Change amount" opens the field. `amountPaid` is the one to save.
export const knownAmount = amount => [
  { key: 'known', type: 'html', showIf: v => v.other !== 'yes', html: `${figure(money(amount), muted('You paid'), '<div><button type="button" class="link" data-a="otherAmount">Change amount</button></div>')}<input type="hidden" name="other">` },
  { key: 'amount', label: 'Amount paid', type: 'money', required: true, big: true, showIf: v => v.other === 'yes' },
];
export const amountPaid = (v, known) => v.amount ?? known;
export const formActions = {
  menu: () => toggleMenu(),
  otherAmount: () => {
    sheet.querySelector('[name=other]').value = 'yes';
    refreshForm();
    $('#f-amount').select();
  },
};

// ---------- Drawing ----------
const INPUT_TYPE = {
  // Autocorrect would change names like "mcdo" and "utang".
  text: f => `type="text" maxlength="${f.maxLength || 80}" autocorrect="off" spellcheck="false"`,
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
  const line = options => `<div class="${f.type}">${options.map(choice).join('')}</div>`;
  const more = f.more ? `<p class="more">${f.more.label}</p>${line(f.more.options)}` : '';
  return `<fieldset class="field pick" data-f="${f.key}"><legend class="${labelClass(f)}">${f.label}</legend>${line(f.options)}${more}${footer(f)}</fieldset>`;
}
// Side by side they go around the rainbow. The last one opens the phone's own color picker.
const RAINBOW = ['red', 'orange', 'peach', 'yellow', 'lime', 'green', 'aqua', 'teal', 'sky', 'blue', 'navy', 'violet', 'lilac', 'pink', 'plum', 'brown', 'gray'];
function colors(f, value) {
  const own = value?.startsWith('#') ? value : '';
  const radio = (color, label) => `<input type="radio" name="${f.key}" value="${esc(color)}" aria-label="${label}" ${color === value ? 'checked' : ''}>`;
  const choice = color => `<label ${tint(color)}>${radio(color, color[0].toUpperCase() + color.slice(1))}</label>`;
  const custom = `<label class="custom" ${tint(own)}>${radio(own || '#7a5cff', 'Your own color')}<input type="color" value="${own || '#7a5cff'}" aria-label="Pick your own color"></label>`;
  return `<fieldset class="field pick" data-f="${f.key}"><legend>${f.label}</legend><div class="card colors">${RAINBOW.map(choice).join('')}${custom}</div>${footer(f)}</fieldset>`;
}
function checklist(f) {
  const line = o => `<label class="row check">${o.chip}<span class="grow"><span class="t">${esc(o.title)}</span><span class="s">${esc(o.note)}</span></span><span class="amt num">${money(o.amount)}</span><input type="checkbox" name="${f.key}:${esc(o.id)}" checked></label>`;
  return `<fieldset class="field" data-f="${f.key}"><legend>${f.label}</legend><div class="card">${f.options.map(line).join('')}</div>${footer(f)}</fieldset>`;
}
function many(f, value) {
  const choice = ([id, label, icon]) => `<label><input type="checkbox" name="${f.key}:${esc(id)}" value="yes" ${value.includes(id) ? 'checked' : ''}>${icon || ''}${esc(label)}</label>`;
  return `<fieldset class="field pick" data-f="${f.key}"><legend class="${labelClass(f)}">${f.label}</legend><div class="pills wrap">${f.options.map(choice).join('')}</div>${footer(f)}</fieldset>`;
}
function dropdown(f, value) {
  const option = ([id, label]) => `<option value="${esc(id)}" ${isChosen(value, id) ? 'selected' : ''}>${esc(label)}</option>`;
  return `<select id="f-${f.key}" name="${f.key}">${f.options.map(option).join('')}</select>`;
}
function textInput(f, value) {
  const text = f.type === 'money' ? groupDigits(toInput(value)) : value;
  const placeholder = f.placeholder ?? (f.type === 'money' ? '0.00' : '');
  return `<input id="f-${f.key}" name="${f.key}" value="${esc(text)}" placeholder="${esc(placeholder)}" autocomplete="off" aria-describedby="f-${f.key}-e" ${INPUT_TYPE[f.type](f)}>`;
}
// The phone's own date or time picker, see-through, on top of plain words like "Today".
function picker(f, value) {
  return `<div class="field" data-f="${f.key}"><label class="picker">${f.type === 'date' ? `<i class="chip">${svg('bills')}</i>` : ''}<span></span>${textInput(f, value).replace('<input', `<input aria-label="${f.label}"`)}</label>${footer(f)}</div>`;
}
function pickerText(f, value) {
  if (f.type === 'time') return value ? timeText(value) : 'Time';
  return !value ? f.label : value === today ? 'Today' : value === L.addDays(today, -1) ? 'Yesterday' : weekday(value);
}
const footer = f => `${f.hint ? `<p class="hint">${f.hint}</p>` : ''}<p class="err" id="f-${f.key}-e" role="alert"></p>`;

function drawField(f, value) {
  switch (f.type) {
    case 'seg':
    case 'pills': return choices(f, value ?? '');
    case 'color': return colors(f, value);
    case 'checks': return checklist(f);
    case 'many': return many(f, value || []);
    case 'category': return categoryField(f, value ?? '');
    case 'icon': return iconField(f, value ?? '');
    case 'switch': return `<div class="field" data-f="${f.key}"><label class="card row"><span class="grow"><span class="t">${f.label}</span></span><input type="checkbox" role="switch" id="f-${f.key}" name="${f.key}" value="yes" ${value === 'yes' ? 'checked' : ''}><span class="switch"></span></label></div>`;
    case 'html': return `<div class="field" data-f="${f.key}">${f.html}</div>`;
  }
  if (f.words) return picker(f, value ?? '');
  const input = f.type === 'select' ? dropdown(f, value ?? '') : textInput(f, value);
  const control = f.big ? `<div><label class="money-box"><span aria-hidden="true">₱</span>${input}</label></div>` : input;
  return `<div class="field" data-f="${f.key}"><label for="f-${f.key}" class="${labelClass(f)}">${f.label}</label>${control}${footer(f)}</div>`;
}

const flat = f => (Array.isArray(f) ? f : f.fields || []).flatMap(flat).concat(Array.isArray(f) || f.fields ? [] : f);
// Draws a field, or a group with everything in it.
function draw(f) {
  if (f.drawer) return '';
  if (Array.isArray(f)) return `<div class="two">${f.map(draw).join('')}</div>`;
  if (!f.fields) return drawField(f, form.values[f.key]);
  if (f.group !== 'entry') return `<div class="${f.group}">${f.fields.map(draw).join('')}</div>`;
  const [first, ...rest] = f.fields, hasIcon = first.type === 'icon';
  const icon = hasIcon ? draw(first) : '<button type="button" id="entry-icon" data-a="openCategories"></button>';
  return `<div class="card entry">${icon}<div>${(hasIcon ? rest : f.fields).map(draw).join('')}</div></div>`;
}

export function openForm(description) {
  form = description;
  form.flatFields = form.fields.flatMap(flat);
  const body = form.fields.map(draw).join(''), inDrawer = form.flatFields.filter(f => f.drawer);
  show(form.title, body + (inDrawer.length ? categoryDrawer(inDrawer) : ''), { save: form.saveLabel || 'Save', remove: form.danger?.label, menu: form.menu, page: form.page });
  refreshForm();
  if (form.focus) $('#f-' + form.focus)?.focus();
}

// Shows, hides, and updates fields to match what's typed in.
export function refreshForm() {
  const typed = typedValues();
  for (const f of form.flatFields) {
    const box = fieldBox(f.key), shown = !f.showIf || f.showIf(typed);
    box.hidden = !shown;
    if (f.type === 'category') refreshSubcategories(f);
    if (f.words) box.querySelector('.picker span').textContent = pickerText(f, typed[f.key]);
    // The first time a line of choices shows, the chosen one is brought into view.
    if (shown && !box.dataset.seen) {
      box.dataset.seen = 1;
      box.querySelectorAll('.pills, .cats').forEach(showChosen);
    }
  }
  for (const input of sheet.querySelectorAll('.money-box input')) input.style.width = `${textWidth(input.value)}ch`;
  refreshIcon();
  form.refresh?.(typedValues()); // again, because the subcategories may have just been filled in
  refreshNext();
}
export function showChosen(line) {
  const chosen = line.querySelector(':checked')?.closest('label');
  if (!chosen) return;
  const left = chosen.offsetLeft - line.offsetLeft;
  if (left < line.scrollLeft || left + chosen.offsetWidth > line.scrollLeft + line.clientWidth) line.scrollLeft = left - (line.clientWidth - chosen.offsetWidth) / 2;
}
// The big amount is as wide as its digits, so it stays next to the peso sign.
function textWidth(text) {
  const width = [...text].reduce((total, c) => total + (/[.,]/.test(c) ? .5 : 1), 0);
  return Math.max(1, width) + .1;
}

// The trash can.
export function remove() {
  if (askFirst($('.sheet-top [data-a=danger]'), form.danger.ask || 'Delete?')) form.danger.run();
}

// ---------- Checking ----------
// Turns what was typed into the value to save, or says what's wrong with it.
const READERS = {
  checks(f, text, typed) {
    const value = f.options.map(o => o.id).filter(id => typed[`${f.key}:${id}`]);
    return { value, error: value.length ? '' : 'Choose at least one.' };
  },
  many(f, text, typed) {
    const value = f.options.map(([id]) => id).filter(id => typed[`${f.key}:${id}`]);
    return { value, error: value.length || f.optional ? '' : 'Choose at least one.' };
  },
  money(f, text) {
    const value = text === '' ? null : L.parseMoney(text);
    let error = '';
    if (text !== '' && value === null) error = 'Use numbers only, like 1,250.50.';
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
  time: (f, text) => ({ value: text, error: text || f.optional ? '' : 'Pick a time.' }),
  text: (f, text) => ({ value: text, error: text || f.optional ? '' : 'Enter a name.' }),
  category: (f, text) => ({ value: text, error: text || f.optional ? '' : 'Choose a category.' }),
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
  const box = first.drawer ? $('.entry') : fieldBox(first.key);
  box.scrollIntoView({ block: 'center' });
  // A small shake, like a wrong passcode, so it's clear that it wasn't saved.
  move(box, [0, -6, 5, -3, 2, 0].map(x => ({ transform: `translateX(${x}px)` })), 300, { easing: 'ease-out' });
  if (!first.drawer) box.querySelector('input,select')?.focus({ preventScroll: true });
}

// A message goes away as soon as you start fixing what it's about.
export function clearError(key) {
  const message = $(`#f-${key}-e`);
  if (!message?.textContent) return;
  message.textContent = '';
  $('#f-' + key)?.removeAttribute('aria-invalid');
}

// ---------- Typing and choosing ----------
// Adds the commas in an amount, and keeps the cursor after the same digit.
function addCommas(input) {
  const { value, selectionStart } = input, next = groupDigits(value);
  if (next === value) return;
  const before = value.slice(0, selectionStart).replace(/,/g, '').length;
  let at = 0;
  for (let n = 0; n < before; at++) if (next[at] !== ',') n++;
  input.value = next;
  input.setSelectionRange(at, at);
}
sheet.addEventListener('submit', e => {
  e.preventDefault();
  glide(submitForm, 260);
});
// Puts a color in the last circle.
function ownColor(label, color) {
  const [radio, input] = label.querySelectorAll('input');
  radio.value = input.value = color;
  label.style.setProperty('--tint', color);
  return radio;
}
// A color of your own is chosen as soon as you pick it.
sheet.addEventListener('input', e => {
  if (e.target.type !== 'color') return;
  const radio = ownColor(e.target.parentElement, e.target.value);
  radio.checked = true;
  radio.dispatchEvent(new Event('input', { bubbles: true }));
});
sheet.addEventListener('input', e => {
  const { name, type } = e.target;
  if (!form || !name) return;
  if (form.flatFields.some(f => f.key === name && f.type === 'money')) addCommas(e.target);
  const { value } = e.target;
  clearError(name.split(':')[0]);
  // Only one of a group can be ticked, and tapping it again clears it.
  if (type === 'checkbox') {
    for (const other of sheet.querySelectorAll(`[name="${name}"]`)) if (other !== e.target) other.checked = false;
  }
  smooth(() => {
    form.onInput?.(name, value, (key, next) => {
      const input = sheet.querySelector('form').elements[key];
      if (input?.type === 'checkbox') input.checked = input.value === next;
      else if (input) {
        if (next.startsWith?.('#')) ownColor(sheet.querySelector(`[data-f="${key}"] .custom`), next);
        input.value = next;
      }
      clearError(key);
    });
    refreshForm();
  });
});

// ---------- Going to the next field ----------
// While typing, the save button is Next until every field that's needed has something in it.
// Optional ones are skipped. The number pad has no Return, so this is the way on from there.
// Return does the same. A category that's needed comes last, in its own drawer.
const textFields = () => [...sheet.querySelectorAll('input[type=text][name]')].filter(input => !input.closest('[hidden]'));
const isNeeded = ({ name }) => {
  const f = form.flatFields.find(x => x.key === name);
  return f.type === 'money' ? f.required || f.zeroOk : !f.optional;
};
// The first one further down, or else the first one above.
function nextEmpty(input) {
  const list = textFields(), at = list.indexOf(input);
  return [...list.slice(at + 1), ...list.slice(0, at)].find(x => !x.value.trim() && isNeeded(x));
}
function noCategory() {
  const typed = typedValues();
  return form.flatFields.some(f => f.drawer && f.showIf?.(typed) !== false && !typed[f.key]);
}
const hasNext = input => !!nextEmpty(input) || noCategory();
function refreshNext() {
  const list = textFields(), button = sheet.querySelector('.next');
  for (const input of list) input.enterKeyHint = hasNext(input) ? 'next' : 'done';
  if (button) button.hidden = !list.includes(document.activeElement) || !hasNext(document.activeElement);
}
export function nextField() {
  const next = nextEmpty(document.activeElement);
  if (next) next.focus();
  else categoryActions.openCategories();
}
sheet.addEventListener('focusin', refreshNext);
// Tapping Next keeps the keyboard up.
sheet.addEventListener('mousedown', e => { if (e.target.closest('.next')) e.preventDefault(); });
sheet.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || !textFields().includes(e.target)) return;
  if (!hasNext(e.target)) return;
  e.preventDefault();
  nextField();
});

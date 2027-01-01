// Turning amounts, dates, and typed text into what's shown.
import * as L from '../logic.js';
import { state, today } from './state.js';

// ---------- Money (amounts are whole centavos) ----------
const withCents = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });
export function money(centavos, showPlus) {
  const amount = Math.abs(centavos), format = amount % 100 ? withCents : whole;
  const sign = centavos < 0 ? '−' : showPlus ? '+' : '';
  return `${sign}₱${format.format(amount / 100)}`;
}
// Money that came in has a plus and is green. What was spent has a minus and is red. Nothing has neither.
export const signed = centavos => (centavos ? `<b class="${centavos > 0 ? 'good' : 'bad'}">${money(centavos, true)}</b>` : `<b>${money(0)}</b>`);
// For what's in an account or owed on a card, which the eye button on Home hides.
export const balanceMoney = (centavos, showPlus) => (state.settings.hide ? '₱••••' : money(centavos, showPlus));
// For tight spaces: exact under ₱1,000, like ₱280.50, then ₱1.2k, ₱12.3k, ₱123k, ₱1.2M.
export function shortMoney(centavos) {
  if (centavos >= 1e8) return `₱${+(centavos / 1e8).toFixed(1)}M`;
  if (centavos >= 1e7) return `₱${whole.format(centavos / 1e5)}k`;
  if (centavos >= 1e5) return `₱${+(centavos / 1e5).toFixed(1)}k`;
  return money(centavos);
}
// How an amount looks inside a form field.
export function toInput(centavos) {
  if (centavos == null) return '';
  return centavos % 100 ? (centavos / 100).toFixed(2) : String(centavos / 100);
}

// "1250.5" → "1,250.5", for amounts being typed. Anything else stays as it is.
export function groupDigits(text) {
  const [, sign, whole, rest] = /^(-?)([\d,]*)(\.\d*)?$/.exec(text) || [];
  if (whole === undefined) return text;
  return sign + whole.replace(/,/g, '').replace(/\B(?=(\d{3})+$)/g, ',') + (rest || '');
}

// ---------- Dates ('YYYY-MM-DD') and times ('HH:MM') ----------
const asDate = date => new Date(date + 'T00:00:00Z');
const dateFormat = options => {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return date => format.format(asDate(date));
};
const monthDay = dateFormat({ month: 'short', day: 'numeric' });
const monthDayYear = dateFormat({ month: 'short', day: 'numeric', year: 'numeric' });
export const weekday = dateFormat({ weekday: 'short', month: 'short', day: 'numeric' });
export const monthYear = dateFormat({ month: 'long', year: 'numeric' });
export const shortMonthYear = dateFormat({ month: 'short', year: 'numeric' });
export const shortMonth = dateFormat({ month: 'short' });
// The year is only shown when it isn't obvious.
export const day = date => (Math.abs(L.diffDays(today, date)) < 180 ? monthDay : monthDayYear)(date);
export function when(date) {
  const days = L.diffDays(today, date);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days < 0) return `${-days} days ago`;
  return days <= 14 ? `in ${days} days` : day(date);
}
export function dueWhen(date) {
  const days = L.diffDays(today, date);
  return when(date) + (days > 1 && days <= 14 ? `, ${day(date)}` : '');
}
// 15:38 or 3:38 PM, the way the phone shows it.
export const timeText = time => new Date(`2000-01-01T${time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// "3 days overdue" or "Due Jan 2" for lists. A bill's own page adds the date it was due.
export const isLate = date => date < today;
export const overdue = date => `${plural(L.diffDays(date, today), 'day')} overdue`;
export const dueFull = date => (isLate(date) ? `Due ${day(date)}, ${overdue(date)}` : `Due ${dueWhen(date)}`);

// ---------- Words ----------
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// "Pickleball, Tennis" → ['Pickleball', 'Tennis']
export const splitNames = text => [...new Set(text.split(',').map(x => x.trim()).filter(Boolean))];

const symbols = text => [...new Intl.Segmenter().segment(text.trim())].map(x => x.segment);
export const firstSymbol = text => symbols(text)[0] || '';
export const isEmoji = symbol => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(symbol);
export const lastSymbol = text => symbols(text).at(-1) || '';
// "🏓 Pickleball" → ['Pickleball', '🏓']
export function splitIcon(name) {
  const first = firstSymbol(name), rest = name.slice(first.length).trim();
  return /\p{Extended_Pictographic}/u.test(first) && rest ? [rest, first] : [name, ''];
}

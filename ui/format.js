// Turning amounts, dates, and typed text into what's shown.
import * as L from '../logic.js';
import { state, today } from './state.js';

// ---------- Money (amounts are whole centavos) ----------
const withCents = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });
export function money(centavos, showPlus) {
  if (state.settings.hide) return '₱••••';
  const amount = Math.abs(centavos), format = amount % 100 ? withCents : whole;
  const sign = centavos < 0 ? '−' : showPlus ? '+' : '';
  return `${sign}₱${format.format(amount / 100)}`;
}
// For tight spaces: ₱950, ₱1.2k, ₱12k, ₱1.2M.
export function shortMoney(centavos) {
  if (state.settings.hide) return '•••';
  if (centavos >= 1e8) return `₱${(centavos / 1e8).toFixed(1)}M`;
  if (centavos >= 1e6) return `₱${whole.format(centavos / 1e5)}k`;
  if (centavos >= 1e5) return `₱${(centavos / 1e5).toFixed(1)}k`;
  return '₱' + whole.format(centavos / 100);
}
// How an amount looks inside a form field.
export function toInput(centavos) {
  if (centavos == null) return '';
  return centavos % 100 ? (centavos / 100).toFixed(2) : String(centavos / 100);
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
export function timeText(tx) {
  const time = L.timeOf(tx);
  if (!time) return time;
  const hour = +time.slice(0, 2);
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? 'AM' : 'PM'}`;
}

// ---------- Words ----------
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}
// "Pickleball, Tennis" → ['Pickleball', 'Tennis']
export const splitNames = text => [...new Set(text.split(',').map(x => x.trim()).filter(Boolean))];

const symbols = text => [...new Intl.Segmenter().segment(text.trim())].map(x => x.segment);
export const firstSymbol = text => symbols(text)[0] || '';
export const lastSymbol = text => symbols(text).at(-1) || '';
// "🏓 Pickleball" → ['Pickleball', '🏓']
export function splitIcon(name) {
  const first = firstSymbol(name), rest = name.slice(first.length).trim();
  return /\p{Extended_Pictographic}/u.test(first) && rest ? [rest, first] : [name, ''];
}

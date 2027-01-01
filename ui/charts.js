// Charts: a line over time, a month's spending as a calendar, and a ring of slices.
import * as L from '../logic.js';
import { esc } from './dom.js';
import { money, monthYear, shortMoney, weekday } from './format.js';
import { colorValue, tint } from './icons.js';
import { today } from './state.js';

// ---------- A line over time ----------
// `points` are { at, value, label, amount }: `at` is how far along it is, from 0 to 1, and the
// last two are what's shown when a finger or mouse is on it. `pace` is the amount an even
// spending line would reach at the end. `about` describes the chart for screen readers.
export function lineChart({ points, pace = 0, zero = false, ends, about }) {
  const values = points.map(p => p.value), most = Math.max(...values, pace), least = zero ? Math.min(0, ...values) : Math.min(...values);
  const room = (most - least || Math.abs(most) || 1) * .08, top = most + room, bottom = zero ? least : least - room;
  const x = p => (p.at * 100).toFixed(2), y = value => ((top - value) / (top - bottom) * 100).toFixed(2);
  const line = points.map(p => `${x(p)},${y(p.value)}`).join(' '), last = points.at(-1);
  const data = points.map(p => ({ x: +x(p), y: +y(p.value), t: p.label, a: p.amount }));
  return `<figure class="plot" role="img" aria-label="${esc(about)}">
    <div class="area" data-points="${esc(JSON.stringify(data))}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line class="base" x1="0" x2="100" y1="${zero ? y(0) : 100}" y2="${zero ? y(0) : 100}"/>
        ${pace ? `<line class="pace" x1="0" y1="${y(0)}" x2="100" y2="${y(pace)}"/>` : ''}
        <polyline points="${line}"/>
      </svg>
      <i class="dot" style="left:${x(last)}%;top:${y(last.value)}%"></i>
      <i class="cross" hidden></i><span class="tip num" hidden></span>
    </div>
    <figcaption>${ends.map(text => `<span>${text}</span>`).join('')}</figcaption></figure>`;
}
// Shows the nearest point's amount under the finger or mouse. After a tap it stays, until something
// else is touched or the page scrolls.
function point(e) {
  const area = e.target.closest?.('.plot .area');
  for (const other of document.querySelectorAll('.plot .area.on')) if (other !== area) leave(other);
  if (!area) return;
  const box = area.getBoundingClientRect(), at = (e.clientX - box.left) / box.width * 100;
  const near = JSON.parse(area.dataset.points).reduce((a, b) => (Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a));
  const dot = area.querySelector('.dot'), cross = area.querySelector('.cross'), tip = area.querySelector('.tip');
  dot.dataset.home ??= dot.style.cssText;
  area.classList.add('on');
  cross.hidden = tip.hidden = false;
  Object.assign(dot.style, { left: `${near.x}%`, top: `${near.y}%` });
  cross.style.left = `${near.x}%`;
  tip.innerHTML = `<b>${esc(near.a)}</b> ${esc(near.t)}`;
  // It's over the chart, or in it if that would be off the screen.
  tip.classList.toggle('inside', box.top < tip.offsetHeight + 8);
  const half = tip.offsetWidth / 2, left = near.x / 100 * box.width;
  tip.style.left = `${Math.max(half, Math.min(box.width - half, left))}px`;
}
function leave(area) {
  area.classList.remove('on');
  area.querySelector('.cross').hidden = area.querySelector('.tip').hidden = true;
  const dot = area.querySelector('.dot');
  if (dot.dataset.home) dot.style.cssText = dot.dataset.home;
}
document.addEventListener('pointermove', point, { passive: true });
document.addEventListener('pointerdown', point, { passive: true });
// A finger that started scrolling.
document.addEventListener('pointercancel', () => document.querySelectorAll('.plot .area.on').forEach(leave));

// ---------- A month as a calendar ----------
// Darker days had more spending than the others, or more coming in. Tapping one chooses it.
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export function calendar(month, byDay, chosen, incoming) {
  const amounts = Object.values(byDay).sort((a, b) => a - b), first = new Date(month.start + 'T00:00:00Z').getUTCDay();
  const level = amount => 1 + Math.min(3, Math.floor(amounts.indexOf(amount) / amounts.length * 4));
  const cells = [];
  for (let date = month.start; date <= month.end; date = L.addDays(date, 1)) {
    const amount = byDay[date], number = `<span>${+date.slice(8)}</span>`, now = date === today ? ' aria-current="date"' : '';
    if (date > today) cells.push(`<div class="ahead">${number}</div>`);
    else cells.push(`<button type="button" class="${amount ? `l${level(amount)}` : ''}" data-a="seeDay" data-id="${date}"${now} aria-pressed="${date === chosen}" aria-label="${weekday(date)}: ${money(amount || 0)} ${incoming ? 'came in' : 'spent'}">${number}${amount ? `<small class="num">${shortMoney(amount).slice(1)}</small>` : ''}</button>`);
  }
  return `<div class="calendar" role="group" aria-label="${incoming ? 'Money in' : 'Spending'} by day in ${monthYear(month.start)}">${WEEK.map(d => `<b aria-hidden="true">${d}</b>`).join('')}${'<i></i>'.repeat(first)}${cells.join('')}</div>`;
}

// ---------- A ring of slices ----------
// `slices` are { share, chip, color, attrs, off }, from most to least, and share adds up to 1. The
// ones that are `off` are faded. Big ones have their icon on the edge, if there's room. Tiny ones
// are joined at the end.
const SIZE = 240, OUTER = 96, HOLE = 48, APART = 44;
const at = (turn, radius) => [SIZE / 2 + radius * Math.sin(turn * 2 * Math.PI), SIZE / 2 - radius * Math.cos(turn * 2 * Math.PI)];
const spot = (turn, radius) => at(turn, radius).map(n => n.toFixed(2)).join(' ');
// A slice can't start and end at the same spot, so one that's everything is two whole circles.
const circle = radius => `M${spot(0, radius)}A${radius} ${radius} 0 1 1 ${spot(.5, radius)}A${radius} ${radius} 0 1 1 ${spot(0, radius)}Z`;
export function donut(slices) {
  const list = L.joinTiny(slices);
  if (!list.length) return '';
  const placed = [];
  let start = 0;
  const parts = list.map(({ share, chip, color, attrs = '', off }) => {
    const end = start + share, large = share > .5 ? 1 : 0, whole = share > .9995, middle = whole ? 0 : start + share / 2;
    const shape = whole ? circle(OUTER) + circle(HOLE) : `M${spot(start, OUTER)}A${OUTER} ${OUTER} 0 ${large} 1 ${spot(end, OUTER)}L${spot(end, HOLE)}A${HOLE} ${HOLE} 0 ${large} 0 ${spot(start, HOLE)}Z`;
    const slice = `<path ${off ? 'class="off" ' : ''}${attrs} ${tint(color)} fill-rule="evenodd" d="${shape}"/>`;
    start = end;
    const [x, y] = at(middle, OUTER);
    const fits = chip && share >= .05 && placed.every(p => Math.hypot(p[0] - x, p[1] - y) >= APART);
    if (fits) placed.push([x, y]);
    return { slice, badge: fits ? `<span class="on-slice${off ? ' off' : ''}" ${attrs} style="--tint:${colorValue(color)};left:${(x / SIZE * 100).toFixed(2)}%;top:${(y / SIZE * 100).toFixed(2)}%">${chip}</span>` : '' };
  });
  // Hidden from screen readers, as the list under it says the same.
  return `<div class="donut" aria-hidden="true"><svg viewBox="0 0 ${SIZE} ${SIZE}">${parts.map(p => p.slice).join('')}</svg>${parts.map(p => p.badge).join('')}</div>`;
}

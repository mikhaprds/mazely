// Draws the screen again after a change, and shows what changed: a row that's gone lets the ones
// under it move up, a new one eases in, and amounts that are different slide into place. The page
// is already drawn when this starts, so nothing waits for it.
import { view } from './dom.js';
import { calm, GLIDE, move } from './motion.js';
import { render } from './router.js';
import { ui } from './state.js';

const MS = 320;
const AMOUNTS = '.lead .total, .tile .sum, .figures b, .flow b, .dayhead .num, .card > .row > .amt, .card > .and-icon > .row > .amt';
const onScreen = box => box.bottom > 0 && box.top < innerHeight;

// Each part that can move, by a name that stays the same when it's drawn again. Two with the same
// name are told apart by their order.
function parts() {
  const seen = {}, found = new Map();
  const add = (name, element, more) => {
    seen[name] = (seen[name] || 0) + 1;
    found.set(`${name} ${seen[name]}`, { element, box: element.getBoundingClientRect(), ...more });
  };
  for (const block of view.querySelectorAll('.sec, .dayhead, .card:not(.card .card), .btn.wide')) {
    if (!block.matches('.card')) {
      add(block.className + (block.querySelector('h2, span') || block).textContent, block);
      continue;
    }
    const rows = [...block.children].map(line => [line, line.matches('.row') ? line : line.querySelector('.row')]).filter(([, row]) => row?.dataset.id);
    if (!rows.length) add(block.className + (block.dataset.id || ''), block);
    for (const [line, row] of rows) add(`${row.dataset.a} ${row.dataset.id}`, line, { card: block, cardBox: block.getBoundingClientRect() });
  }
  return found;
}
function amounts() {
  const seen = {};
  return new Map([...view.querySelectorAll(AMOUNTS)].map(element => {
    const row = element.closest('.row'), day = element.closest('.dayhead');
    const name = row ? `${row.dataset.a} ${row.dataset.id}` : day ? day.firstElementChild.textContent : element.className + element.tagName;
    seen[name] = (seen[name] || 0) + 1;
    return [`${name} ${seen[name]}`, { element, text: element.textContent }];
  }));
}
const bars = () => [...view.querySelectorAll('.track i')];

// Which card is which: the one from before that most of its rows were in.
function sameCards(before, after) {
  const votes = new Map(), same = new Map(), taken = new Set();
  for (const [name, { card, cardBox }] of after) {
    const was = before.get(name);
    if (!card || !was?.card) continue;
    if (!votes.has(card)) votes.set(card, new Map());
    const vote = votes.get(card).get(was.card) || { card, from: was.card, was: was.cardBox, now: cardBox, rows: 0 };
    vote.rows++;
    votes.get(card).set(was.card, vote);
  }
  const all = [...votes.values()].flatMap(choices => [...choices.values()]).sort((a, b) => b.rows - a.rows);
  for (const vote of all) {
    if (same.has(vote.card) || taken.has(vote.from)) continue;
    same.set(vote.card, vote);
    taken.add(vote.from);
  }
  return same;
}

// `delay` is for when a drawer is still closing over the page.
export function redraw(delay = 0) {
  if (calm.matches) return render();
  const { tab } = ui, before = parts(), amountsBefore = amounts(), barsBefore = bars().map(bar => bar.style.width);
  render();
  if (ui.tab !== tab) return;
  const options = { delay, fill: 'backwards', easing: GLIDE };

  // A card grows or shrinks to its new height, which also carries everything under it.
  let after = parts();
  const same = sameCards(before, after);
  for (const [card, { was, now }] of same) {
    if (Math.abs(was.height - now.height) > 1 && (onScreen(was) || onScreen(now))) {
      move(card, [{ height: `${was.height}px` }, { height: `${now.height}px` }], MS, options);
    }
  }
  // Then whatever still isn't where it was glides there. Rows are measured from their card.
  after = parts();
  const top = ({ box, cardBox }) => box.top - (cardBox?.top || 0), moved = new Set();
  const glideFrom = (element, distance) => {
    if (Math.abs(distance) > 1) move(element, [{ transform: `translateY(${distance}px)` }, { transform: 'none' }], MS, options);
  };
  for (const [name, now] of after) {
    let was = before.get(name);
    if (!onScreen(now.box) && !(was && onScreen(was.box))) continue;
    // One that went to another card, like a late bill that's paid, is new there.
    if (now.card && same.get(now.card)?.from !== was?.card) was = null;
    if (!was) {
      move(now.element, [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], MS, options);
      continue;
    }
    glideFrom(now.element, top(was) - top(now));
    if (now.card && !moved.has(now.card)) {
      moved.add(now.card);
      glideFrom(now.card, was.cardBox.top - now.cardBox.top);
    }
  }
  for (const [name, { element, text }] of amounts()) {
    const was = amountsBefore.get(name);
    if (was && was.text !== text) move(element, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 240, options);
  }
  const barsNow = bars();
  if (barsNow.length === barsBefore.length) barsNow.forEach((bar, i) => {
    if (bar.style.width !== barsBefore[i]) move(bar, [{ width: barsBefore[i] }, { width: bar.style.width }], 400, options);
  });
}

// What comes in from the side it's on: the next month from the right, the one before from the left.
// 0 only fades it in.
export function comeIn(selector, side = 0) {
  for (const part of view.querySelectorAll(selector)) {
    move(part, [{ opacity: 0, transform: side ? `translateX(${side * 24}px)` : 'none' }, { opacity: 1, transform: 'none' }], 220);
  }
}

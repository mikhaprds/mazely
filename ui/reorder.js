// Lists that can be put in another order: hold a row's grip and drag it up or down, or use the
// arrow keys on it. A list is any element with `data-reorder`, and its rows have `data-id`.
import { ignoreClick } from './mouse-drag.js';
import { move } from './motion.js';

const EDGE = 72; // this close to the top or bottom of the screen, the page scrolls along
const saves = {};
// `save` gets the ids in their new order.
export const onReorder = (name, save) => { saves[name] = save; };

let drag = null;
const atY = e => e.clientY + scrollY;
const saveOrder = list => saves[list.dataset.reorder]([...list.children].map(row => row.dataset.id));

// The other row moves past the held one, which stays under the finger.
function pass(row, other, up) {
  const by = row.offsetHeight * (up ? -1 : 1);
  if (up) row.after(other);
  else row.before(other);
  move(other, [{ transform: `translateY(${by}px)` }, { transform: 'none' }], 200);
}
function place() {
  const { row } = drag;
  let by = drag.y - drag.from;
  for (let next = row.nextElementSibling; next && by > next.offsetHeight / 2; next = row.nextElementSibling) {
    pass(row, next, false);
    drag.from += next.offsetHeight;
    by = drag.y - drag.from;
  }
  for (let before = row.previousElementSibling; before && -by > before.offsetHeight / 2; before = row.previousElementSibling) {
    pass(row, before, true);
    drag.from -= before.offsetHeight;
    by = drag.y - drag.from;
  }
  // It gives a little at the ends of the list.
  if ((by > 0 && !row.nextElementSibling) || (by < 0 && !row.previousElementSibling)) by *= .2;
  drag.by = by;
  row.style.transform = `translateY(${by}px)`;
}
function scrollAlong() {
  if (!drag) return;
  const { clientY } = drag.at, step = clientY < EDGE ? -6 : clientY > innerHeight - EDGE ? 6 : 0, before = scrollY;
  if (step) scrollBy(0, step);
  if (scrollY !== before) {
    drag.y += scrollY - before;
    place();
  }
  requestAnimationFrame(scrollAlong);
}

document.addEventListener('pointerdown', e => {
  const grip = e.target.closest?.('.grip');
  if (!grip || drag || e.button) return;
  const list = grip.closest('[data-reorder]'), row = [...list.children].find(x => x.contains(grip));
  drag = { list, row, id: e.pointerId, from: atY(e), y: atY(e), at: e, by: 0, order: [...list.children] };
  row.classList.add('held');
  requestAnimationFrame(scrollAlong);
});
document.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  Object.assign(drag, { y: atY(e), at: e });
  place();
});
function drop(e) {
  if (drag?.id !== e.pointerId) return;
  const { list, row, by, order } = drag;
  drag = null;
  row.style.transform = '';
  row.classList.remove('held');
  move(row, [{ transform: `translateY(${by}px)` }, { transform: 'none' }], 200);
  if (e.type === 'pointerup') ignoreClick();
  if (order.some((x, i) => x !== list.children[i])) saveOrder(list);
}
document.addEventListener('pointerup', drop);
document.addEventListener('pointercancel', drop);

document.addEventListener('keydown', e => {
  const up = e.key === 'ArrowUp', grip = e.target.closest?.('.grip');
  if (!grip || (!up && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const list = grip.closest('[data-reorder]'), row = [...list.children].find(x => x.contains(grip));
  const other = up ? row.previousElementSibling : row.nextElementSibling;
  if (!other) return;
  pass(row, other, up);
  saveOrder(list);
});

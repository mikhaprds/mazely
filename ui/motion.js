// Small animations. Short on purpose, and off when the phone is set to Reduce Motion.
import { sheet } from './dom.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const EASE = 'cubic-bezier(.2, .8, .2, 1)';
export const GLIDE = 'cubic-bezier(.32, .72, 0, 1)';

export function move(el, frames, ms = 200, options) {
  if (calm.matches || !el?.animate) return null;
  return el.animate(frames, { duration: ms, easing: EASE, ...options });
}

// Everything that moves or resizes the drawer goes through here: the change is made
// at once, then the drawer glides from where it was on screen to where it belongs.
const topDrawer = () => sheet.querySelector('dialog[open]:not([data-leaving])') || sheet;
export function glide(change, ms = 320) {
  const box = topDrawer(), before = box.open ? box.getBoundingClientRect().top : null;
  change();
  if (before === null || !box.open || box !== topDrawer()) return;
  const distance = before - box.offsetTop;
  if (Math.abs(distance) > 1) {
    move(box, [{ transform: `translateY(${distance}px)` }, { transform: 'none' }], ms, { easing: GLIDE });
  }
}

// ---------- Switches like Expense | Income ----------
// The white part slides from the old choice to the new one. Where it was is noted
// when a finger lands on the switch.
let slideFrom = null;
const chosen = seg => seg?.querySelector('[aria-pressed=true], label:has(:checked)');
const switchName = choice => choice.dataset.a || choice.querySelector('input').name;
document.addEventListener('pointerdown', e => {
  const choice = chosen(e.target.closest('.seg'));
  slideFrom = choice && { left: choice.getBoundingClientRect().left, name: switchName(choice) };
}, true);

// Runs a change, then eases the drawer to its new height and slides the switch.
export function smooth(change) {
  glide(change, 260);
  if (!slideFrom) return;
  const choice = [...document.querySelectorAll('.seg')].map(chosen).find(x => x && switchName(x) === slideFrom.name);
  const distance = choice ? slideFrom.left - choice.getBoundingClientRect().left : 0;
  if (Math.abs(distance) <= 2) return;
  slideFrom = null;
  const frames = [{ transform: `translateX(${distance}px)` }, { transform: 'none' }];
  move(choice, frames, 220, { pseudoElement: '::before' });
}

// iPhones only show the pressed look of a button when something listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

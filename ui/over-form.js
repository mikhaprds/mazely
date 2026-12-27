// What slides in over a form to choose something for it: a page for an icon, a drawer
// for a category. The form stays as it was. A page moves it aside a little meanwhile.
import { sheet } from './dom.js';
import { GLIDE, move } from './motion.js';

const isPage = box => box.classList.contains('page');

// `leave` is for the Escape key, and for swiping a drawer down.
export function openOver(box, leave = () => closeOver(box)) {
  // Coming back returns to what was selected, and a field would bring up the keyboard.
  document.activeElement?.blur();
  box.showModal();
  box.scrollTop = 0;
  box.oncancel = e => {
    if (e.target !== box) return;
    e.preventDefault();
    leave();
  };
  if (isPage(box)) move(sheet, [{ transform: 'none' }, { transform: 'translateX(-24%)' }], 300, { easing: GLIDE });
}
// `isGone` is for when a swipe already moved it away.
export function closeOver(box, isGone = false) {
  if (!box?.open || box.dataset.leaving) return;
  const from = box.style.transform || 'none', to = isPage(box) ? 'translateX(100%)' : 'translateY(100%)';
  const slide = isGone ? null : move(box, [{ transform: from }, { transform: to }], 220, { fill: 'forwards' });
  box.style.transform = '';
  if (!slide) return box.close();
  box.dataset.leaving = 1;
  const other = isPage(box)
    ? move(sheet, [{ transform: 'translateX(-24%)' }, { transform: 'none' }], 220)
    : move(box, [{ opacity: 1 }, { opacity: 0 }], 220, { pseudoElement: '::backdrop', fill: 'forwards' });
  slide.onfinish = () => {
    delete box.dataset.leaving;
    box.close();
    slide.cancel();
    other.cancel();
  };
}

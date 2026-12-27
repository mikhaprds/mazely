// Lets a mouse drag things the way a finger does: a line of choices sideways, and the
// page or drawer up and down. Phones scroll by themselves, so touches are left alone.
const LINES = '.pills, .cats';
const NOT_HERE = 'input:not([type=radio], [type=checkbox]), select, textarea, .grip';
let drag = null;

addEventListener('pointerdown', e => {
  drag = null;
  if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest(NOT_HERE)) return;
  const page = e.target.closest('dialog') || document.scrollingElement;
  drag = { x: e.clientX, y: e.clientY, line: e.target.closest(LINES), page, moving: null };
});
addEventListener('pointermove', e => {
  if (!drag) return;
  if (!e.buttons) return stop();
  const across = e.clientX - drag.x, down = e.clientY - drag.y;
  if (!drag.moving) {
    // A small wobble during a click isn't a drag.
    if (Math.hypot(across, down) < 6) return;
    const sideways = drag.line && Math.abs(across) > Math.abs(down);
    drag.moving = sideways ? drag.line : drag.page;
    document.documentElement.classList.add('dragging');
  }
  if (drag.moving === drag.line) drag.line.scrollLeft -= across;
  else drag.page.scrollTop -= down;
  drag.x = e.clientX;
  drag.y = e.clientY;
});
function stop() {
  const moved = drag?.moving;
  drag = null;
  document.documentElement.classList.remove('dragging');
  if (moved) ignoreClick();
}
// Letting go would also count as a click on whatever is under the mouse.
export function ignoreClick() {
  // Clicks made by the app itself, like going back, still count.
  const ignore = e => { if (e.isTrusted) { e.preventDefault(); e.stopPropagation(); } };
  addEventListener('click', ignore, true);
  setTimeout(() => removeEventListener('click', ignore, true));
}
addEventListener('pointerup', stop);
addEventListener('pointercancel', stop);
// Pictures would otherwise be picked up instead.
addEventListener('dragstart', e => e.preventDefault());

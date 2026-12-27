// Swiping in from the left edge goes back, like in other iPhone apps. It follows the
// finger, and does what the back button (or Cancel) on that screen does.
import { $, iconPage, sheet, view } from './dom.js';
import { closeIcons } from './icon-field.js';
import { calm, GLIDE, move } from './motion.js';
import { close, unsaved } from './sheet.js';
import { ui } from './state.js';

const EDGE = 26;
let swipe = null;

// What the swipe moves, and what going back means there.
function target() {
  if (iconPage.open) return { box: iconPage, run: () => closeIcons(true) };
  if (sheet.open) {
    if (!sheet.classList.contains('page') || sheet.querySelector('dialog[open]')) return null;
    const cancel = sheet.querySelector('.sheet-top [data-a=close]');
    return { box: sheet, stays: unsaved(), run: () => (unsaved() ? cancel.click() : close(true)) };
  }
  const button = view.querySelector('.top.sub .lead-in button')
    || (ui.tab === 'spending' && ui.view === 'all' && ui.listFrom === 'spending' && view.querySelector('[data-a=view][data-id=summary]'))
    || (ui.tab === 'spending' && ui.view === 'all' && ui.listFrom === 'home' && $('#nav [data-id=home]'));
  return button && { box: view, run: () => button.click() };
}

document.addEventListener('touchstart', e => {
  const touch = e.touches[0];
  swipe = null;
  if (e.touches.length !== 1 || touch.clientX > EDGE) return;
  const found = target();
  if (found) swipe = { ...found, x: touch.clientX, y: touch.clientY, across: 0, moving: false, speed: 0, lastX: touch.clientX, lastTime: e.timeStamp };
}, { passive: true, capture: true });

document.addEventListener('touchmove', e => {
  if (!swipe) return;
  const { clientX, clientY } = e.touches[0], across = clientX - swipe.x, down = clientY - swipe.y;
  if (!swipe.moving) {
    if (Math.hypot(across, down) < 6) return;
    if (across <= Math.abs(down)) { swipe = null; return; }
    swipe.moving = true;
  }
  if (e.cancelable) e.preventDefault();
  e.stopPropagation();
  swipe.speed = (clientX - swipe.lastX) / Math.max(1, e.timeStamp - swipe.lastTime);
  Object.assign(swipe, { lastX: clientX, lastTime: e.timeStamp });
  // With something unsaved it only gives a little, then asks.
  swipe.across = Math.max(0, swipe.stays ? across * .25 : across);
  swipe.box.style.transform = `translateX(${swipe.across}px)`;
}, { passive: false, capture: true });

function release(e) {
  const done = swipe;
  swipe = null;
  if (!done?.moving) return;
  const { box, across, stays, run } = done, from = `translateX(${across}px)`;
  const enough = across > (stays ? 20 : innerWidth / 3) || (done.speed > .4 && across > 24);
  const goesBack = e.type === 'touchend' && enough;
  const reset = () => { box.style.transform = ''; };
  if (goesBack && !stays && !calm.matches) {
    const slide = move(box, [{ transform: from }, { transform: `translateX(${innerWidth}px)` }], 160, { fill: 'forwards' });
    slide.onfinish = () => { reset(); run(); slide.cancel(); };
    return;
  }
  reset();
  if (goesBack && !stays) return run();
  move(box, [{ transform: from }, { transform: 'none' }], 260, { easing: GLIDE });
  if (goesBack) run();
}
document.addEventListener('touchend', release, true);
document.addEventListener('touchcancel', release, true);

// Swiping to the right goes back, like in other iPhone apps. It follows the finger, and does
// what the back button (or Cancel) on that screen does.
import { $, iconPage, sheet, view } from './dom.js';
import { closeIcons } from './icon-field.js';
import { calm, GLIDE, move } from './motion.js';
import { close, unsaved } from './sheet.js';
import { ignoreClick } from './mouse-drag.js';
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
    || view.querySelector('[data-a=closeCat]')
    || view.querySelector('.finding [data-a=search]')
    || (ui.tab === 'spending' && ui.view === 'all' && ui.listFrom === 'home' && $('#nav [data-id=home]'))
    || (ui.seenFrom === 'home' && ui.tab === 'accounts' && $('#nav [data-id=home]'));
  return button && { box: view, run: () => button.click() };
}

// ---------- The swipe ----------
// It can start anywhere, except on something that moves sideways itself. Right at the
// edge it always goes back.
const slidesItself = from => !!from.closest('input:not([type=radio], [type=checkbox]), select, textarea, .plot')
  || [...document.querySelectorAll('.pills, .cats')].some(line => line.contains(from) && line.scrollWidth > line.clientWidth + 1);

function start({ clientX, clientY }, e) {
  swipe = null;
  if (e.target.closest('.grip')) return;
  const atEdge = clientX <= EDGE;
  if (!atEdge && slidesItself(e.target)) return;
  const found = target();
  if (found) swipe = { ...found, atEdge, x: clientX, y: clientY, across: 0, moving: false, speed: 0, lastX: clientX, lastTime: e.timeStamp };
}
function follow({ clientX, clientY }, e) {
  if (!swipe) return;
  const across = clientX - swipe.x, down = Math.abs(clientY - swipe.y);
  if (!swipe.moving) {
    if (Math.hypot(across, down) < 6) return;
    // Away from the edge it has to be clearly sideways, so scrolling isn't mistaken for it.
    if (across <= down * (swipe.atEdge ? 1 : 1.7) || !e.cancelable) { swipe = null; return; }
    swipe.moving = true;
  }
  if (e.cancelable) e.preventDefault();
  e.stopPropagation();
  swipe.speed = (clientX - swipe.lastX) / Math.max(1, e.timeStamp - swipe.lastTime);
  Object.assign(swipe, { lastX: clientX, lastTime: e.timeStamp });
  // With something unsaved it only gives a little, then asks.
  swipe.across = Math.max(0, swipe.stays ? across * .25 : across);
  swipe.box.style.transform = `translateX(${swipe.across}px)`;
}
function release(e) {
  const done = swipe;
  swipe = null;
  if (!done?.moving) return;
  const { box, across, stays, run } = done, from = `translateX(${across}px)`;
  const enough = across > (stays ? 20 : innerWidth / 3) || (done.speed > .4 && across > 24);
  const goesBack = !e.type.endsWith('cancel') && enough;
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

document.addEventListener('touchstart', e => {
  if (e.touches.length === 1) start(e.touches[0], e);
  else release(new Event('touchcancel'));
}, { passive: true, capture: true });
document.addEventListener('touchmove', e => follow(e.touches[0], e), { passive: false, capture: true });
document.addEventListener('touchend', release, true);
document.addEventListener('touchcancel', release, true);

// The same with a mouse, for trying the app on a computer.
document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) start(e, e); }, true);
document.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !swipe) return;
  if (!e.buttons) return release(new Event('pointercancel'));
  follow(e, e);
}, true);
document.addEventListener('pointerup', e => {
  if (e.pointerType !== 'mouse') return;
  if (swipe?.moving) ignoreClick();
  release(e);
}, true);

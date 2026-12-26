// What opens on top of the app: a drawer for quick things, or a full page (`page`)
// for adding and editing a transaction. Both are the same <dialog>.
import { $, esc, sheet } from './dom.js';
import { calm, glide, GLIDE, move } from './motion.js';
import { iconBtn } from './icons.js';

const isPage = () => sheet.classList.contains('page');
let typed = false; // something was typed, so a swipe shouldn't throw it away
let pageY = 0; // how far the app behind was scrolled

// ---------- Open and close ----------
// `save` is the label of the save button. `edit` is the [action, id] of the pencil.
export function show(title, body, { save, edit, page = false } = {}) {
  const replaces = sheet.open && $('#sheet-title')?.textContent !== title;
  const left = save ? '<button type="button" class="link" data-a="close">Cancel</button>' : iconBtn('x', 'close', '', 'Close');
  const right = save ? `<button class="btn sm">${save}</button>` : edit ? iconBtn('edit', ...edit, 'Edit') : '<span></span>';
  sheet.innerHTML = `<form novalidate>
    <div class="sheet-top">${left}<h2 id="sheet-title" tabindex="-1" autofocus>${esc(title)}</h2>${right}</div>
    <div class="body">${body}</div>
  </form>`;
  sheet.classList.toggle('page', page);
  typed = false;
  if (!sheet.open) {
    pageY = scrollY;
    sheet.showModal();
  }
  sheet.scrollTop = 0;
  if (replaces) move(sheet.querySelector('.body'), [{ opacity: 0 }, { opacity: 1 }], 180);
}

// Closes at once, so whatever comes next isn't held up, while what was in the
// drawer slides away in a stand-in.
export function close() {
  if (!sheet.open) return;
  const box = sheet.getBoundingClientRect(), scrolled = sheet.scrollTop, page = isPage();
  const form = sheet.firstElementChild;
  const draggedAway = Math.min(1, Math.max(0, box.top - sheet.offsetTop) / box.height);
  sheet.close();
  sheet.style.cssText = '';
  sheet.classList.remove('typing', 'page');
  if (calm.matches || !form) return;

  const backdrop = document.createElement('div'), panel = document.createElement('div');
  backdrop.className = page ? 'leaving page' : 'leaving';
  backdrop.inert = true;
  backdrop.setAttribute('aria-hidden', 'true');
  panel.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px;height:${box.height}px`;
  panel.append(form);
  backdrop.append(panel);
  document.body.append(backdrop);
  panel.scrollTop = scrolled;

  const dim = .55 * (1 - draggedAway);
  move(backdrop, [{ backgroundColor: `rgb(0 0 0 / ${dim})` }, { backgroundColor: 'rgb(0 0 0 / 0)' }], 200, { fill: 'forwards' });
  move(panel, [{ transform: 'none' }, { transform: `translateY(${innerHeight - box.top}px)` }], 200, { easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  setTimeout(() => backdrop.remove(), 200);
}
// The Escape key.
sheet.addEventListener('cancel', e => {
  if (e.target !== sheet) return;
  e.preventDefault();
  close();
});
// A tap on the dimmed area beside a drawer. A page has nothing beside it.
sheet.addEventListener('click', e => { if (e.target === sheet && !isPage()) close(); });

// ---------- Making room for the keyboard ----------
// An iPhone keyboard covers the page instead of making it smaller, so the drawer is
// fitted into what's left above it. The full height has to come from the page:
// innerHeight shrinks partway through on iPhones.
const screen = window.visualViewport;
const fullHeight = () => document.documentElement.clientHeight;
const zoomed = () => screen.scale >= 1.01;
const keyboardUp = () => screen && !zoomed() && fullHeight() - screen.height > 80;

function fit() {
  if (!sheet.open) return;
  const up = keyboardUp();
  const below = up ? `${Math.max(0, Math.round(fullHeight() - screen.height - screen.offsetTop))}px` : '';
  const tallest = up ? `${Math.round(screen.height) - (isPage() ? 0 : 12)}px` : '';
  if (sheet.style.marginBottom === below && sheet.style.maxHeight === tallest) return;
  const scrolled = sheet.scrollTop;
  glide(() => {
    sheet.style.marginBottom = below;
    sheet.style.maxHeight = tallest;
    sheet.classList.toggle('typing', up);
  });
  if (up) return reveal();
  // iPhones keep the old scroll position when the drawer grows back, which can leave it
  // scrolled past its end. Moving it by a pixel first makes the correction stick.
  const target = Math.max(0, Math.min(scrolled, sheet.scrollHeight - sheet.clientHeight));
  sheet.scrollTop = target ? target - 1 : 1;
  sheet.scrollTop = target;
  if (scrolled - target > 1) {
    const frames = [{ transform: `translateY(${target - scrolled}px)` }, { transform: 'none' }];
    move(sheet.querySelector('.body'), frames, 320, { easing: GLIDE });
  }
}
screen?.addEventListener('resize', fit);
screen?.addEventListener('scroll', () => {
  // If the phone still pushes the page up, put it back.
  if (sheet.open && screen.offsetTop > 1 && !zoomed()) scrollTo(0, pageY);
  fit();
});

// Brings the field being typed in into view, inside the drawer only.
function reveal() {
  const input = document.activeElement;
  if (!sheet.contains(input) || !input.matches('input, select')) return;
  const field = (input.closest('.adder, .field') || input).getBoundingClientRect();
  const box = sheet.getBoundingClientRect();
  const hiddenAbove = box.top + sheet.querySelector('.sheet-top').offsetHeight + 4 - field.top;
  const hiddenBelow = field.bottom - (box.bottom - 12);
  const distance = hiddenAbove > 0 ? -hiddenAbove : hiddenBelow > 0 ? Math.min(hiddenBelow, -hiddenAbove) : 0;
  if (Math.abs(distance) > 1) sheet.scrollBy({ top: distance, behavior: calm.matches ? 'auto' : 'smooth' });
}

// iPhones shove the whole page up to show a field that's about to be covered. They
// don't for one that's out of sight at that moment, and reveal() does it better.
const OPENS_KEYBOARD = 'input:not([type=radio], [type=checkbox], [type=file], [type=date], [type=time])';
sheet.addEventListener('focusin', e => {
  const input = e.target;
  if (!input.matches(OPENS_KEYBOARD)) return;
  // A copy sits on top meanwhile, so the field doesn't blink.
  const copy = input.cloneNode();
  for (const name of ['id', 'name', 'autofocus', 'data-k']) copy.removeAttribute(name);
  copy.tabIndex = -1;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.cssText = `position: absolute; margin: 0; pointer-events: none; left: ${input.offsetLeft}px; top: ${input.offsetTop}px; width: ${input.offsetWidth}px; height: ${input.offsetHeight}px`;
  input.style.opacity = 0;
  input.after(copy);
  setTimeout(() => {
    copy.remove();
    input.style.opacity = '';
    if (keyboardUp()) reveal();
  }, 60);
});
sheet.addEventListener('input', () => { typed = true; });

// ---------- Swipe down to close ----------
// Works from anywhere once the drawer is scrolled to its top. If something has been
// typed it only gives a little, so nothing is lost by accident. Pages don't swipe.
let drag = null;
sheet.addEventListener('touchstart', e => {
  const touch = e.touches[0];
  drag = e.touches.length !== 1 ? null : {
    x: touch.clientX,
    y: touch.clientY,
    onHeader: !!e.target.closest('.sheet-top'),
    outside: e.target === sheet && !isPage(),
    moving: false,
    distance: 0,
    speed: 0, // pixels per millisecond
    lastY: 0,
    lastTime: 0,
  };
}, { passive: true });

sheet.addEventListener('touchmove', e => {
  if (!drag || !e.cancelable) return;
  const { clientX, clientY } = e.touches[0], down = clientY - drag.y, across = clientX - drag.x;
  if (!drag.moving) {
    // Keeps the app behind still when there's nothing in the drawer left to scroll.
    const atEnd = sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 1;
    if (drag.outside || (down < 0 && atEnd)) return e.preventDefault();
    const canDrag = down >= 6 && Math.abs(across) <= down && (drag.onHeader || sheet.scrollTop <= 0);
    if (!canDrag) return;
    if (isPage()) return e.preventDefault();
    Object.assign(drag, { moving: true, y: clientY - 1, lastY: clientY - 1, lastTime: e.timeStamp - 16 });
  }
  e.preventDefault();
  const speedNow = (clientY - drag.lastY) / Math.max(1, e.timeStamp - drag.lastTime);
  drag.speed = drag.speed * .3 + speedNow * .7;
  drag.lastY = clientY;
  drag.lastTime = e.timeStamp;
  const pulled = Math.max(0, clientY - drag.y);
  drag.distance = typed ? 40 * (1 - Math.exp(-pulled / 120)) : pulled;
  sheet.style.transform = `translateY(${drag.distance}px)`;
}, { passive: false });

function release(e) {
  const done = drag;
  drag = null;
  if (!done?.moving) return;
  const flicked = done.speed > .4 && done.distance > 24 && e.timeStamp - done.lastTime < 80;
  const farEnough = done.distance > Math.min(160, sheet.offsetHeight / 3);
  if (e.type === 'touchend' && !typed && (flicked || farEnough)) return close();
  glide(() => { sheet.style.transform = ''; });
}
sheet.addEventListener('touchend', release);
sheet.addEventListener('touchcancel', release);

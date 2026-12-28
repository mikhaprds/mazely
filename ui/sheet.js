// What opens on top of the app: a drawer for quick things, or a full page (`page`)
// for forms that would fill the screen anyway. Both are the same <dialog>.
import { $, esc, sheet } from './dom.js';
import { calm, glide, GLIDE, move } from './motion.js';
import { iconBtn, svg } from './icons.js';

const isPage = () => sheet.classList.contains('page');
let typed = false; // something was changed, so a swipe shouldn't throw it away
let wrote = false; // text was typed, so Cancel asks first
let asking = null; // the button that asks, until its second tap
let pageY = 0; // how far the app behind was scrolled

// ---------- Open and close ----------
// `save` is the label of the save button, at the bottom of the screen. While typing, it's
// Next until the last field (see form.js). At the upper right,
// `edit` is the [action, id] of a pencil, or `remove` is what a trash can is for. With a `menu`,
// each [icon, action, id, label], there's a button with three dots instead, and the trash can is in it.
export function show(title, body, { save, edit, remove, menu, page = false } = {}) {
  const replaces = sheet.open && $('#sheet-title')?.textContent !== title;
  const left = save ? '<button type="button" class="link" data-a="close">Cancel</button>' : iconBtn('x', 'close', '', 'Close');
  const right = menu ? menuButton([...menu, ...(remove ? [['trash', 'danger', '', remove]] : [])]) : remove ? iconBtn('trash', 'danger', '', remove) : edit ? iconBtn('edit', ...edit, 'Edit') : '<span></span>';
  sheet.innerHTML = `<form novalidate>
    <div class="sheet-top">${left}<h2 id="sheet-title" tabindex="-1" autofocus>${esc(title)}</h2>${right}</div>
    <div class="body">${body}</div>
    ${save ? `<div class="save-bar"><button class="btn wide">${save}</button><button type="button" class="btn wide next" data-a="nextField" hidden>Next</button></div>` : ''}
  </form>`;
  sheet.classList.toggle('page', page);
  typed = wrote = false;
  stopAsking();
  if (!sheet.open) {
    pageY = scrollY;
    sheet.showModal();
  }
  sheet.scrollTop = 0;
  if (replaces) move(sheet.querySelector('.body'), [{ opacity: 0 }, { opacity: 1 }], 180);
}

// Closes at once, so whatever comes next isn't held up, while what was in the
// drawer slides away in a stand-in. `isGone` is for when a swipe already moved it away.
export function close(isGone = false) {
  if (!sheet.open) return;
  const box = sheet.getBoundingClientRect(), scrolled = sheet.scrollTop, page = isPage();
  const form = sheet.firstElementChild;
  const draggedAway = Math.min(1, Math.max(0, box.top - sheet.offsetTop) / box.height);
  sheet.close();
  sheet.style.cssText = '';
  sheet.classList.remove('typing', 'page');
  if (calm.matches || !form || isGone === true) return;

  const backdrop = document.createElement('div'), panel = document.createElement('div');
  backdrop.className = page ? 'leaving page' : 'leaving';
  backdrop.inert = true;
  backdrop.setAttribute('aria-hidden', 'true');
  panel.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px;height:${box.height}px`;
  panel.append(form);
  backdrop.append(panel);
  document.body.append(backdrop);
  panel.scrollTop = scrolled;

  move(backdrop, [{ opacity: 1 - draggedAway }, { opacity: 0 }], 200, { pseudoElement: '::before', fill: 'forwards' });
  move(panel, [{ transform: 'none' }, { transform: `translateY(${innerHeight - box.top}px)` }], 200, { easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  setTimeout(() => backdrop.remove(), 200);
}
// Cancel. If text was typed, the first tap only asks, and the second one closes.
const cancelButton = () => sheet.querySelector('.sheet-top .link');
export const unsaved = () => sheet.open && wrote && asking?.button !== cancelButton();
export function cancel() {
  if (!unsaved() || !cancelButton() || askFirst(cancelButton(), 'Discard?')) close();
}
// The first tap on a button turns it into a question. True on the second one.
export function askFirst(button, question) {
  if (asking?.button === button) return true;
  stopAsking();
  asking = { button, before: button.innerHTML, timer: setTimeout(stopAsking, 3500) };
  (button.closest('#menu') ? button.lastChild : button).textContent = question; // its icon stays there
  button.classList.add('ask');
  return false;
}
function stopAsking() {
  if (!asking) return;
  clearTimeout(asking.timer);
  asking.button.innerHTML = asking.before;
  asking.button.classList.remove('ask');
  asking = null;
}

// ---------- The menu with three dots ----------
const menuButton = items => `<div class="menu-box">${iconBtn('more', 'menu', '', 'More').replace('<button', '<button aria-expanded="false"')}<div id="menu" hidden>${items.map(([icon, action, id, label]) => `<button type="button" data-a="${action}" data-id="${esc(id)}">${svg(icon)}<span>${esc(label)}</span></button>`).join('')}</div></div>`;
const menuOpen = () => $('#menu')?.hidden === false;
export function toggleMenu(open = !menuOpen()) {
  const menu = $('#menu');
  menu.hidden = !open;
  $('[data-a=menu]').setAttribute('aria-expanded', open);
  if (open) move(menu, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], 160);
  else if (menu.contains(asking?.button)) stopAsking();
}
// Any tap closes it, but Delete asks first.
sheet.addEventListener('click', e => { if (menuOpen() && !e.target.closest('[data-a=menu], #menu [data-a=danger]')) toggleMenu(false); });

// The Escape key.
sheet.addEventListener('cancel', e => {
  if (e.target !== sheet) return;
  e.preventDefault();
  if (menuOpen()) {
    toggleMenu(false);
    return $('[data-a=menu]').focus();
  }
  cancel();
});
// A tap on the dimmed area beside a drawer. A page has nothing beside it.
sheet.addEventListener('click', e => { if (e.target === sheet && !isPage()) cancel(); });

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
  const room = page => (up ? `${Math.round(screen.height) - (page ? 0 : 12)}px` : ''), tallest = room(isPage());
  if (sheet.style.marginBottom === below && sheet.style.maxHeight === tallest) return up && reveal();
  const scrolled = sheet.scrollTop;
  glide(() => {
    sheet.style.marginBottom = below;
    sheet.style.maxHeight = tallest;
    sheet.classList.toggle('typing', up);
    // A drawer over the form
    const inner = sheet.querySelector('dialog');
    if (!inner) return;
    Object.assign(inner.style, { marginBottom: below, maxHeight: room() });
    inner.classList.toggle('typing', up);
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

// Brings the field being typed in into view, inside the drawer only, with the list of matches
// that's under a name.
export function reveal() {
  const input = document.activeElement;
  if (!sheet.contains(input) || !input.matches('input, select')) return;
  const field = (input.closest('.adder, .field') || input).getBoundingClientRect();
  const page = input.closest('dialog'), box = page.getBoundingClientRect();
  const hiddenAbove = box.top + page.querySelector('.sheet-top').offsetHeight + 4 - field.top;
  const saveBar = page === sheet ? page.querySelector('.save-bar')?.offsetHeight || 0 : 0;
  const list = input.id === 'f-name' && page.querySelector('#matches:not([hidden])');
  const end = list ? list.getBoundingClientRect().bottom : field.bottom;
  const hiddenBelow = end - (box.bottom - 12 - saveBar);
  const distance = hiddenAbove > 0 ? -hiddenAbove : hiddenBelow > 0 ? Math.min(hiddenBelow, -hiddenAbove) : 0;
  if (Math.abs(distance) > 1) page.scrollBy({ top: distance, behavior: calm.matches ? 'auto' : 'smooth' });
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
sheet.addEventListener('input', e => {
  typed = true;
  if (e.target.matches(OPENS_KEYBOARD)) wrote = true;
});

// ---------- Swipe down to close ----------
// Works from anywhere once the drawer is scrolled to its top. If something has been
// typed it only gives a little, so nothing is lost by accident. Pages don't swipe.
// The same goes for a drawer that's open over a form.
const hasText = box => (box === sheet ? typed : [...box.querySelectorAll('.adder:not([hidden]) .nm')].some(input => input.value));
let drag = null;
sheet.addEventListener('touchstart', e => {
  const touch = e.touches[0], box = e.target.closest('dialog'), page = box.classList.contains('page');
  drag = e.touches.length !== 1 || box.dataset.leaving ? null : {
    box,
    page,
    stays: hasText(box),
    x: touch.clientX,
    y: touch.clientY,
    onHeader: !!e.target.closest('.sheet-top'),
    outside: e.target === box && !page,
    moving: false,
    distance: 0,
    speed: 0, // pixels per millisecond
    lastY: 0,
    lastTime: 0,
  };
}, { passive: true });

sheet.addEventListener('touchmove', e => {
  if (!drag || !e.cancelable) return;
  const { box } = drag, { clientX, clientY } = e.touches[0], down = clientY - drag.y, across = clientX - drag.x;
  if (!drag.moving) {
    // Keeps the app behind still when there's nothing in the drawer left to scroll.
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
    const sideways = Math.abs(across) > Math.abs(down); // a line of choices
    if (drag.outside || (down < 0 && atEnd && !sideways)) return e.preventDefault();
    const canDrag = down >= 6 && Math.abs(across) <= down && (drag.onHeader || box.scrollTop <= 0);
    if (!canDrag) return;
    if (drag.page) return e.preventDefault();
    Object.assign(drag, { moving: true, y: clientY - 1, lastY: clientY - 1, lastTime: e.timeStamp - 16 });
  }
  e.preventDefault();
  const speedNow = (clientY - drag.lastY) / Math.max(1, e.timeStamp - drag.lastTime);
  drag.speed = drag.speed * .3 + speedNow * .7;
  drag.lastY = clientY;
  drag.lastTime = e.timeStamp;
  const pulled = Math.max(0, clientY - drag.y);
  drag.distance = drag.stays ? 40 * (1 - Math.exp(-pulled / 120)) : pulled;
  box.style.transform = `translateY(${drag.distance}px)`;
}, { passive: false });

function release(e) {
  const done = drag;
  drag = null;
  if (!done?.moving) return;
  const { box } = done;
  const flicked = done.speed > .4 && done.distance > 24 && e.timeStamp - done.lastTime < 80;
  const farEnough = done.distance > Math.min(160, box.offsetHeight / 3);
  if (e.type === 'touchend' && !done.stays && (flicked || farEnough)) {
    return box === sheet ? close() : box.dispatchEvent(new Event('cancel', { cancelable: true }));
  }
  glide(() => { box.style.transform = ''; });
}
sheet.addEventListener('touchend', release);
sheet.addEventListener('touchcancel', release);

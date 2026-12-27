// The parts of the page that everything else fills in.
export const $ = selector => document.querySelector(selector);
export const view = $('#view');
export const sheet = $('#sheet');
export const iconPage = $('#icon-page');

const toastEl = $('#toast');
let toastTimer;
// It stays long enough to tap Undo, or to read a longer one.
export function toast(message, canUndo) {
  toastEl.innerHTML = `<span>${esc(message)}</span>${canUndo ? '<button data-a="undo">Undo</button>' : ''}`;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), canUndo || message.length > 40 ? 4000 : 2500);
}

// A tap puts the message away.
toastEl.addEventListener('click', () => toastEl.classList.remove('on'));

// Anything typed by the user goes through this before it's put on the page.
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ENTITIES[c]);

// Choosing an icon for an account (field `logo`) or a category (field `icon`):
// from a list, any emoji, or an uploaded picture.
import { $, esc, sheet } from './dom.js';
import { lastSymbol, splitIcon, splitNames } from './format.js';
import { ACCOUNT_EMOJI, accChip, APPS, BANKS, CATEGORY_EMOJI, emoji, iconChip, iconOf, isPicture, svg } from './icons.js';
import { form, typedValues } from './form.js';

const input = () => $('#f-logo') || $('#f-icon');
const showError = message => { $(`#${input().id}-e`).textContent = message; };

export function iconField(f, value) {
  const isCategory = f.key === 'icon';
  const button = (id, label, inner) => `<button type="button" data-a="icon" data-id="${id}" aria-label="${label}">${inner}</button>`;
  const logo = src => `<span class="chip logo"><img src="${src}" alt=""></span>`;
  const grid = buttons => `<div class="icons">${buttons.join('')}</div>`;
  const lists = isCategory
    ? `<h3>Emoji</h3><input id="icon-emoji" aria-label="Type any emoji" placeholder="Type any emoji" autocomplete="off">${grid(CATEGORY_EMOJI.map(e => button(e, e, emoji(e))))}
      <h3>Apps</h3>${grid(Object.entries(APPS).map(([key, [name]]) => button('app:' + key, esc(name), logo(`icons/apps/${key}.png`))))}`
    : `<h3>Banks</h3>${grid(Object.entries(BANKS).map(([key, [name]]) => button(key, name, logo(`icons/banks/${key}.png`))))}
      <h3>Icons</h3>${grid(ACCOUNT_EMOJI.map(e => button('emoji:' + e, e, emoji(e))))}`;
  return `<div class="field" data-f="${f.key}"><input type="hidden" id="f-${f.key}" name="${f.key}" value="${esc(value)}">
    <button type="button" class="card row" id="icon-open" data-a="iconOpen" aria-expanded="false" aria-controls="icon-panel"><span id="icon-now"></span><span class="grow"><span class="t">Icon</span><span class="s" id="icon-note"></span></span>${svg('down')}</button>
    <div class="card pad" id="icon-panel" hidden>
      <button type="button" class="btn soft wide" data-a="iconUpload">Upload an image</button><input type="file" id="icon-file" accept="image/*" hidden>
      ${lists}
      <button type="button" class="link" data-a="icon" data-id="">Match the ${isCategory ? '' : 'account '}name</button>
    </div><p class="err" id="f-${f.key}-e" role="alert"></p></div>`;
}

// Shows the icon as it will look, and says where it comes from.
export function refreshIcon() {
  if (!input()) return;
  const values = { ...form.values, ...typedValues() }, icon = input().value;
  let source = icon ? 'Chosen by you' : 'Matched from the name';
  if (isPicture(icon)) source = 'Your image';
  if (input().id === 'f-icon') {
    const [name, typedIcon] = splitIcon(splitNames(values.name || '')[0] || '');
    $('#icon-now').innerHTML = iconChip(iconOf({ id: 'new', name, icon: icon || typedIcon, parentId: values.parentId }));
    if (icon.startsWith('app:')) source = APPS[icon.slice(4)]?.[0] || '';
  } else {
    $('#icon-now').innerHTML = accChip({ name: values.name || '', type: values.type, logo: icon });
    if (BANKS[icon]) source = BANKS[icon][0];
  }
  $('#icon-note').textContent = source;
  for (const button of sheet.querySelectorAll('[data-a=icon]')) button.setAttribute('aria-pressed', button.dataset.id === icon);
}

function openPanel(open) {
  $('#icon-panel').hidden = !open;
  $('#icon-open').setAttribute('aria-expanded', open);
}
function choose(icon) {
  if (!input()) return; // the drawer was closed while a picture was still loading
  input().value = icon;
  showError('');
  // Picking an app first fills in its name too.
  const name = $('#f-name');
  if (icon.startsWith('app:') && !name.value.trim()) name.value = APPS[icon.slice(4)][0];
  openPanel(false);
  refreshIcon();
  $('#icon-open').focus();
}
// The phone's own emoji keyboard: the last emoji typed becomes the icon.
function typeEmoji(box) {
  const symbol = lastSymbol(box.value);
  if (!symbol) return;
  const isEmoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(symbol);
  showError(isEmoji ? '' : 'Use the emoji key on your keyboard.');
  if (!isEmoji) return;
  box.value = '';
  choose(symbol);
}

// Shrinks any picture to a small square, so it saves quickly and fits in backups.
const SIZE = 180;
async function upload(file) {
  try {
    const image = await createImageBitmap(file);
    const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    const shortSide = Math.min(image.width, image.height), longSide = Math.max(image.width, image.height);
    // Near-square pictures fill the icon. Wide or tall logos are fitted whole, on white.
    const fills = longSide / shortSide <= 1.5;
    const scale = fills ? SIZE / shortSide : (SIZE - 16) / longSide;
    const width = image.width * scale, height = image.height * scale;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, SIZE, SIZE);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
    const png = canvas.toDataURL('image/png');
    choose(png.length < 40000 ? png : canvas.toDataURL('image/jpeg', 0.88));
  } catch {
    if (input()) showError("That image couldn't be opened. Try a JPG or PNG, or a screenshot of it.");
  }
}

export const iconActions = {
  iconOpen: () => openPanel($('#icon-panel').hidden),
  icon: d => choose(d.id),
  iconUpload: () => $('#icon-file').click(),
};
sheet.addEventListener('input', e => { if (e.target.id === 'icon-emoji' && !e.isComposing) typeEmoji(e.target); });
sheet.addEventListener('change', e => {
  if (e.target.id !== 'icon-file' || !e.target.files[0]) return;
  upload(e.target.files[0]);
  e.target.value = '';
});

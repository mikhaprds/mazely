// Choosing an icon for an account (field `logo`) or a category (field `icon`):
// from a list, any emoji, or an uploaded picture. The choices have a page of their own.
import { $, esc, iconPage } from './dom.js';
import { isEmoji, lastSymbol, splitIcon, splitNames } from './format.js';
import { accChip, ACCOUNT_EMOJI, APPS, BANKS, catChip, CATEGORY_EMOJI, emoji, iconBtn, isPicture, svg } from './icons.js';
import { move } from './motion.js';
import { closeOver, openOver } from './over-form.js';
import { form, typedValues } from './form.js';

const input = () => $('#f-logo') || $('#f-icon');
const showError = message => { $('#icon-error').textContent = message; };

export function iconField(f, value) {
  const opener = f.small
    ? `<button type="button" id="icon-open" data-a="iconOpen" aria-label="Change icon"><span id="icon-now"></span><span class="pen">${svg('pen')}</span></button>`
    : `<button type="button" class="card row" id="icon-open" data-a="iconOpen"><span id="icon-now"></span><span class="grow"><span class="t">Icon</span><span class="s" id="icon-note"></span></span>${svg('right')}</button>`;
  return `<div class="field" data-f="${f.key}"><input type="hidden" id="f-${f.key}" name="${f.key}" value="${esc(value)}">
    ${opener}<p class="err" id="f-${f.key}-e" role="alert"></p></div>`;
}

// ---------- The page to choose from ----------
// It opens over the form, so the form is just as it was when you come back.
function openIcons() {
  const isCategory = input().id === 'f-icon', chosen = input().value;
  const button = (id, label, inner) => `<button type="button" data-a="icon" data-id="${id}" aria-label="${label}" aria-pressed="${id === chosen}">${inner}</button>`;
  const logo = src => `<span class="chip logo"><img src="${src}" alt="" decoding="async"></span>`;
  const group = (title, buttons, first = '') => `<section><h3>${title}</h3><div class="card pad">${first}<div class="icons">${buttons.join('')}</div></div></section>`;
  const emojis = (list, before) => group('Emoji', list.map(e => button(before + e, e, emoji(e))), '<input id="icon-emoji" aria-label="Type any emoji" placeholder="Type any emoji" autocomplete="off">');
  const lists = isCategory
    ? emojis(CATEGORY_EMOJI, '')
      + group('Apps', Object.entries(APPS).map(([key, [name]]) => button('app:' + key, esc(name), logo(`icons/apps/${key}.png`))))
    : group('Banks', Object.entries(BANKS).map(([key, [name]]) => button(key, name, logo(`icons/banks/${key}.png`))))
      + emojis(ACCOUNT_EMOJI, 'emoji:');
  iconPage.innerHTML = `<div class="sheet-top">${iconBtn('left', 'iconClose', '', 'Back')}<h2 id="icon-title" tabindex="-1" autofocus>Icon</h2><span></span></div>
    <div class="body field">
      <div class="two"><button type="button" class="btn soft" data-a="iconUpload">Upload image</button><button type="button" class="btn soft" data-a="icon" data-id="" ${chosen ? '' : 'hidden'}>Match the name</button></div>
      <input type="file" id="icon-file" accept="image/*" hidden><p class="err" id="icon-error" role="alert"></p>
      ${lists}
    </div>`;
  openOver(iconPage);
}
export const closeIcons = isGone => closeOver(iconPage, isGone);
iconPage.addEventListener('close', () => { iconPage.innerHTML = ''; });

// Shows the icon as it will look, and says where it comes from.
export function refreshIcon() {
  // Hidden where it has no icon of its own to choose, like pay later.
  if (input()?.closest('[data-f]').hidden) return;
  if (!input()) return;
  const values = { ...form.values, ...typedValues() }, icon = input().value;
  let source = icon ? 'Chosen by you' : 'Matched from the name';
  if (isPicture(icon)) source = 'Your image';
  if (input().id === 'f-icon') {
    const [name, typedIcon] = splitIcon(splitNames(values.name || '')[0] || '');
    $('#icon-now').innerHTML = catChip({ id: 'new', name, icon: icon || typedIcon, parentId: values.parentId, color: values.color });
    if (icon.startsWith('app:')) source = APPS[icon.slice(4)]?.[0] || '';
  } else {
    $('#icon-now').innerHTML = accChip({ name: values.name || '', type: values.type, logo: icon, color: values.color });
    if (BANKS[icon]) source = BANKS[icon][0];
  }
  if ($('#icon-note')) $('#icon-note').textContent = source;
}

function choose(icon) {
  if (!input()) return; // the drawer was closed while a picture was still loading
  input().value = icon;
  // Picking an app first fills in its name too.
  const name = $('#f-name');
  if (icon.startsWith('app:') && !name.value.trim()) name.value = APPS[icon.slice(4)][0];
  refreshIcon();
  move($('#icon-now'), [{ transform: 'scale(.7)' }, { transform: 'none' }], 320, { delay: 140, fill: 'backwards' });
  closeIcons();
}
// The phone's own emoji keyboard: the last emoji typed becomes the icon.
function typeEmoji(box) {
  const symbol = lastSymbol(box.value);
  if (!symbol) return;
  showError(isEmoji(symbol) ? '' : 'Use the emoji key on your keyboard.');
  if (!isEmoji(symbol)) return;
  box.value = '';
  choose(input()?.id === 'f-logo' ? 'emoji:' + symbol : symbol);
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
    if (iconPage.open) showError("That image couldn't be opened. Try a JPG or PNG, or a screenshot of it.");
  }
}

export const iconActions = {
  iconOpen: openIcons,
  iconClose: () => closeIcons(),
  icon: d => choose(d.id),
  iconUpload: () => $('#icon-file').click(),
};
iconPage.addEventListener('input', e => { if (e.target.id === 'icon-emoji' && !e.isComposing) typeEmoji(e.target); });
iconPage.addEventListener('change', e => {
  if (e.target.id !== 'icon-file' || !e.target.files[0]) return;
  upload(e.target.files[0]);
  e.target.value = '';
});

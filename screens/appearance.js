// Appearance: the theme (light or dark) and the font. Each has its own page, opened from Settings.
import { persist, state } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { emoji, svg } from '../ui/icons.js';
import { subHeader } from '../ui/parts.js';

const THEMES = [['', 'Same as phone', '📱'], ['light', 'Light', '☀️'], ['dark', 'Dark', '🌙']];
// What each looks like is in styles.css. They come with the phone, except for Inter.
const FONTS = [['', 'Receipt'], ['clean', 'Clean'], ['rounded', 'Rounded'], ['serif', 'Serif'], ['typewriter', 'Typewriter']];
const chosen = (choices, id) => choices.find(choice => choice[0] === id) || choices[0];
export const themeName = () => chosen(THEMES, state.settings.theme)[1];
export const fontName = () => chosen(FONTS, state.settings.font)[1];

const page = (title, rows) => `${subHeader(title, 'settings', 'Settings')}
    <section><div class="card looks" role="radiogroup" aria-label="${title}">${rows.join('')}</div></section>`;
const choice = ({ action, id, on, icon, title, end = '', more = '' }) => `<button type="button" class="row" role="radio" aria-checked="${on}" data-a="${action}" data-id="${id}"${more}>${icon}<span class="grow"><span class="t">${title}</span></span>${end}${svg('check')}</button>`;

export const themeScreen = () => page('Theme', THEMES.map(([id, title, icon]) => choice({ action: 'setTheme', id, on: title === themeName(), icon: emoji(icon), title })));
// Each is written in its own font.
export const fontScreen = () => page('Font', FONTS.map(([id, title]) => choice({
  action: 'setFont',
  id,
  on: title === fontName(),
  icon: '<span class="chip" aria-hidden="true">Aa</span>',
  title,
  end: '<span class="amt num" aria-hidden="true">₱1,234.50</span>',
  more: ` data-font="${id || 'receipt'}"`,
})));

const save = key => d => {
  state.settings[key] = d.id;
  persist();
  render();
};
export const appearanceActions = {
  theme: () => go('theme'),
  font: () => go('font'),
  setTheme: save('theme'),
  setFont: save('font'),
};

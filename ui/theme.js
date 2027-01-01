// Light, dark, or the same as the phone. And the font, which is in styles.css.
const BARS = { light: '#f3f1ee', dark: '#100e0d' };
export function applyLook({ theme, font }) {
  const root = document.documentElement;
  if (font) root.dataset.font = font;
  else delete root.dataset.font;
  if ((root.dataset.theme || '') === (theme || '')) return;
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
  for (const meta of document.querySelectorAll('meta[name=theme-color]')) meta.content = BARS[theme || (meta.media.includes('dark') ? 'dark' : 'light')];
}

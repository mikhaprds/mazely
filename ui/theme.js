// Light, dark, or the same as the phone.
const BARS = { light: '#f3f1ee', dark: '#100e0d' };
export function applyTheme(theme) {
  const root = document.documentElement;
  if ((root.dataset.theme || '') === (theme || '')) return;
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
  for (const meta of document.querySelectorAll('meta[name=theme-color]')) meta.content = BARS[theme || (meta.media.includes('dark') ? 'dark' : 'light')];
}

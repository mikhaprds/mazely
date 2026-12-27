// Arrange Home: what shows under the accounts, and in what order. Opened from Settings.
import { $ } from '../ui/dom.js';
import { persist, state } from '../ui/state.js';
import { go, render } from '../ui/router.js';
import { emoji, svg } from '../ui/icons.js';
import { subHeader } from '../ui/parts.js';
import { onReorder } from '../ui/reorder.js';
import { homeParts, isShown } from './home.js';
import { TILES, isTileShown } from './upcoming.js';

export function arrangeScreen() {
  // Under "Tiles": one for each.
  const tileSwitches = TILES.map(([id, , title]) => `<button type="button" class="row inner" role="switch" aria-checked="${isTileShown(id)}" data-a="showTile" data-id="${id}"><span class="grow"><span class="t">${title}</span></span><span class="switch" aria-hidden="true"></span></button>`).join('');
  // Each part has a grip to drag it by.
  const homePart = part => `<div data-id="${part.id}"><div class="row part"><button type="button" class="icon-btn grip" aria-label="Move ${part.title}: drag it, or use the arrow keys">${svg('grip')}</button>${emoji(part.icon)}<span class="grow"><span class="t wrap">${part.title}</span></span><button type="button" role="switch" aria-checked="${isShown(part)}" aria-label="Show ${part.title}" data-a="showPart" data-id="${part.id}"><span class="switch" aria-hidden="true"></span></button></div>${part.id === 'tiles' && isShown(part) ? tileSwitches : ''}</div>`;
  return `${subHeader('Arrange Home', 'settings', 'Settings')}
    <section><div class="card parts" data-reorder="home">${homeParts().map(homePart).join('')}</div></section>`;
}

onReorder('home', order => {
  state.settings.home = order;
  persist();
});

export const arrangeActions = {
  arrange: () => go('arrange'),
  showPart: d => {
    const part = homeParts().find(p => p.id === d.id), key = part.show || part.hide;
    state.settings[key] = !state.settings[key];
    persist();
    if (part.id === 'tiles') render(); // its own switches show or hide too
    $(`[data-a=showPart][data-id=${d.id}]`).setAttribute('aria-checked', isShown(part));
  },
  showTile: d => {
    const hidden = state.settings.hiddenTiles || [];
    state.settings.hiddenTiles = isTileShown(d.id) ? [...hidden, d.id] : hidden.filter(id => id !== d.id);
    persist();
    $(`[data-a=showTile][data-id=${d.id}]`).setAttribute('aria-checked', isTileShown(d.id));
  },
};

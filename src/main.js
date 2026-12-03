import { createFormationMode } from './formation-mode.js';
import { findZurich } from './annual-water.js';
import { mountAtlasNavigation } from './atlas-navigation.js';
import './style.css';
import { ablationFaces, iceFaces, stockFaces, waterFaces } from './season-materials.js';
import { createOrbit } from './orbit.js';
import { loadCities, loadGlaciers } from './load.js';
import { glaciers } from './data.js';
import { arenaGlaciers } from './arena-data.js';
import { mountGlacierArena } from './glacier-arena.js';
import { mountGeographicExplorer } from './geographic-explorer.js';
import { mountWaterStory } from './water-story.js';

import './atlas.css';
import './geographic-explorer.css';
import './editorial.css';
import './exhibition.css';
import './refinement.css';
import './grid-exhibition.css';

document.documentElement.style.setProperty('--ice-cube', iceFaces[4]);
document.documentElement.style.setProperty('--water-cube', waterFaces[4]);
document.documentElement.style.setProperty('--stock-cube', stockFaces[4]);
document.documentElement.style.setProperty('--ablation-cube', ablationFaces[4]);

for (const [kind, palette] of [['water', waterFaces], ['ablation', ablationFaces], ['stock', stockFaces]]) {
  for (const [face, index] of [['side', 0], ['top', 2], ['front', 4]]) {
    document.documentElement.style.setProperty(`--${kind}-sample-${face}`, palette[index]);
  }
}

const status = document.querySelector('#status');

try {
  const [observations, cities, arenaRecords] = await Promise.all([loadGlaciers(), loadCities(), loadGlaciers(arenaGlaciers)]);
  status.textContent = `Loaded ${observations.length} observations for ${glaciers.length} glaciers and annual water use for Zürich.`;
  const orbit = createOrbit();
  const formationMode = createFormationMode();
  const story = mountWaterStory(findZurich(cities), observations, orbit, formationMode);
  mountGlacierArena(document.querySelector('#arena'), arenaRecords, formationMode);
  const updateMap = mountGeographicExplorer(document.querySelector('#glacier-map'), observations, story, formationMode);
  status.classList.add('visually-hidden');
  mountAtlasNavigation(story, updateMap);
} catch (error) {
  status.textContent = `Data could not be loaded. ${error.message}`;
}

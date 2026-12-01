import { mountAtlasNavigation } from './atlas-navigation.js';
import './style.css';
import { createOrbit } from './orbit.js';
import { loadCities, loadGlaciers } from './load.js';
import { glaciers } from './data.js';
import { arenaGlaciers } from './arena-data.js';
import { mountGlacierArena } from './glacier-arena.js';
import { mountGeographicExplorer } from './geographic-explorer.js';
import { mountWaterStory } from './water-story.js';

import './atlas.css';

const status = document.querySelector('#status');

try {
  const [observations, cities, arenaRecords] = await Promise.all([loadGlaciers(), loadCities(), loadGlaciers(arenaGlaciers)]);
  status.textContent = `Loaded ${observations.length} observations for ${glaciers.length} glaciers and water records for ${cities.length} Swiss municipalities.`;
  const orbit = createOrbit();
  const updateStory = mountWaterStory(cities, observations, orbit);
  mountGlacierArena(document.querySelector('#arena'), arenaRecords);
  mountGeographicExplorer(document.querySelector('#glacier-map'), observations);
  status.classList.add('visually-hidden');
  mountAtlasNavigation(updateStory);
} catch (error) {
  status.textContent = `Data could not be loaded. ${error.message}`;
}

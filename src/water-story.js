import { dualVolume, renderVolume } from './volume-format.js';
import { cubeLegend } from './season-legend.js';
import { bindFormationToggle } from './formation-mode.js';
import { revealBetween } from './narrative-handoff.js';
import { bindOrbit } from './orbit.js';
import { mountGlacierExplorer } from './glacier-explorer.js';
import { annualResidentWater, annualZurichWater, zurichResidentIndicator } from './annual-water.js';
import { individualScale } from './scale-transition.js';
import { quantifyVolume } from './cube-layout.js';
import { createCubeScene } from './cube-scene.js';
import { glaciers } from './data.js';

export function mountWaterStory(zurich, observations, orbit, formationMode) {
  const story = document.querySelector('#story');
  const get = id => story.querySelector(`#${id}`);
  let glacier = glaciers[0];
  const stage = get('cube-stage');
  const controller = new AbortController();
  const { signal } = controller;

  const header = story.querySelector('.chapter-header');
  const measureHeader = new ResizeObserver(() => story.style.setProperty('--header-height', header.offsetHeight + 'px'));
  measureHeader.observe(header);
  let chapter = -1;
  let scene;
  let seasonalSelection;
  document.addEventListener('atlaschartselection', event => { seasonalSelection = event.detail; }, { signal });
  const zurichWater = annualZurichWater(zurich);
  const residentIndicator = zurichResidentIndicator(zurich);
  const volume = annualResidentWater(zurich, 1);
  const scale = { ...individualScale, individual: true, volume, ...quantifyVolume(volume, individualScale.volumePerCube) };

  story.hidden = false;
  try {
    scene = createCubeScene(stage, { orbit });
  } catch {
    stage.hidden = true;
    get('cube-render-status').textContent = 'WebGL is unavailable. The calculated volumes are still shown.';
  }

  get('view-controls').hidden = !scene;
  if (scene) bindOrbit(stage.parentElement, orbit, get('reset-orbit'), signal);
  const explorer = mountGlacierExplorer({ get, observations, zurich, scene, signal, formationMode,
    onSelection(glacierId) { glacier = glaciers.find(item => item.id === glacierId); },
  });
  bindFormationToggle(get('story-formation'), formationMode, mode => scene?.setFormation(mode), signal);

  get('cube-unit').innerHTML = cubeLegend(scale.volumePerCube, 'Shared volume scale');
  const cellShare = (100 * volume / scale.volumePerCube).toFixed(6);
  get('unit-remainder').textContent = `One resident fills ${cellShare}% of a cell. The fill is thinner than a screen pixel at this view.`;
  get('cube-accounting').textContent = `A year for one Zürich resident is ${dualVolume(volume, {exact:true})}. The entire volume is within one outlined cell.`;
  get('water-definition').hidden = !residentIndicator;
  if (residentIndicator) {
    get('water-provenance').textContent = `Estimate based on Zürich’s ${residentIndicator.year} indicator of ${residentIndicator.litresPerResidentDay} litres per person per day × 365 days.`;
    get('water-source').href = residentIndicator.source.url;
  }

  function syncScroll(index, fraction, accumulation = 1) {
    if (chapter !== index) {
      chapter = index;
      const detail = index === 4;
      story.dataset.chapter = detail ? 'explorer' : 'individual';
      story.querySelector('.chapter-index').textContent = detail ? 'Seasonal record / GLAMOS' : '01 / ANNUAL WATER USE';
      get('chapter-title').textContent = detail ? 'Seasonal glacier balances' : 'One resident, one year.';
      get('chapter-lead').textContent = detail ? 'Follow glacier stock and seasonal change through the observed years.'
        : 'Annual water use for one Zürich resident, estimated from the municipal daily rate.';
      for (const id of ['explorer-heading','explorer-readings','season-axis']) get(id).hidden = !detail;
      get('story-controls').hidden = detail;
      if (detail) {
        story.style.setProperty('--outgoing', 1);
        explorer.enter(seasonalSelection?.id || glacier.id, seasonalSelection?.year);
        seasonalSelection = undefined;
      } else {
        get('water-reading-label').textContent = 'Water used';
        get('water-basis').textContent = 'Per 365-day year';
      }
    }
    if (index === 4) return;
    const amount = volume * revealBetween(accumulation, 0, 1);
    const figure = get('cube-values');
    if (figure.dataset.volume !== String(amount)) {
      renderVolume(figure, amount);
      figure.dataset.volume = amount;
    }
    scene?.scrubIndividual(amount, scale);
    story.style.setProperty('--outgoing', 1 - revealBetween(fraction, .18, 1));
  }

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      controller.abort();
      measureHeader.disconnect();

      scene?.dispose();
    });
  }

  return {
    syncScroll,
    renderer: scene?.renderer,
    zurich: zurichWater,
    setVisible: value => scene?.setVisible(value),
  };
}

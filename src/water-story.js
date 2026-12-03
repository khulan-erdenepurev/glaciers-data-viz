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
import { glaciers, waterEquivalentVolume } from './data.js';
import { swissDrinkingWater, waterStoryPose } from './atlas-story-data.js';
import { estimateIceStock } from './ice-stock.js';

const chapters = {
  individual: ['01 / Annual water use', 'One resident, one year.', 'Annual water use for one Zürich resident, estimated from the municipal daily rate.', 'Water used', 'Per 365-day year'],
  city: ['02 / Zürich', 'A year of water in Zürich.', 'The municipal estimate combines the 2023 daily rate with the 2025 population.', 'Estimated water use', 'Zürich municipality · 2025 estimate'],
  switzerland: ['03 / Switzerland', 'A year of water in Switzerland.', 'The water produced by Switzerland’s public drinking-water supply in 2024.', 'Public drinking-water production', 'Switzerland · 2024'],
  comparison: ['04 / Water and ice', 'One city vs. five glaciers.', 'Zürich’s annual water use alongside five glaciers in 2024/25.', 'Combined annual net balance', 'Five glaciers · 2024/25'],
};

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
  let chapter;
  let scene;
  let seasonalSelection;
  document.addEventListener('atlaschartselection', event => { seasonalSelection = event.detail; }, { signal });
  const zurichWater = annualZurichWater(zurich);
  const residentIndicator = zurichResidentIndicator(zurich);
  const volume = annualResidentWater(zurich, 1);
  const scale = { ...individualScale, individual: true, volume, ...quantifyVolume(volume, individualScale.volumePerCube) };
  const comparisonRecords = observations.filter(row => row.year === 2025);
  const comparisonNet = comparisonRecords.reduce((sum, row) =>
    sum + (waterEquivalentVolume(row.annual, row.area) ?? 0), 0);
  const comparisonStock = comparisonRecords.reduce((sum, row) => sum + (estimateIceStock(row)?.volume ?? 0), 0);

  story.hidden = false;
  try {
    scene = createCubeScene(stage, { orbit });
  } catch {
    stage.hidden = true;
    get('cube-render-status').textContent = 'WebGL is unavailable. The calculated volumes are still shown.';
  }

  get('view-controls').hidden = !scene;
  if (scene) bindOrbit(stage.parentElement, orbit, get('reset-orbit'), signal, () => chapter !== 'comparison');
  const explorer = mountGlacierExplorer({ get, observations, zurich, scene, signal, formationMode,
    onSelection(glacierId) { glacier = glaciers.find(item => item.id === glacierId); },
  });
  bindFormationToggle(get('story-formation'), formationMode, mode => scene?.setFormation(mode), signal);

  get('cube-unit').innerHTML = cubeLegend(scale.volumePerCube, 'Shared volume scale');
  const cellShare = (100 * volume / scale.volumePerCube).toFixed(6);
  const sourceNotes = {
    individual: [`A year for one Zürich resident is ${dualVolume(volume, { exact: true })}. The entire volume occupies one outlined cell.`,
      `Estimate: ${residentIndicator?.litresPerResidentDay} litres per day × 365 days.`, residentIndicator?.source.url],
    city: [`Zürich’s estimated total is ${dualVolume(zurichWater.volumeM3, { exact: true })}.`,
      'This estimate multiplies the 2023 daily water-use indicator by 365 days and the 2025 municipal population.', zurichWater.source.url],
    switzerland: [`The reported national figure is ${dualVolume(swissDrinkingWater.volumeM3, { exact: true })}.`,
      swissDrinkingWater.scope, swissDrinkingWater.source],
    comparison: [`Zürich used an estimated ${dualVolume(zurichWater.volumeM3, { exact: true })}. The observed net balance of the five glaciers was ${dualVolume(comparisonNet, { exact: true, signed: true })}.`,
      'Modelled ice stock is a separate quantity from the observed seasonal changes. Annual net balance is the signed result of both seasons.', 'https://doi.org/10.18750/massbalance.2025.r2025'],
  };

  function syncScroll(next, progress) {
    if (chapter !== next) {
      chapter = next;
      const detail = next === 'explorer';
      story.dataset.chapter = next;
      story.toggleAttribute('data-narrative', !detail);
      get('view-controls').hidden = !scene || next === 'comparison';
      stage.parentElement.tabIndex = next === 'comparison' ? -1 : 0;
      stage.parentElement.setAttribute('aria-label', next === 'comparison' ? 'Scroll-driven five-glacier comparison.' : '3D view. Drag sideways or use the left and right arrow keys to rotate.');
      const [index, title, introduction, label, basis] = detail
        ? ['Seasonal record / GLAMOS', 'Seasonal glacier balances', 'Follow glacier stock and seasonal change through the observed years.']
        : chapters[next];
      story.querySelector('.chapter-index').textContent = index;
      get('chapter-title').textContent = title;
      get('chapter-lead').textContent = introduction;
      for (const id of ['explorer-heading','explorer-readings','season-axis']) get(id).hidden = !detail;
      get('story-controls').hidden = detail;
      if (detail) {
        story.style.setProperty('--outgoing', 1);
        explorer.enter(seasonalSelection?.id || glacier.id, seasonalSelection?.year);
        seasonalSelection = undefined;
      } else {
        get('water-reading-label').textContent = label;
        get('water-basis').textContent = basis;
        const [accounting, definition, source] = sourceNotes[next];
        get('story-method').open = false;
        get('cube-accounting').textContent = accounting;
        get('water-definition').hidden = !source;
        get('water-provenance').textContent = definition;
        get('water-source').href = source ?? '';
        get('unit-remainder').textContent = next === 'individual' ? `One resident fills ${cellShare}% of a cell. The fill is thinner than a screen pixel at this view.` : 'An outlined cell shows any remainder at the same scale.';
      }
    }
    if (next === 'explorer') return;
    const pose = waterStoryPose(next, progress, volume, zurichWater.volumeM3);
    const amount = pose.reading ?? comparisonNet * pose.seasonal;
    const figure = get('cube-values');
    if (figure.dataset.volume !== String(amount)) {
      renderVolume(figure, amount, { signed: next === 'comparison' });
      figure.dataset.volume = amount;
    }
    if (next === 'individual') scene?.scrubIndividual(amount, scale);
    const stockReading = get('story-stock-reading');
    stockReading.hidden = next !== 'comparison';
    if (!stockReading.hidden) {
      const reading = `Modelled ice stock · ${dualVolume(comparisonStock * pose.stock)}`;
      if (stockReading.textContent !== reading) stockReading.textContent = reading;
    }
    story.style.setProperty('--outgoing', 1 - revealBetween(next === 'comparison' ? progress.handoff : progress.fraction, .28, 1));
    return pose;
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
    orbit,
    renderer: scene?.renderer,
    zurich: zurichWater,
    setVisible: value => scene?.setVisible(value),
  };
}

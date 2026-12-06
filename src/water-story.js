import { dualVolume, renderVolume } from './volume-format.js';
import { cubeLegend } from './season-legend.js';
import { bindFormationToggle } from './formation-mode.js';
import { revealBetween } from './narrative-handoff.js';
import { mountNarrativeCamera } from './narrative-camera.js';
import { mountGlacierExplorer } from './glacier-explorer.js';
import { annualResidentWater, annualZurichWater, zurichResidentIndicator } from './annual-water.js';
import { waterEquivalentCubeUnit } from './measurement-scale.js';
import { createCubeScene } from './cube-scene.js';
import { glaciers, waterEquivalentVolume } from './data.js';
import { swissDrinkingWater, waterStoryPose } from './atlas-story-data.js';
import { estimateIceStock } from './ice-stock.js';

const chapters = {
  individual: ['01 / Annual water use', 'One resident, one year.', 'Annual water use for one Zürich resident, estimated from the municipal daily rate.', 'Water used', 'Per 365-day year'],
  city: ['01 / Zürich', 'A year of water in Zürich', 'The municipal estimate combines the 2023 daily rate with the 2025 population.', 'Estimated water use', 'Zürich municipality · 2025 estimate'],
  switzerland: ['01 / Switzerland', 'A year of water in Switzerland', 'Public drinking-water production in 2024.', 'Public drinking-water production', 'Switzerland · 2024'],
  comparison: ['02 / Switzerland vs. glaciers', 'One country. Five glaciers.', 'Swiss public water supply in 2024 and five glacier balances for 2024/25.', 'Combined annual net balance', 'Five glaciers · 2024/25'],
};

export function mountWaterStory(zurich, observations, formationMode) {
  const story = document.querySelector('#story');
  const get = id => story.querySelector(`#${id}`);
  let glacier = glaciers[0];
  const stage = get('cube-stage');
  const controller = new AbortController();
  const { signal } = controller;

  const header = story.querySelector('.chapter-header');
  const reading = story.querySelector('.story-reading');
  const inspector = get('story-controls');
  const measureHeader = new ResizeObserver(() => story.style.setProperty('--header-height', header.offsetHeight + 'px'));
  measureHeader.observe(header);
  let chapter;
  let scene;
  let seasonalSelection;
  document.addEventListener('atlaschartselection', event => { seasonalSelection = event.detail; }, { signal });
  const zurichWater = annualZurichWater(zurich);
  const residentIndicator = zurichResidentIndicator(zurich);
  const volume = annualResidentWater(zurich, 1);
  const comparisonRecords = observations.filter(row => row.year === 2025);
  const comparisonNet = comparisonRecords.reduce((sum, row) =>
    sum + (waterEquivalentVolume(row.annual, row.area) ?? 0), 0);
  const nationalShare = new Intl.NumberFormat('en-CH', { style: 'percent', maximumFractionDigits: 1 })
    .format(Math.abs(comparisonNet) / swissDrinkingWater.volumeM3);
  const comparisonStock = comparisonRecords.reduce((sum, row) => sum + (estimateIceStock(row)?.volume ?? 0), 0);
  get('story-stock-reading').textContent = `Modelled ice stock · ${dualVolume(comparisonStock, { words: true })}. Stock is separate from seasonal changes.`;

  story.hidden = false;
  try {
    scene = createCubeScene(stage);
  } catch {
    stage.hidden = true;
    get('cube-render-status').textContent = 'WebGL is unavailable. The calculated volumes are still shown.';
  }

  get('view-controls').hidden = !scene;
  const camera = mountNarrativeCamera(scene?.renderer.domElement);
  scene?.setInteraction(camera);
  const explorer = mountGlacierExplorer({ get, observations, zurich, scene, signal, formationMode,
    onSelection(glacierId) { glacier = glaciers.find(item => item.id === glacierId); },
  });
  bindFormationToggle(get('story-formation'), formationMode, () => {}, signal);

  get('cube-unit').innerHTML = cubeLegend(waterEquivalentCubeUnit, 'Water use');
  const cellShare = (100 * volume / waterEquivalentCubeUnit).toFixed(6);
  const sourceNotes = {
    individual: [`A year for one Zürich resident is ${dualVolume(volume, { exact: true })}. The entire volume occupies one outlined cell.`,
      `Estimate: ${residentIndicator?.litresPerResidentDay} litres per day × 365 days.`, residentIndicator?.source.url],
    city: [`Zürich’s estimated total is ${dualVolume(zurichWater.volumeM3, { exact: true })}.`,
      'This estimate multiplies the 2023 daily water-use indicator by 365 days and the 2025 municipal population.', zurichWater.source.url],
    switzerland: [`The reported national figure is ${dualVolume(swissDrinkingWater.volumeM3, { exact: true })}.`,
      swissDrinkingWater.scope, swissDrinkingWater.source],
    comparison: [`Swiss public supply produced ${dualVolume(swissDrinkingWater.volumeM3, { exact: true })} in ${swissDrinkingWater.year}. The five glaciers’ signed net balance was ${dualVolume(comparisonNet, { exact: true, signed: true })}. Its magnitude was ${nationalShare} of the public-supply volume.`,
      `${swissDrinkingWater.scope} The comparison is between volumes. Glacier balances describe change in stored mass.`, swissDrinkingWater.source],
  };

  function syncScroll(next, progress) {
    if (chapter !== next) {
      chapter = next;
      const detail = next === 'explorer';
      story.dataset.chapter = next;
      story.toggleAttribute('data-narrative', !detail);
      get('view-controls').hidden = !scene;
      const [index, title, introduction, label, basis] = detail
        ? ['Seasonal record / GLAMOS', 'Seasonal glacier balances', 'Follow glacier stock and seasonal change through the observed years.']
        : chapters[next];
      story.querySelector('.chapter-index').textContent = index;
      get('chapter-title').textContent = title;
      get('chapter-lead').textContent = introduction;
      for (const id of ['explorer-heading','explorer-readings','season-axis']) get(id).hidden = !detail;
      inspector.hidden = detail;
      if (detail || next === 'comparison') inspector.prepend(reading);
      else header.append(reading);
      get('story-formation').hidden = detail;
      story.querySelector('.story-glacier-choice').hidden = next !== 'comparison';
      get('replay-water').hidden = detail || next === 'comparison';
      story.querySelector('.story-stock-toggle').hidden = next !== 'comparison';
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
    figure.setAttribute('aria-live', pose.filling ? 'off' : 'polite');
    if (figure.dataset.volume !== String(amount)) {
      renderVolume(figure, amount, { signed: next === 'comparison', words: true });
      figure.dataset.volume = amount;
    }
    const stockReading = get('story-stock-reading');
    stockReading.hidden = next !== 'comparison';
    if (next === 'comparison') get('water-basis').textContent = pose.seasonal === 1 ? `2024/25 · Five glaciers · ${nationalShare} of Swiss public supply by volume` : 'Five glaciers · 2024/25';
    story.style.setProperty('--outgoing', 1 - revealBetween(next === 'comparison' ? progress.handoff : progress.fraction, .55, 1));
    return pose;
  }

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      controller.abort();
      measureHeader.disconnect();

      camera?.dispose();
      scene?.dispose();
    });
  }

  return {
    syncScroll,
    formationMode,
    camera,
    renderer: scene?.renderer,
    zurich: zurichWater,
    setVisible: value => scene?.setVisible(value),
  };
}

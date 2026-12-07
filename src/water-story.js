import { dualVolume, renderVolume } from './volume-format.js';
import { cubeLegend } from './season-legend.js';
import { bindFormationToggle } from './formation-mode.js';
import { revealBetween } from './narrative-handoff.js';
import { mountNarrativeCamera } from './narrative-camera.js';
import { mountGlacierExplorer } from './glacier-explorer.js';
import { annualResidentWater, annualZurichWater, zurichEstimateBasis, zurichIndicatorSource, zurichResidentIndicator } from './annual-water.js';
import { waterEquivalentCubeUnit } from './measurement-scale.js';
import { createCubeScene } from './cube-scene.js';
import { glaciers } from './data.js';
import { fiveGlacierComparison, swissDrinkingWater, waterStoryPose } from './atlas-story-data.js';

const chapters = {
  individual: ['01 / Annual water use', 'One resident, one year.', 'Zürich’s municipal water use per resident includes industry and commerce.', 'Municipal use per resident', '365 days at the 2023 rate'],
  city: ['01 / Zürich', 'A year of water in Zürich', 'The municipal estimate combines the 2023 daily rate with the 2025 population.', 'Estimated municipal water use', '2023 rate · 2025 population'],
  switzerland: ['01 / Switzerland', 'A year of water in Switzerland', 'Public drinking-water production in 2024.', 'Public drinking-water production', 'Switzerland · 2024'],
  comparison: ['02 / Switzerland vs. glaciers', 'One country. Five glaciers.', 'Swiss public drinking-water production in 2024 and five GLAMOS balances for 2024/25.', 'Combined annual net balance', 'Five glaciers · 2024/25'],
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
  const { net: comparisonNet, stock: comparisonStock } = fiveGlacierComparison(observations, 2025);
  const nationalShare = comparisonNet === null ? null :
    new Intl.NumberFormat('en-CH', { style: 'percent', maximumFractionDigits: 1 })
      .format(Math.abs(comparisonNet) / swissDrinkingWater.volumeM3);
  get('story-stock-reading').textContent = comparisonStock === null ? 'Combined modelled ice stock unavailable.' :
    `Combined area-modelled ice stock · about ${dualVolume(comparisonStock, { words: true })}. Separate from seasonal changes.`;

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
  const cellShare = volume === null ? null : (100 * volume / waterEquivalentCubeUnit).toPrecision(2);
  const sourceNotes = {
    individual: [`Municipal use allocated per Zürich resident is ${dualVolume(volume, { exact: true })}. The entire volume occupies one outlined cell.`,
      `2023 rate: ${residentIndicator?.litresPerResidentDay ?? 'unavailable'} litres per resident per day × 365 days. Includes industry and commerce.`, zurichIndicatorSource],
    city: [`Zürich’s cross-year municipal estimate is about ${dualVolume(zurichWater.volumeM3, { words: true })}.`,
      `Calculation: ${zurichEstimateBasis}. Arithmetic result: ${dualVolume(zurichWater.volumeM3, { exact: true })}.`, zurichIndicatorSource],
    switzerland: [`The reported national figure is ${dualVolume(swissDrinkingWater.volumeM3, { exact: true })}.`,
      swissDrinkingWater.scope, swissDrinkingWater.source],
    comparison: [`Swiss public supply produced ${dualVolume(swissDrinkingWater.volumeM3, { exact: true })} in ${swissDrinkingWater.year}. ${comparisonNet === null ? 'Combined balance unavailable: five valid annual balances and areas are required.' : `Five-glacier net change: ${dualVolume(comparisonNet, { exact: true, signed: true })}. Magnitude: ${nationalShare} of public production.`}`,
      `${swissDrinkingWater.scope} The volumes cover different periods. Glacier net change describes storage and does not measure runoff or water supplied.`, swissDrinkingWater.source],
  };

  function syncScroll(next, progress) {
    if (chapter !== next) {
      chapter = next;
      const detail = next === 'explorer';
      story.dataset.chapter = next;
      story.toggleAttribute('data-narrative', !detail);
      get('view-controls').hidden = !scene;
      const [index, title, introduction, label, basis] = detail
        ? ['Seasonal record / GLAMOS', 'Seasonal glacier balances', 'Explore GLAMOS fixed-date balances and a separate area-modelled ice stock.']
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
        get('story-balance-source').hidden = next !== 'comparison';
        get('unit-remainder').textContent = next === 'individual' ? (cellShare === null ? 'Per-resident estimate unavailable.' : `The municipal allocation fills about ${cellShare}% of a cell.`) : 'An outlined cell shows any remainder at the same scale.';
      }
    }
    if (next === 'explorer') return;
    const pose = waterStoryPose(next, progress, volume, zurichWater.volumeM3);
    const amount = next === 'comparison' && comparisonNet !== null ? comparisonNet * pose.seasonal : pose.reading;
    const figure = get('cube-values');
    figure.setAttribute('aria-live', pose.filling ? 'off' : 'polite');
    if (figure.dataset.volume !== String(amount)) {
      renderVolume(figure, amount, { signed: next === 'comparison', words: true });
      figure.dataset.volume = amount;
    }
    const stockReading = get('story-stock-reading');
    stockReading.hidden = next !== 'comparison';
    if (next === 'comparison') get('water-basis').textContent = pose.seasonal === 1 && nationalShare !== null ? `2024/25 · ${nationalShare} of 2024 Swiss public production` : 'Five glaciers · 2024/25';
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

import { bindFormationToggle } from './formation-mode.js';
import { revealBetween } from './narrative-handoff.js';
import { bindOrbit } from './orbit.js';
import { mountGlacierExplorer } from './glacier-explorer.js';
import { annualResidentWater, annualZurichWater, zurichResidentIndicator } from './annual-water.js';
import { apartmentScale, cityCubeScale, individualScale } from './scale-transition.js';
import { quantifyVolume } from './cube-layout.js';
import { createCubeScene } from './cube-scene.js';
import { comparisonScale, glacierLoss, lossRatio } from './comparison.js';
import { glaciers } from './data.js';

const chapters = [
  { title: 'One resident, one year.', lead: 'Annual water use for one Zürich resident, estimated from the municipal daily rate.', label: 'Water used' },
  { title: 'Under one roof.', lead: 'An apartment community, measured at the same household scale.', label: 'Apartment water use' },
  { title: 'Water for an entire city', lead: 'Apply the same water-use rate across the municipality of Zürich.', label: 'Zürich water use' },
  { title: 'City water use. Glacier loss.', lead: 'Compare Zürich’s annual water use with a glacier’s annual net loss on the same scale.', label: 'Zürich water use' },
  { title: 'Seasonal glacier balances', lead: 'Follow winter accumulation and summer loss through the observed years.' },
];
const residentCounts = [40, 50, 60, 70, 80];
const format = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 3 });

export function mountWaterStory(zurich, observations, orbit, formationMode) {
  const story = document.querySelector('#story');
  const get = id => story.querySelector(`#${id}`);
  const steps = Array.from(story.querySelectorAll('.story-step'));

  const contexts = ['individual-context', 'apartment-context', 'city-context'].map(get);
  const subjectControls = get('subject-controls');
  const subject = get('story-subject');
  const glacierSelect = get('story-glacier');
  const glacierControls = get('glacier-controls');
  glacierSelect.replaceChildren(...glaciers.map(item => new Option(item.name, item.id)));
  const comparisonRecords = observations.filter(row => row.year === 2025);
  let glacier = glaciers[0];
  const stage = get('cube-stage');
  const controller = new AbortController();
  const { signal } = controller;

  const header = story.querySelector('.chapter-header');
  const measureHeader = new ResizeObserver(() => story.style.setProperty('--header-height', header.offsetHeight + 'px'));
  measureHeader.observe(header);
  let chapter = -1;
  let residents = 40;
  let scene;
  let transition;
  let captionAnimation;
  let seasonalSelection;
  document.addEventListener('atlaschartselection', event => { seasonalSelection = event.detail; }, { signal });

  const zurichWater = annualZurichWater(zurich);
  const residentIndicator = zurichResidentIndicator(zurich);
  const cityVolume = zurichWater.volumeM3;
  const sharedScale = comparisonScale([cityVolume ?? 0], comparisonRecords);
  const maximum = (volumes, scale) => Math.max(...volumes.map(volume =>
    quantifyVolume(volume ?? 0, scale.volumePerCube, scale.limit).count));
  sharedScale.frameCount = maximum([cityVolume, ...comparisonRecords.map(glacierLoss)], sharedScale);
  const narrativeScales = [
    { ...individualScale, frameCount: maximum([annualResidentWater(zurich, 1)], individualScale) },
    { ...apartmentScale, frameCount: maximum([annualResidentWater(zurich, residentCounts.at(-1))], apartmentScale) },
    cityCubeScale(cityVolume ?? 0),
  ];
  subject.replaceChildren(...residentCounts.map(count => new Option(count, count)));
  subject.value = String(residents);

  story.hidden = false;
  try {
    scene = createCubeScene(stage, { comparisonLimit: sharedScale.limit, orbit });
  } catch {
    stage.hidden = true;
    get('cube-render-status').textContent = 'WebGL is unavailable. The calculated volumes are still shown.';
  }

  story.classList.toggle('has-3d-context', Boolean(scene));
  get('view-controls').hidden = !scene;
  if (scene) bindOrbit(stage.parentElement, orbit, get('reset-orbit'), signal);
  const explorer = mountGlacierExplorer({ get, observations, zurich, scene, signal, formationMode,
    onSelection(glacierId) {
      glacier = glaciers.find(g => g.id === glacierId);
      glacierSelect.value = glacierId;
    },
  });
  bindFormationToggle(get('story-formation'), formationMode, mode => scene?.setFormation(mode), signal);
  function comparisonState() {
    const record = comparisonRecords.find(row => row.glacierId === glacier.id);
    const loss = glacierLoss(record);
    return { loss, cityVolume, scale: sharedScale, volumes: [cityVolume ?? 0, loss ?? 0] };
  }

  function comparisonLayout(progress) {
    story.toggleAttribute('data-comparing', progress > 0);
    story.style.setProperty('--comparison-progress', progress);
  }

  function chapterVolume(index) {
    if (index === 3) {
      const state = comparisonState();
      return { ...state.scale, volume: state.cityVolume, ...quantifyVolume(state.cityVolume ?? 0, state.scale.volumePerCube, state.scale.limit) };
    }
    const scale = narrativeScales[index];
    const volume = index === 2 ? cityVolume : annualResidentWater(zurich, index === 0 ? 1 : residents);
    return { ...scale, volume, ...quantifyVolume(volume ?? 0, scale.volumePerCube) };
  }

  function drawTransition({ fromIndex, fraction }, animateValues = false) {
    story.style.setProperty('--city-emergence', Math.max(0,Math.min(1,fromIndex+fraction-1)));
    scene?.setContext(Math.min(2, fromIndex + fraction), residents);
    if (fromIndex === 3) {
      comparisonLayout(1);
      const state = comparisonState();
      story.style.setProperty('--season-progress', fraction);
      const heading = get('explorer-heading');
      heading.hidden = !fraction;
      if (fraction) {
        const height = heading.offsetHeight + parseFloat(getComputedStyle(heading).marginBottom);
        story.style.setProperty('--season-heading-height', `${height}px`);
      }
      get('season-axis').hidden = !scene || !fraction;
      get('cube-scale-note').textContent = fraction ? 'The annual comparison gives way to the glacier’s winter and summer balances.' : '';
      scene?.scrubSeasons(fraction, state.scale, state.volumes, explorer.preview(glacier.id));
      return;
    }
    story.style.setProperty('--season-progress', 0);
    get('explorer-heading').hidden = true;
    get('season-axis').hidden = true;
    if (fromIndex === 2) {
      const state = comparisonState();
      comparisonLayout(fraction * fraction * (3 - 2 * fraction));
      const composition = stage.parentElement;
      const style = getComputedStyle(composition);
      const share = Number(style.getPropertyValue('--city-stage-share'));
      const sourceWidth = (composition.clientWidth - parseFloat(style.columnGap)) * share;
      const source = chapterVolume(2);
      scene?.scrubComparison(fraction, source, state.scale, state.volumes, sourceWidth / stage.clientHeight);
      get('cube-scale-note').textContent = 'The Zürich pile keeps its cube unit as the glacier comparison enters.';
      return;
    }
    comparisonLayout(0);
    const from = chapterVolume(fromIndex);
    const to = chapterVolume(fromIndex + 1);
    scene?.scrubScale(fraction, from, to, { animateValues });
    if (fraction <= 0 || fraction >= 1) return;
    const note = from.volumePerCube === to.volumePerCube ? 'The household reference scale stays the same as residents are added.'
      : `The story switches from the household reference to the shared Zürich and glacier scale · ${format.format(from.volumePerCube)} → ${format.format(to.volumePerCube)} m³ per cube.`;
    const label = get('cube-scale-note');
    if (label.textContent !== note) label.textContent = note;
  }

  function update(animateReading = false) {
    if (animateReading && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      captionAnimation?.cancel();
      captionAnimation = get('story-controls').animate([{ opacity: 0.62 }, { opacity: 1 }], 220);
    }
    const water = chapter >= 2 ? zurichWater : null;
    scene?.setContext(Math.min(chapter, 2), residents);
    if (chapter === 1) {
      get('chapter-lead').textContent = residents + ' residents use ' + residents + ' times the annual water of one Zürich resident.';

    }
    if (chapter >= 2) {
      get('city-map').textContent = zurich.name;
      get('city-population').textContent = `${format.format(zurich.population)} municipality residents (${zurich.populationYear})`;
    }

    const state = chapter === 3 ? comparisonState() : null;
    get('comparison-reading').hidden = !state;
    get('comparison-values').hidden = !state;
    get('water-reading-label').textContent = chapters[chapter].label;
    if (state) {
      get('glacier-value').textContent = state.loss === null ? 'Unavailable' : format.format(state.loss) + ' m³';
      const ratio = lossRatio(state.loss, state.cityVolume);
      const glacierCubes = quantifyVolume(state.loss ?? 0, state.scale.volumePerCube, state.scale.limit);
      get('comparison-values').textContent = `${glacier.name}: ${state.loss === null ? 'missing observation' : format.format(state.loss) + ' m³ annual net water-equivalent loss'} · hydrological year 2024/25 (ending 2025). ${ratio === null ? 'No loss ratio available.' : 'Glacier loss / city consumption = ' + ratio.toFixed(6) + '×.'} Glacier: ${glacierCubes.count} cubes, ${format.format(glacierCubes.remainder)} m³ remainder. Net loss is neither remaining ice nor measured meltwater runoff.`;
    }
    const scale = chapterVolume(chapter);
    const { volume, volumePerCube, count: cubes, represented, remainder } = scale;
    const basis = water ? `${water.year} · Annual estimate` : 'Per 365-day year';
    get('cube-values').textContent = volume === null ? 'Unavailable' : `${format.format(volume)} m³`;
    get('water-basis').textContent = volume === null ? 'Municipality-wide figure unavailable' : basis;
    get('cube-unit').textContent = water
      ? `Shared Zürich and glacier scale · 1 cube = ${format.format(volumePerCube)} m³ w.e.`
      : `Household reference scale · 1 cube = ${format.format(volumePerCube)} m³ · ${format.format(volumePerCube*1000)} litres`;
    get('unit-remainder').textContent = volume === null ? 'Unavailable' : cubes + ' full cubes + ' + format.format(remainder) + ' m³ remainder';
    get('cube-accounting').textContent = volume === null ? '' : `${cubes} whole cubes represent ${format.format(represented)} m³. Remainder ${format.format(remainder)} m³.`;
    get('water-definition').hidden = !(water || residentIndicator);
    if (water) {
      const qualifier = volume === null ? 'Available source covers' : 'Water coverage';
      get('water-provenance').textContent = `${qualifier}: ${water.scope} · ${water.year} · ${water.measurementType}. ${water.warning}`;
    } else if (residentIndicator) {
      get('water-provenance').textContent = `Illustrative annual use · Zürich’s ${residentIndicator.year} indicator of ${format.format(residentIndicator.litresPerResidentDay)} L per resident per day × 365 days × ${chapter === 0 ? 1 : residents} residents, converted to m³.`;
    }
    const attribution = (water || residentIndicator)?.source;
    if (attribution) {
      const source = get('water-source');
      source.href = attribution.url;
      source.textContent = `Water source · ${attribution.file}`;
    }
    if (transition) {
      drawTransition(transition, true);
    } else {
      comparisonLayout(chapter === 3 ? 1 : 0);
      get('cube-scale-note').textContent = chapter === 3
        ? 'Both piles use this fixed cube unit for every comparison. Remainders below one cube are listed separately.'
        : '';
      scene?.show(state ? state.volumes : [volume ?? 0], scale);
    }
  }

  function activate(index) {
    if (chapter === index) return;
    chapter = index;
    story.dataset.chapter = steps[index].id;
    get('chapter-title').textContent = chapters[index].title;
    story.querySelector('.chapter-index').textContent = index < 4 ? 'Annual water use / Zürich' : 'Seasonal record / GLAMOS';
    get('chapter-lead').textContent = chapters[index].lead;
    get('story-method').open = false;
    contexts.forEach((context, i) => { context.hidden = i !== index; });
    const exploring = index === 4;
    get('explorer-heading').hidden = !exploring;
    get('explorer-readings').hidden = !exploring;
    get('season-axis').hidden = !exploring || stage.hidden;
    get('story-controls').hidden = exploring;
    story.style.setProperty('--season-progress', exploring ? 1 : 0);
    if (exploring) {
      comparisonLayout(0);
      get('comparison-values').hidden = true;
      explorer.enter(seasonalSelection?.id || glacier.id, seasonalSelection?.year);
      seasonalSelection = undefined;
      return;
    }
    subjectControls.hidden = index !== 1;
    update();
  }

  function syncScroll(index, fraction) {
    const next = index < 3 ? chapters[index + 1] : undefined;
    const incoming = Boolean(next && fraction >= 0.5);
    story.toggleAttribute('data-preview', incoming && !matchMedia('(prefers-reduced-motion: reduce)').matches);
    const reveal = incoming ? 0.58 + 0.42 * revealBetween(fraction, 0.5, 0.96) : 0;
    const outgoing = incoming ? 0 : 1 - (next ? 0.42 * revealBetween(fraction, 0.18, 0.5) : 0);
    story.style.setProperty('--incoming', reveal);
    story.style.setProperty('--outgoing', outgoing);
    story.style.setProperty('--context-caption', next ? 1 - revealBetween(fraction, 0.08, 0.32) : 1);
    if (reveal > 0) {
      get('incoming-index').textContent = `0${index + 2} / Water use and scale`;
      get('incoming-title').textContent = next.title;
      get('incoming-lead').textContent = next.lead;
      const scale = index === 2 ? comparisonState().cityVolume : chapterVolume(index + 1).volume;
      get('incoming-reading-label').textContent = index === 2 ? 'Zürich water use' : next.label;
      get('incoming-value').textContent = scale === null ? 'Unavailable' : `${format.format(scale)} m³`;
      get('incoming-basis').textContent = index === 0 ? `${residents} residents · ${residents / 10} floors` : 'Zürich · Annual estimate';
      if (index === 2) {
        const { loss } = comparisonState();
        get('incoming-loss').textContent = loss === null ? 'Unavailable' : `${format.format(loss)} m³`;
      }
    }
    story.toggleAttribute('data-scaling', index < 3 && fraction > 0 && fraction < 1);
    const previous = transition;
    transition = index < 4 && fraction > 0 && fraction < 1 ? { fromIndex: index, fraction } : undefined;

    if (previous && previous.fromIndex !== transition?.fromIndex) {
      drawTransition({ ...previous, fraction: index > previous.fromIndex ? 1 : 0 });
    } else if (!previous && !transition && chapter >= 0 && chapter !== index) {
      drawTransition(index > chapter ? { fromIndex: index - 1, fraction: 1 } : { fromIndex: index, fraction: 0 });
    }

    if (chapter !== index) activate(index);
    else if (transition) drawTransition(transition);
    else if (previous?.fromIndex >= 2) update();
    else if (previous) get('cube-scale-note').textContent = '';
  }

  subject.addEventListener('change', () => {
    residents = Number(subject.value);
    update(true);
  }, { signal });
  glacierSelect.addEventListener('change', () => {
    glacier = glaciers.find(item => item.id === glacierSelect.value);
    update(true);
  }, { signal });
  function stepOption(select, direction) {
    const choices = Array.from(select.options).filter(option => !option.disabled);
    const index = choices.indexOf(select.selectedOptions[0]);
    select.value = choices[(index + direction + choices.length) % choices.length].value;
    select.dispatchEvent(new Event('change'));
  }

  const apartmentPanel = get('chapter-context');
  let lastWheel = -Infinity;
  let horizontalDistance = 0;
  let wheelConsumed = false;
  let wheelSelection;
  const wheelZones = [
    [get('explorer-glacier'), get('explorer-glacier')], [get('explorer-year'), get('explorer-year')],
    [glacierControls, glacierSelect], [subjectControls, subject], [apartmentPanel, subject],
  ];
  for (const [target, select] of wheelZones) {
    target.addEventListener('wheel', event => {
      if ((target === apartmentPanel && chapter !== 1) || event.ctrlKey || !event.cancelable ||
          Math.abs(event.deltaX) <= 1.5 * Math.abs(event.deltaY) || !event.deltaX) return;
      event.preventDefault();
      const selection = select;
      if (event.timeStamp - lastWheel > 180) {
        horizontalDistance = 0;
        wheelConsumed = false;
        wheelSelection = selection;
      }
      lastWheel = event.timeStamp;
      if (wheelConsumed || selection !== wheelSelection) return;
      const deltaMode = event.deltaMode;
      horizontalDistance += event.deltaX * (deltaMode === 1 ? 16 : deltaMode === 2 ? window.innerWidth : 1);
      if (Math.abs(horizontalDistance) >= 12) {
        stepOption(selection, Math.sign(horizontalDistance));
        wheelConsumed = true;
      }
    }, { passive: false, signal });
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
    revealIndividual(t) { const to = chapterVolume(0); scene?.scrubScale(t,{...to,count:0},to); },
    renderer: scene?.renderer,
    limit: sharedScale.limit,
    setVisible: value => scene?.setVisible(value),
    captureComparison() {
      const pose = scene?.captureComparison();
      return pose && { ...pose, id: glacier.id, name: glacier.name };
    },
  };
}

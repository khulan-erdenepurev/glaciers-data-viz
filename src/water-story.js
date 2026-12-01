import { revealBetween } from './narrative-handoff.js';
import { bindOrbit } from './orbit.js';
import { mountGlacierExplorer } from './glacier-explorer.js';
import { cityConsumption } from './swiss-water.js';
import { apartmentScale, cityCubeScale, cubeScale, individualUnit } from './scale-transition.js';
import { quantifyVolume } from './cube-layout.js';
import { createCubeScene } from './cube-scene.js';
import { comparisonScale, glacierLoss, lossRatio } from './comparison.js';
import { glaciers, litresToCubicMetres, waterUseLitres } from './data.js';

const chapters = [
  { title: 'How much water does one person use?', lead: 'See how one Zürich resident’s water use adds up over time.', label: 'Water used' },
  { title: 'When a building shares the tap', lead: 'Add ten residents with every floor and watch water use accumulate.', label: 'Apartment water use' },
  { title: 'Water for an entire city', lead: 'Apply the same water-use rate across the municipality of Zürich.', label: 'Zürich water use' },
  { title: 'City water use. Glacier loss.', lead: 'Compare a municipality’s consumption with a glacier’s annual net loss on the same scale.', label: 'Municipal water use' },
  { title: 'Seasonal glacier balances', lead: 'Follow winter accumulation and summer loss through the observed years.' },
];
const individualScale = cubeScale(individualUnit);
const cityScaleNote = 'City cube units stay fixed across periods for the same city. Changing cities can change the unit.';
const residentCounts = [40, 50, 60, 70, 80];
const format = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 3 });

function makeFigures(container, count, className) {
  while (container.childElementCount > count) container.lastElementChild.remove();
  while (container.childElementCount < count) {
    const figure = document.createElement('span');
    figure.className = className;
    container.append(figure);
  }
}

export function mountWaterStory(cities, observations, orbit) {
  const story = document.querySelector('#story');
  const get = id => story.querySelector(`#${id}`);
  const steps = Array.from(story.querySelectorAll('.story-step'));

  const contexts = ['individual-context', 'apartment-context', 'city-context'].map(get);
  const subjectControls = get('subject-controls');
  const periodControls = get('period-controls');
  const subject = get('story-subject');
  const period = get('story-period');
  const glacierSelect = get('story-glacier');
  const glacierControls = get('glacier-controls');
  glacierSelect.replaceChildren(...glaciers.map(item => new Option(item.name, item.id)));
  const comparisonRecords = observations.filter(row => row.year === 2025);
  let glacier = glaciers[0];
  const stage = get('cube-stage');
  const zurich = cities.find(city => city.municipalityId === '0261');
  const zurichRate = zurich.observations.find(record => record.period === 'daily' && record.litresPerResidentDay !== null);
  const cityName = city => city.name;
  const cityOptions = ['0261', '2701', '0351', '6621', '5586']
    .map(id => cities.find(city => city.municipalityId === id));
  const controller = new AbortController();
  const { signal } = controller;

  let chapter = -1;
  let personDays = 30;
  let sharedDays = 30;
  let residents = 40;
  let city = zurich;
  let scene;
  let transition;
  let captionAnimation;
  let seasonalSelection;
  document.addEventListener('atlaschartselection', event => { seasonalSelection = event.detail; }, { signal });

  const selectedConsumption = (municipality = city) => cityConsumption(municipality, sharedDays === 30 ? 'monthly' : 'annual');
  const annualVolumes = cityOptions.map(item => cityConsumption(item, 'annual').volumeM3).filter(Number.isFinite);
  const sharedScale = comparisonScale(annualVolumes, comparisonRecords);
  // The largest supported controls set the visual envelope for each fixed cube unit.
  const maximum = (volumes, scale) => Math.max(...volumes.map(volume =>
    quantifyVolume(volume, scale.volumePerCube, scale.limit).count));
  sharedScale.frameCount = maximum([...annualVolumes, ...comparisonRecords.map(glacierLoss).filter(Number.isFinite)], sharedScale);
  const annualHousehold = residents =>
    litresToCubicMetres(waterUseLitres(residents, zurichRate?.litresPerResidentDay, 365)) ?? 0;
  const narrativeScales = [
    { ...individualScale, frameCount: maximum([annualHousehold(1)], individualScale) },
    { ...apartmentScale, frameCount: maximum([annualHousehold(residentCounts.at(-1))], apartmentScale) },
    cityCubeScale(cityConsumption(zurich, 'annual').volumeM3 ?? 0),
  ];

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
  const explorer = mountGlacierExplorer({ get, observations, cities: cityOptions, scene, signal,
    onSelection(glacierId, cityId, periodName) {
      glacier = glaciers.find(g => g.id === glacierId);
      glacierSelect.value = glacierId;
      city = cityOptions.find(c => c.municipalityId === cityId);
      sharedDays = periodName === 'annual' ? 365 : 30;
    },
  });
  function comparisonState(municipality = city) {
    const record = comparisonRecords.find(row => row.glacierId === glacier.id);
    const loss = glacierLoss(record);
    const cityVolume = selectedConsumption(municipality).volumeM3;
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
    const volume = index === 2 ? selectedConsumption(zurich).volumeM3
      : litresToCubicMetres(waterUseLitres(index === 0 ? 1 : residents,
        zurichRate?.litresPerResidentDay, index === 0 ? personDays : sharedDays));
    return { ...scale, volume, ...quantifyVolume(volume ?? 0, scale.volumePerCube) };
  }

  function drawTransition({ fromIndex, fraction }, animateValues = false) {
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
      const state = comparisonState(zurich);
      comparisonLayout(fraction * fraction * (3 - 2 * fraction));
      const composition = stage.parentElement;
      const style = getComputedStyle(composition);
      const share = Number(style.getPropertyValue('--city-stage-share'));
      const sourceWidth = (composition.clientWidth - parseFloat(style.columnGap)) * share;
      const source = chapterVolume(2);
      scene?.scrubComparison(fraction, source, state.scale, state.volumes, sourceWidth / stage.clientHeight);
      get('cube-scale-note').textContent = source.volume === null ? 'Municipality water volume unavailable.' : `The city pile regroups from ${format.format(source.volumePerCube)} to ${format.format(state.scale.volumePerCube)} m³ per cube for the comparison.`;
      return;
    }
    comparisonLayout(0);
    const from = chapterVolume(fromIndex);
    const to = chapterVolume(fromIndex + 1);
    scene?.scrubScale(fraction, from, to, { animateValues });
    if (fraction <= 0 || fraction >= 1) return;
    const destination = fromIndex === 0 ? `${residents} residents` : cityName(zurich);
    const ratio = to.volumePerCube / from.volumePerCube;
    const wholeRatio = Math.abs(ratio - Math.round(ratio)) < 1e-8;
    const equivalence = `${wholeRatio ? '' : 'about '}${format.format(ratio)} source cubes`;
    const note = `Scale change · ${format.format(from.volumePerCube)} → ${format.format(to.volumePerCube)} m³ per cube. One larger cube represents the volume of ${equivalence}. ${destination}: ${to.volume === null ? 'municipality volume unavailable' : format.format(to.volume) + ' m³ total'}.`;
    const label = get('cube-scale-note');
    if (label.textContent !== note) label.textContent = note;
  }

  function update(animateReading = false) {
    if (animateReading && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      captionAnimation?.cancel();
      captionAnimation = get('story-controls').animate([{ opacity: 0.62 }, { opacity: 1 }], 220);
    }
    const days = chapter === 0 ? personDays : sharedDays;
    const municipality = chapter >= 2;
    const displayedCity = chapter === 2 ? zurich : city;
    const water = municipality ? selectedConsumption(displayedCity) : null;
    scene?.setContext(Math.min(chapter, 2), residents);
    period.options[1].textContent = municipality ? 'Monthly' : '30-day month';
    period.options[2].textContent = municipality ? 'Yearly' : '365-day year';
    period.value = String(days);
    if (chapter === 1) {
      const floors = residents / 10;
      makeFigures(get('resident-icons'), residents, 'person-glyph');
      makeFigures(get('building-floors'), floors, 'building-floor');
      get('building-caption').textContent = `${residents} residents · ${floors} illustrative floors`;
    }
    if (chapter >= 2) {
      get('city-map').textContent = cityName(displayedCity);
      get('city-population').textContent = `${format.format(displayedCity.population)} municipality residents (${displayedCity.populationYear})`;
    }

    const state = chapter === 3 ? comparisonState() : null;
    get('comparison-reading').hidden = !state;
    get('comparison-values').hidden = !state;
    get('water-reading-label').textContent = chapter === 3 ? cityName(city) + ' water use' : chapters[chapter].label;
    if (state) {
      get('glacier-value').textContent = state.loss === null ? 'Unavailable' : format.format(state.loss) + ' m³';
      const ratio = lossRatio(state.loss, state.cityVolume);
      const glacierCubes = quantifyVolume(state.loss ?? 0, state.scale.volumePerCube, state.scale.limit);
      get('comparison-values').textContent = `${glacier.name}: ${state.loss === null ? 'missing observation' : format.format(state.loss) + ' m³ annual net water-equivalent loss'} · hydrological year 2024/25 (ending 2025). ${ratio === null ? 'No loss ratio available.' : 'Glacier loss / city consumption = ' + ratio.toFixed(6) + '×.'} Glacier: ${glacierCubes.count} cubes, ${format.format(glacierCubes.remainder)} m³ remainder. Net loss is neither remaining ice nor measured meltwater runoff.`;
    }
    const scale = chapterVolume(chapter);
    const { volume, volumePerCube, count: cubes, represented, remainder } = scale;
    const periodName = period.selectedOptions[0].textContent.toLowerCase();
    const basis = !water ? `Per ${periodName}`
      : water.period === 'annual' ? `${water.year} · ${water.kind}`
        : water.kind === 'reported' ? `${water.end ?? water.start} · Observed month`
          : `${water.year} · Monthly average, estimated`;
    get('cube-values').textContent = volume === null ? 'Unavailable' : `${format.format(volume)} m³`;
    get('water-basis').textContent = volume === null ? 'Municipality-wide figure unavailable' : basis;
    get('cube-unit').textContent = `1 cube = ${format.format(volumePerCube)} m³` + (state ? ' w.e. · Shared scale' : '');
    get('cube-accounting').textContent = volume === null ? '' : `${cubes} whole cubes represent ${format.format(represented)} m³. Remainder ${format.format(remainder)} m³.`;
    get('water-definition').hidden = !water;
    if (water) {
      const qualifier = volume === null ? 'Available source covers' : 'Water coverage';
      get('water-provenance').textContent = `${qualifier}: ${water.scope} · ${water.year} · ${water.measurementType}. ${water.warning}`;
      const source = get('water-source');
      source.href = water.source.url;
      source.textContent = `Water source · ${water.source.file}`;
    }
    if (transition) {
      drawTransition(transition, true);
    } else {
      comparisonLayout(chapter === 3 ? 1 : 0);
      get('cube-scale-note').textContent = chapter === 3
        ? 'Both piles use this fixed cube unit for every comparison. Remainders below one cube are listed separately.'
        : chapter === 2 ? cityScaleNote : '';
      scene?.show(state ? state.volumes : [volume ?? 0], scale);
    }
  }

  function activate(index) {
    if (chapter === index) return;
    if (chapter === 2 && index === 3) city = zurich;
    chapter = index;
    story.dataset.chapter = steps[index].id;
    get('chapter-title').textContent = chapters[index].title;
    story.querySelector('.chapter-index').textContent = '0' + (index+1) + (index < 4 ? ' / Water use and scale' : ' / Seasonal record');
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
      explorer.enter(seasonalSelection?.id || glacier.id, city.municipalityId, sharedDays === 30 ? 'monthly' : 'annual', seasonalSelection?.year);
      seasonalSelection = undefined;
      return;
    }
    subjectControls.hidden = index === 0 || index === 2;
    period.options[0].hidden = index !== 0;
    period.options[0].disabled = index !== 0;
    if (index === 1 || index === 3) {
      const label = index === 1 ? 'Residents' : 'City';
      const options = index === 1
        ? residentCounts.map(count => new Option(count, count))
        : cityOptions.map(item => new Option(cityName(item), item.municipalityId));
      get('subject-label').textContent = label;
      subject.replaceChildren(...options);
      subject.value = index === 1 ? String(residents) : city.municipalityId;
    }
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
      const scale = index === 2 ? comparisonState(zurich).cityVolume : chapterVolume(index + 1).volume;
      get('incoming-reading-label').textContent = index === 2 ? 'Zürich water use' : next.label;
      get('incoming-value').textContent = scale === null ? 'Unavailable' : `${format.format(scale)} m³`;
      get('incoming-basis').textContent = index === 0 ? `${residents} residents · ${residents / 10} floors` : `Zürich · ${sharedDays === 30 ? 'Monthly estimate' : 'Yearly estimate'}`;
      if (index === 2) {
        const { loss } = comparisonState(zurich);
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
    else if (previous) get('cube-scale-note').textContent = index === 2 ? cityScaleNote : '';
  }

  subject.addEventListener('change', () => {
    if (chapter === 1) residents = Number(subject.value);
    if (chapter === 3) city = cityOptions.find(item => item.municipalityId === subject.value);
    update(true);
  }, { signal });
  glacierSelect.addEventListener('change', () => {
    glacier = glaciers.find(item => item.id === glacierSelect.value);
    update(true);
  }, { signal });
  period.addEventListener('change', () => {
    const days = Number(period.value);
    if (chapter === 0 || personDays !== 1) personDays = days;
    sharedDays = days === 1 ? 30 : days;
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
    [glacierControls, glacierSelect], [subjectControls, subject], [get('city-map'), period],
    [apartmentPanel, subject], [periodControls, period], [stage, period],
    [get('cube-values'), period], [get('city-population'), period],
  ];
  for (const [target, select] of wheelZones) {
    target.addEventListener('wheel', event => {
      if ((chapter === 4 && target === stage) || (target === apartmentPanel && chapter !== 1) || event.ctrlKey || !event.cancelable ||
          Math.abs(event.deltaX) <= 1.5 * Math.abs(event.deltaY) || !event.deltaX) return;
      event.preventDefault();
      const selection = chapter === 3 && target === stage
        ? (event.clientX < stage.getBoundingClientRect().left + stage.clientWidth / 2 ? subject : glacierSelect) : select;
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

      scene?.dispose();
    });
  }

  return {
    syncScroll,
    renderer: scene?.renderer,
    limit: sharedScale.limit,
    setVisible: value => scene?.setVisible(value),
    captureComparison() {
      const pose = scene?.captureComparison();
      return pose && { ...pose, id: glacier.id, name: glacier.name };
    },
  };
}

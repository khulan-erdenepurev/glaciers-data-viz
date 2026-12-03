import { netHistory, swissDrinkingWater, waterStoryPose } from './atlas-story-data.js';
import { measureCubes } from './cube-layout.js';
import { connectInspection } from './inspection-leader.js';
import { dualVolume, renderVolume } from './volume-format.js';
import { bindFormationToggle } from './formation-mode.js';
import { bindComponentLegend, mountSeasonLegend } from './season-legend.js';
import { defaultExplorerArrangement, defaultMapYear, createGeographicExplorerData, mapVolumePerCube } from './geographic-explorer-data.js';
import { createGeographicExplorerScene } from './geographic-explorer-scene.js';
import geography from '../data/processed/swiss-glacier-map.json';

const units = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6 });
const exactVolume = value => dualVolume(value, { signed: true, exact: true });
const svgNS = 'http://www.w3.org/2000/svg';

export function mountGeographicExplorer(root, observations, story, formationMode) {
  const data = createGeographicExplorerData(geography, observations);
  data.zurich = measureCubes(story.zurich.volumeM3 ?? 0, mapVolumePerCube, Infinity);
  data.swiss = measureCubes(swissDrinkingWater.volumeM3, mapVolumePerCube, Infinity);
  data.waterCapacity = Math.max(data.zurich.slots, data.swiss.slots);
  const state = { year: defaultMapYear, selected: null, mode: defaultExplorerArrangement };
  root.dataset.mapMode = state.mode;
  let pinned = null, hovered = null, activeButton;
  let narrativeChapter;
  let workspaceYear = defaultMapYear;
  let formations = data.formationsFor(state.year);
  let scene, timer;
  const get = selector => root.querySelector(selector);
  const stage = get('.geographic-stage');
  const overlay = get('.geographic-labels');
  const leaders = overlay.querySelector('svg');
  const selector = get('#map-glacier');
  const reset = get('[data-map-reset]');
  const inspector = get('.map-selection-reading');
  const details = get('.map-details');
  const compactViewport = matchMedia('(max-width: 760px)');
  const controller = new AbortController();
  const { signal } = controller;
  const year = get('input[type=range]');
  const play = get('[data-play]');
  const coverage = get('.map-coverage');
  const counts = new Map();
  for (const { year, annual } of observations) {
    if (annual !== null) counts.set(year, (counts.get(year) ?? 0) + 1);
  }

  const labels = new Map(formations.map(({ id, name }, index) => {
    selector.add(new Option(name, id));
    const label = document.createElement('button');
    const title = document.createElement('span');
    const reading = document.createElement('small');
    const marker = document.createElement('span');
    title.textContent = name;
    title.dataset.shortName = ['Aletsch', 'Corbassière', 'Rhône', 'Findelen', 'Otemma'][index];
    marker.textContent = String(index + 1);
    marker.className = 'map-marker-number';
    marker.setAttribute('aria-hidden', 'true');
    label.type = 'button';
    label.append(marker, title, reading);
    label.addEventListener('click', () => {
      if (root.hasAttribute('data-narration')) { pinned = { id, component: 'stock' }; updateInspection(); }
      else focus(id);
    }, { signal });
    overlay.append(label);
    const line = document.createElementNS(svgNS, 'line');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('r', '2.75');
    leaders.append(line, dot);
    return [id, { label, reading, line, dot }];
  }));

  function drawLabels(positions, width, height, revealed) {
    leaders.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const occupied = [];
    const near = positions.toSorted((a, b) => Number(b.id === state.selected) - Number(a.id === state.selected)
      || (a.depth ?? 0) - (b.depth ?? 0));
    for (const { id, x, y } of near) {
      const { label, line, dot } = labels.get(id);
      const inFrame = x >= 0 && x <= width && y >= 0 && y <= height;
      label.hidden = !(revealed && inFrame);
      line.style.display = dot.style.display = label.hidden ? 'none' : '';
      if (label.hidden) continue;
      const w = label.offsetWidth, h = label.offsetHeight;
      const clampX = position => Math.min(width - w - 4, Math.max(4, position));
      let left = clampX(x - w / 2), top = y - h - 13;
      const intersects = box => left < box.left + box.w + 5 && left + w + 5 > box.left &&
        top < box.top + box.h + 5 && top + h + 5 > box.top;
      const safeTop = width <= 620 && left < 156 ? 49 : 5;
      const wantedTop = top;
      for (const box of occupied.toSorted((a, b) => b.top - a.top)) {
        if (intersects(box)) top = box.top - h - 6;
      }
      if (top < safeTop) {
        // Try nearby lanes before hiding a label in a tightly clustered mobile map.
        let placed = false;
        for (const candidate of [wantedTop, y + 12, y + 12 + h, y - 2 * h - 21]) {
          top = Math.min(height - h - 4, Math.max(safeTop, candidate));
          for (const delta of [0, -32, 32, -58, 58, -85, 85]) {
            left = clampX(x - w / 2 + delta);
            if (!occupied.some(intersects)) { placed = true; break; }
          }
          if (placed) break;
        }
        if (!placed) {
          label.hidden = true;
          line.style.display = dot.style.display = 'none';
          continue;
        }
      }
      occupied.push({ left, top, w, h });
      label.style.transform = `translate(${left}px, ${top}px)`;
      line.setAttribute('x1', x);
      line.setAttribute('y1', y);
      line.setAttribute('x2', left + w / 2);
      line.setAttribute('y2', top < y ? top + h : top);
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
    }
  }

  function renderReadings() {
    const seasonYear = `${state.year - 1}/${String(state.year).slice(-2)}`;
    get('[data-map-year]').textContent = seasonYear;
    year.setAttribute('aria-valuetext', `${seasonYear}, ${counts.get(state.year) ?? 0} glacier${counts.get(state.year) === 1 ? '' : 's'} observed`);
    coverage.style.setProperty('--playhead', (state.year - +year.min) / (+year.max - +year.min));
    get('.map-reading').textContent = `${counts.get(state.year) ?? 0} of ${formations.length} glaciers observed`;
    get('tbody').replaceChildren(...formations.map(({ name, seasons, annual, area, stock }) => {
      const row = document.createElement('tr');
      const title = document.createElement('th');
      title.scope = 'row';
      title.textContent = name;
      row.append(title);
      for (const value of [...seasons.map(({ volume }) => exactVolume(volume)), exactVolume(annual), area ?? 'Unavailable', dualVolume(stock.volume, { exact: true })]) {
        row.insertCell().textContent = value;
      }
      return row;
    }));
    for (const { id, name, annual, seasons, stock } of formations) {
      const { label, reading } = labels.get(id);
      const missing = seasons.every(({ volume }) => volume === null);
      reading.textContent = missing ? 'No observation' : annual === null ? 'Net unavailable' : `Net ${dualVolume(annual, { signed: true })}`;
      label.dataset.missing = String(missing);
      label.setAttribute('aria-label', missing ? `${name}, no observation` : name);
      label.setAttribute('aria-pressed', String(id === state.selected));
    }

    updateInspection();
    const item = formations.find(({ id }) => id === state.selected);
    inspector.hidden = !item;
    if (!item) return;
    get('[data-map-focus-name]').textContent = item.name;
    for (const [key, value] of [['winter', item.seasons[0].volume], ['summer', item.seasons[1].volume], ['net', item.annual], ['stock', item.stock.volume]]) {
      renderVolume(get(`[data-map-${key}]`), value, { signed: key !== 'stock' });
    }
    for (const { season, volume, count, remainder } of item.seasons) {
      get(`[data-map-${season}-cubes]`).textContent = volume === null ? '' :
        `${units.format(count)} whole · ${dualVolume(remainder, { exact: true })} partial`;
    }
    get('[data-map-area]').textContent = item.area === null ? 'Unavailable' : `${item.area} km²`;
  }

  year.min = Math.min(...observations.map(item => item.year));
  year.max = Math.max(...observations.map(item => item.year));
  year.value = state.year;
  function drawNetHistory() {
    const history = netHistory(observations, state.selected, +year.min, +year.max);
    const extent = Math.max(1, ...history.map(item => Math.abs(item.value ?? 0)));
    const bars = history.map(({ value, year, count }) => {
      const mark = document.createElement('i');
      const range = value === null ? 0 : Math.max(3, Math.abs(value) / extent * 46);
      mark.style.height = range + '%';
      mark.dataset.gap = String(value === null);
      mark.dataset.sign = value >= 0 ? 'positive' : 'negative';
      mark.title = `${year} · ${value === null ? 'No observation' : dualVolume(value, { signed: true })} · ${count} observed`;
      return mark;
    });
    coverage.replaceChildren(...bars);
    get('#map-coverage-note').textContent = state.selected
      ? 'Selected glacier · gaps are unobserved'
      : 'Available glaciers summed · gaps are unobserved';
  }
  drawNetHistory();
  get('[data-first]').textContent = year.min;
  get('[data-last]').textContent = year.max;
  const legend = get('[data-map-legend]');
  mountSeasonLegend(legend);
  const leader = connectInspection(stage, legend);
  const renderInspection = bindComponentLegend(legend, component => {
    const id = state.selected || formations.find(item => item.stock.volume !== null)?.id || formations[0].id;
    const same = pinned?.component === component && pinned.id === id;
    pinned = same ? null : { id, component };
    hovered = null;
    renderReadings();
  }, signal);

  function updateInspection() {
    const part = hovered || pinned;
    const item = formations.find(formation => formation.id === part?.id);
    const encoding = part?.component === 'stock' ? item?.stock : item?.seasons.find(s => s.season === part?.component);
    activeButton = renderInspection(part?.component, item?.name, encoding);
    scene?.inspect(part);
  }
  bindFormationToggle(root, formationMode, mode => scene?.setFormation(mode), signal);

  function stop() {
    clearInterval(timer);
    timer = undefined;
    play.textContent = 'Play history';
  }
  function setYear(value) {
    state.year = Math.max(+year.min, Math.min(+year.max, Number(value)));
    year.value = state.year;
    formations = data.formationsFor(state.year);
    scene?.show(formations);
    renderReadings();
  }
  function focus(id) {
    state.selected = id || null;
    selector.value = id || '';
    if (pinned && state.selected) pinned.id = state.selected;
    scene?.focus(state.selected);
    if (state.selected) inspector.open = !compactViewport.matches;
    drawNetHistory();
    renderReadings();
  }
  for (const link of root.querySelectorAll('[data-seasonal-detail], [data-arena-detail]')) {
    link.addEventListener('click', () => {
      const event = link.hasAttribute('data-arena-detail') ? 'atlasarenaselection' : 'atlaschartselection';
      document.dispatchEvent(new CustomEvent(event, { detail: { id: state.selected, year: state.year } }));
      get('.exploration-menu').open = false;
    }, { signal });
  }
  selector.addEventListener('change', () => focus(selector.value), { signal });
  reset.addEventListener('click', () => scene?.reset(), { signal });
  compactViewport.addEventListener('change', event => {
    if (state.selected) inspector.open = !event.matches;
  }, { signal });
  for (const [panel, neighbour] of [[inspector, details], [details, inspector]]) {
    panel.addEventListener('toggle', () => {
      if (panel.open) neighbour.open = false;
    }, { signal });
  }
  for (const button of root.querySelectorAll('button[data-map-mode]')) {
    button.addEventListener('click', () => {
      const mode = button.dataset.mapMode;
      if (mode === state.mode) return;
      state.mode = root.dataset.mapMode = mode;
      for (const option of root.querySelectorAll('button[data-map-mode]')) {
        option.setAttribute('aria-pressed', String(option === button));
      }
      scene?.setMode(mode);
    }, { signal });
  }

  year.addEventListener('input', () => {
    stop();
    setYear(year.value);
  }, { signal });
  coverage.addEventListener('click', event => {
    const rect = coverage.getBoundingClientRect();
    const years = +year.max - +year.min + 1;
    stop();
    setYear(+year.min + Math.floor((event.clientX - rect.left) / rect.width * years));
  }, { signal });
  get('.history-control').addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    stop();
    setYear(state.year + Math.sign(event.deltaX));
  }, { passive: false, signal });
  get('[data-restart]').addEventListener('click', () => {
    stop();
    setYear(year.min);
  }, { signal });
  play.addEventListener('click', () => {
    if (timer) return stop();
    if (state.year === +year.max) setYear(year.min);
    play.textContent = 'Pause';
    timer = setInterval(() => {
      setYear(state.year + 1);
      if (state.year >= +year.max) stop();
    }, 600);
  }, { signal });

  const full = get('[data-map-full]');
  function fullscreen(active) {
    root.classList.toggle('full-map', active);
    full.textContent = active ? 'Exit full screen' : 'Full screen';
    full.setAttribute('aria-pressed', String(active));
  }
  function exitFullscreen() {
    if (document.fullscreenElement === root) void document.exitFullscreen();
    fullscreen(false);
  }
  full.addEventListener('click', async () => {
    if (root.classList.contains('full-map')) return exitFullscreen();
    fullscreen(true);
    try { await root.requestFullscreen(); } catch { /* The viewport mode also works without the Fullscreen API. */ }
  }, { signal });
  document.addEventListener('fullscreenchange', () => fullscreen(document.fullscreenElement === root), { signal });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && root.classList.contains('full-map')) exitFullscreen();
  }, { signal });
  document.addEventListener('atlaschapter', event => {
    if (event.detail !== 'glacier-map') {
      stop();
      exitFullscreen();
    }
  }, { signal });
  renderReadings();

  let attempted = false;
  function start() {
    if (attempted) return;
    attempted = true;
    try {
      if (!story.renderer) throw new Error('WebGL renderer unavailable');
      scene = createGeographicExplorerScene(stage, data, drawLabels, story.renderer, anchor => leader(anchor, activeButton));
      scene.setFormation(formationMode.current, true);
      scene.setMode(state.mode);
      scene.show(formations);
      if (state.selected) scene.focus(state.selected);
      const canvas = story.renderer.domElement;
      let down, lastProbe = -Infinity;
      canvas.addEventListener('pointerdown', event => {
        down = stage.contains(canvas) && event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
      }, { signal });
      canvas.addEventListener('pointermove', event => {
        if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down = null;
        if (event.buttons && hovered) { hovered = null; updateInspection(); }
        if (event.buttons || event.pointerType !== 'mouse' || !stage.contains(canvas) || event.timeStamp - lastProbe < 90) return;
        lastProbe = event.timeStamp;
        const hit = scene.pick(event);
        if (hit?.id === hovered?.id && hit?.component === hovered?.component) return;
        hovered = hit || null;
        canvas.style.cursor = hovered ? 'pointer' : '';
        updateInspection();
      }, { signal });
      canvas.addEventListener('pointerleave', () => {
        hovered = null;
        updateInspection();
      }, { signal });
      canvas.addEventListener('pointercancel', () => { down = null; }, { signal });
      canvas.addEventListener('click', event => {
        if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
        down = null;
        const hit = scene.pick(event);
        if (!hit) return;
        pinned = hit;
        if (root.hasAttribute('data-narration')) updateInspection();
        else focus(hit.id);
      }, { signal });
      reset.disabled = false;
    } catch (error) {
      console.warn('Glacier Explorer WebGL initialization failed', error);
      stage.hidden = true;
      get('[data-map-fallback]').hidden = false;
      details.open = true;
    }
  }

  if (import.meta.hot) import.meta.hot.dispose(() => {
    stop();
    controller.abort();
    scene?.dispose();
  });
  const storyHeader = get('.narrative-water-header');
  const storyReadings = get('.narrative-water-readings');
  const waterTitle = storyHeader.querySelector('h2');
  const waterMeta = {
    city: ['02 / Zürich', 'A year of water in Zürich.', 'Estimate based on the 2023 daily rate and the 2025 municipal population.'],
    switzerland: ['03 / Switzerland', 'A year of water in Switzerland.', 'Public drinking-water production in 2024. Private self-supply is excluded.'],
    comparison: ['04 / Water and ice', 'One city vs. five glaciers.', 'Zürich’s annual water use alongside ice stocks and seasonal changes in 2024/25.'],
  };
  renderVolume(get('[data-story-water="zurich"] strong'), story.zurich.volumeM3);
  renderVolume(get('[data-story-water="swiss"] strong'), swissDrinkingWater.volumeM3);
  const swissReading = get('[data-story-water="swiss"]');
  const cityReading = get('[data-story-water="zurich"]');
  const waterSource = get('[data-story-water-source]');
  cityReading.firstElementChild.textContent = `Zürich / ${story.zurich.year} annual estimate`;
  get('[data-story-water-exact]').textContent = `${dualVolume(story.zurich.volumeM3, { exact: true })} · ${units.format(data.zurich.count)} full cubes + ${dualVolume(data.zurich.remainder, { exact: true })} in the outlined cell.`;
  get('[data-story-city-source]').href = story.zurich.source.url;
  waterSource.href = swissDrinkingWater.source;
  return function updateMap(chapter, progress = 0) {
    if (!chapter) {
      scene?.setVisible(false);
      return;
    }
    const active = chapter === 'glacier-map';
    const changed = narrativeChapter !== chapter;
    if (changed && narrativeChapter === 'glacier-map') {
      workspaceYear = state.year;
      stop();
    }
    narrativeChapter = chapter;
    root.toggleAttribute('data-narration', !active);
    root.dataset.mapMode = active ? state.mode : 'comparison';
    root.dataset.narrativeChapter = chapter;
    storyHeader.hidden = storyReadings.hidden = active;
    get('.geographic-header').hidden = !active;
    if (changed && !active) {
      const [index, title, lead] = waterMeta[chapter];
      storyHeader.querySelector('.chapter-index').textContent = index;
      waterTitle.textContent = title;
      get('.narrative-water-lead').textContent = lead;
      setYear(defaultMapYear);
      scene?.focus(null);
    } else if (changed && active) {
      setYear(workspaceYear);
      scene?.focus(state.selected);
    }
    start();
    const pose = active ? null : waterStoryPose(chapter, progress);
    if (pose) {
      root.style.setProperty('--story-handoff', pose.stage === 'explore' ? pose.reveal : 0);
      cityReading.style.opacity = pose.city;
      swissReading.hidden = chapter === 'comparison';
      swissReading.style.opacity = pose.swiss;
      waterSource.hidden = chapter !== 'switzerland';
    }
    scene?.setVisible(true);
    scene?.enter(pose, active);
  };
}

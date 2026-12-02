import { bindFormationToggle } from './formation-mode.js';
import { mountSeasonLegend } from './season-legend.js';
import { defaultMapYear, createGeographicExplorerData, mapVolumePerCube } from './geographic-explorer-data.js';
import { createGeographicExplorerScene } from './geographic-explorer-scene.js';
import { handoffProgress, revealBetween } from './narrative-handoff.js';
import geography from '../data/processed/swiss-glacier-map.json';

const units = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6 });
const signed = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6, signDisplay: 'exceptZero' });
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const volumeLabel = volume => volume === null ? 'Unavailable' : signed.format(volume);
const svgNS = 'http://www.w3.org/2000/svg';

export function mountGeographicExplorer(root, observations, story, formationMode) {
  const data = createGeographicExplorerData(geography, observations);
  data.storyCapacity = story.limit;
  const state = { year: defaultMapYear, selected: null, mode: 'map' };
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
    marker.textContent = String(index + 1);
    marker.className = 'map-marker-number';
    marker.setAttribute('aria-hidden', 'true');
    label.type = 'button';
    label.append(marker, title, reading);
    label.addEventListener('click', () => focus(id), { signal });
    overlay.append(label);
    const line = document.createElementNS(svgNS, 'line');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('r', '2.75');
    leaders.append(line, dot);
    return [id, { label, reading, line, dot }];
  }));

  function drawLabels(positions, width, height, progress, handoff) {
    leaders.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const visible = positions.filter(({ id, x, y }) => {
      const entry = labels.get(id);
      const inFrame = x >= 0 && x <= width && y >= 0 && y <= height;
      const visible = !handoff || (id === handoff.id ? handoff.progress > 0.16 : handoff.progress > 0.76);
      entry.label.hidden = !(inFrame && visible);
      entry.line.style.display = entry.dot.style.display = inFrame && visible ? '' : 'none';
      return inFrame && visible;
    });
    const ordered = visible.toSorted((a, b) => a.x - b.x);
    const labelTravel = handoff ? 1 - revealBetween(handoff.progress, 0.71, 1) : progress;
    const docked = new Map();
    for (const { id, x, y } of ordered) {
      const { label } = labels.get(id);
      const w = label.offsetWidth, h = label.offsetHeight;
      const left = Math.min(width - w - 6, Math.max(6, x - w / 2));
      let top = Math.max(4, y - h - (width <= 620 ? 10 : 22));
      if (width > 620 && labelTravel > 0) {
        const above = [...docked.values()].filter(box => left < box.left + box.w + 4 && left + w + 4 > box.left);
        for (const box of above.toSorted((a, b) => b.top - a.top)) {
          if (top >= box.top + box.h + 4 || top + h + 4 <= box.top) continue;
          top = Math.max(4, box.top - h - 4);
        }
      }
      docked.set(id, { left, top, w, h });
    }
    const split = ordered.length === labels.size ? 3 : ordered.filter(point => point.x < width / 2).length;
    for (const [side, right] of [[ordered.slice(0, split), false], [ordered.slice(split), true]]) {
      let bottom = 14;
      side.sort((a, b) => a.y - b.y).forEach(({ id, x, y }, index) => {
        const { label, line, dot } = labels.get(id);
        const { left: fittedX, top: dockedY, w, h } = docked.get(id);
        const margin = width > 760 ? 22 : 8;
        const leftRail = right ? width - w - margin : margin;
        const railEnd = height - (width > 760 ? 118 : 84);
        const topRail = Math.max(bottom, Math.min(y - h / 2, railEnd - (side.length - index) * (h + 8)));
        bottom = topRail + h + 8;
        const left = width <= 620 ? fittedX : leftRail + (fittedX - leftRail) * labelTravel;
        const top = width <= 620 ? dockedY : topRail + (dockedY - topRail) * labelTravel;
        label.style.transform = `translate(${left}px, ${top}px)`;
        line.setAttribute('x1', x);
        line.setAttribute('y1', y);
        line.setAttribute('x2', left + (right ? w * labelTravel / 2 : w * (1 - labelTravel / 2)));
        line.setAttribute('y2', top + h / 2);
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', y);
      });
    }
  }

  function renderReadings() {
    const seasonYear = `${state.year - 1}/${String(state.year).slice(-2)}`;
    get('[data-map-year]').textContent = seasonYear;
    year.setAttribute('aria-valuetext', `${seasonYear}, ${counts.get(state.year) ?? 0} glacier${counts.get(state.year) === 1 ? '' : 's'} observed`);
    coverage.style.setProperty('--playhead', (state.year - +year.min) / (+year.max - +year.min));
    get('.map-reading').textContent = `${counts.get(state.year) ?? 0} of ${formations.length} glaciers observed`;
    get('tbody').replaceChildren(...formations.map(({ name, seasons, annual, area }) => {
      const row = document.createElement('tr');
      const title = document.createElement('th');
      title.scope = 'row';
      title.textContent = name;
      row.append(title);
      for (const value of [...seasons.map(({ volume }) => volumeLabel(volume)), volumeLabel(annual), area ?? 'Unavailable']) {
        row.insertCell().textContent = value;
      }
      return row;
    }));
    for (const { id, name, annual, seasons } of formations) {
      const { label, reading } = labels.get(id);
      const missing = seasons.every(({ volume }) => volume === null);
      reading.textContent = missing ? 'No observation' : annual === null ? 'Net unavailable' : `${compact.format(annual)} m³ net`;
      label.dataset.missing = String(missing);
      label.setAttribute('aria-label', missing ? `${name}, no observation` : name);
      label.setAttribute('aria-pressed', String(id === state.selected));
    }

    const item = formations.find(({ id }) => id === state.selected);
    inspector.hidden = !item;
    if (!item) return;
    get('[data-map-focus-name]').textContent = item.name;
    for (const [key, value] of [['winter', item.seasons[0].volume], ['summer', item.seasons[1].volume], ['net', item.annual]]) {
      get(`[data-map-${key}]`).textContent = value === null ? 'Unavailable' : `${volumeLabel(value)} m³ w.e.`;
    }
    for (const { season, volume, count, remainder } of item.seasons) {
      get(`[data-map-${season}-cubes]`).textContent = volume === null ? '' :
        `${units.format(count)} whole · ${units.format(remainder)} m³ partial`;
    }
    get('[data-map-area]').textContent = item.area === null ? 'Unavailable' : `${item.area} km²`;
  }

  year.min = Math.min(...observations.map(item => item.year));
  year.max = Math.max(...observations.map(item => item.year));
  year.value = state.year;
  for (let end = +year.min; end <= +year.max; end++) {
    const count = counts.get(end) ?? 0;
    const mark = document.createElement('i');
    mark.style.height = count ? (count / formations.length * 100) + '%' : '';
    mark.dataset.gap = String(count === 0);
    mark.title = `${end} · ${count} of ${formations.length} glaciers observed`;
    coverage.append(mark);
  }
  get('[data-first]').textContent = year.min;
  get('[data-last]').textContent = year.max;
  mountSeasonLegend(get('[data-map-legend]'));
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
    scene?.focus(state.selected);
    if (state.selected) inspector.open = !compactViewport.matches;
    renderReadings();
  }
  get('[data-seasonal-detail]').addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('atlaschartselection', {
      detail: { id: state.selected, year: state.year },
    }));
  }, { signal });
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
      scene = createGeographicExplorerScene(stage, data, drawLabels, story.renderer);
      scene.setFormation(formationMode.current, true);
      if (state.mode !== 'map') scene.setMode(state.mode);
      scene.show(formations);
      if (state.selected) scene.focus(state.selected);
      const canvas = story.renderer.domElement;
      let down;
      canvas.addEventListener('pointerdown', event => {
        down = stage.contains(canvas) && event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
      }, { signal });
      canvas.addEventListener('pointermove', event => {
        if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down = null;
      }, { signal });
      canvas.addEventListener('pointercancel', () => { down = null; }, { signal });
      canvas.addEventListener('click', event => {
        if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
        down = null;
        const id = scene.pick(event);
        if (id) focus(id);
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
  const note = get('.handoff-note');
  let guide;
  return function updateMap(progress, active, source) {
    if (!progress && !active) {
      scene?.setVisible(false);
      guide = undefined;
      return;
    }
    start();
    if (source && source !== guide) {
      guide = source;
      state.mode = root.dataset.mapMode = 'map';
      for (const button of root.querySelectorAll('button[data-map-mode]')) {
        button.setAttribute('aria-pressed', String(button.dataset.mapMode === 'map'));
      }
      state.selected = source.id;
      selector.value = source.id;
      inspector.open = false;
      details.open = false;
      note.textContent = `${source.name} · Annual net loss → seasonal balances · Same unit · ${units.format(mapVolumePerCube)} m³ w.e. per cube`;
      scene?.setMode('map');
      setYear(defaultMapYear);
    }
    scene?.setVisible(true);
    scene?.enter(progress, source, active);
    const passage = handoffProgress(progress);
    const showingNote = !active && source && progress > 0.13;
    note.hidden = !showingNote;
    if (showingNote) {
      note.style.opacity = String(passage.boundary * (1 - passage.workspace));
    }
  };

}

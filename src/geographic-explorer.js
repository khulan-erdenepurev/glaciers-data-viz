import { defaultMapYear, createGeographicExplorerData, mapVolumePerCube } from './geographic-explorer-data.js';
import { createGeographicExplorerScene } from './geographic-explorer-scene.js';
import geography from '../data/processed/swiss-glacier-map.json';

const signed = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 3, signDisplay: 'exceptZero' });
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const volumeLabel = volume => volume === null ? 'Unavailable' : signed.format(volume);
const svgNS = 'http://www.w3.org/2000/svg';

export function mountGeographicExplorer(root, observations) {
  const data = createGeographicExplorerData(geography, observations);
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

  function drawLabels(positions, width, height, progress) {
    leaders.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const visible = positions.filter(({ id, x, y }) => {
      const entry = labels.get(id);
      const inFrame = x >= 0 && x <= width && y >= 0 && y <= height;
      entry.label.hidden = !inFrame;
      entry.line.style.display = entry.dot.style.display = inFrame ? '' : 'none';
      return inFrame;
    });
    const ordered = visible.toSorted((a, b) => a.x - b.x);
    const split = ordered.length === labels.size ? 3 : ordered.filter(point => point.x < width / 2).length;
    for (const [side, right] of [[ordered.slice(0, split), false], [ordered.slice(split), true]]) {
      let bottom = 14;
      side.sort((a, b) => a.y - b.y).forEach(({ id, x, y }, index) => {
        const { label, line, dot } = labels.get(id);
        const w = label.offsetWidth, h = label.offsetHeight;
        const margin = width > 760 ? 22 : 8;
        const leftRail = right ? width - w - margin : margin;
        const railEnd = height - (width > 760 ? 118 : 84);
        const topRail = Math.max(bottom, Math.min(y - h / 2, railEnd - (side.length - index) * (h + 8)));
        bottom = topRail + h + 8;
        const fittedX = Math.min(width - w - 6, Math.max(6, x - w / 2));
        const left = width <= 620 ? fittedX : leftRail + (fittedX - leftRail) * progress;
        const dockedY = Math.max(4, y - h - (width <= 620 ? 10 : 22));
        const top = width <= 620 ? dockedY : topRail + (dockedY - topRail) * progress;
        label.style.transform = `translate(${left}px, ${top}px)`;
        line.setAttribute('x1', x);
        line.setAttribute('y1', y);
        line.setAttribute('x2', left + (right ? w * progress / 2 : w * (1 - progress / 2)));
        line.setAttribute('y2', top + h / 2);
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', y);
      });
    }
  }

  function renderReadings() {
    const seasonYear = `${state.year - 1}/${String(state.year).slice(-2)}`;
    get('[data-map-year]').textContent = seasonYear;
    year.setAttribute('aria-valuetext', `${seasonYear}, ${counts.get(state.year) ?? 0} glaciers observed`);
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
  get('[data-map-unit]').textContent = new Intl.NumberFormat('en-CH').format(mapVolumePerCube);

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
  let stageVisible = false;
  document.addEventListener('atlasmapvisibility', event => {
    stageVisible = event.detail;
    scene?.setVisible(stageVisible);
  }, { signal });
  renderReadings();

  const start = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    start.disconnect();
    try {
      scene = createGeographicExplorerScene(stage, data, drawLabels);
      if (state.mode !== 'map') scene.setMode(state.mode);
      scene.setVisible(stageVisible);
      scene.show(formations);
      if (state.selected) scene.focus(state.selected);
      const canvas = stage.querySelector('canvas');
      let down;
      canvas.addEventListener('pointerdown', event => {
        down = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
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
  });
  start.observe(stage);

  if (import.meta.hot) import.meta.hot.dispose(() => {
    start.disconnect();
    stop();
    controller.abort();
    scene?.dispose();
  });
}

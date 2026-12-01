import { defaultMapYear, createGeographicExplorerData, mapVolumePerCube } from './geographic-explorer-data.js';
import { bindOrbit, createOrbit } from './orbit.js';
import { createGeographicExplorerScene } from './geographic-explorer-scene.js';
import geography from '../data/processed/swiss-glacier-map.json';
import './geographic-explorer.css';

const signed = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 3, signDisplay: 'exceptZero' });
const volumeLabel = volume => volume === null ? 'Unavailable' : signed.format(volume);
const svgNS = 'http://www.w3.org/2000/svg';

export function mountGeographicExplorer(root, observations) {
  const data = createGeographicExplorerData(geography, observations);
  const state = { year: defaultMapYear, selected: null, orbit: createOrbit() };
  let formations = data.formationsFor(state.year);
  const stage = root.querySelector('.geographic-stage');
  const overlay = root.querySelector('.geographic-labels');
  const leaders = overlay.querySelector('svg');
  const reset = root.querySelector('[data-map-reset]');
  const controller = new AbortController();
  const labels = new Map(formations.map(({ id, name }) => {
    const label = document.createElement('button');
    label.type = 'button';
    label.textContent = name;
    label.addEventListener('click', () => focus(id), {signal:controller.signal});
    overlay.append(label);
    const line = document.createElementNS(svgNS, 'line');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('r', '2.25');
    leaders.append(line, dot);
    return [id, { label, line, dot }];
  }));

  function drawLabels(positions, width, height) {
    leaders.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const center = width / 2;
    const dimensions = new Map([...labels].map(([id, { label }]) => [id, [label.offsetWidth, label.offsetHeight]]));
    const sorted = [...positions].sort((a, b) => a.x - b.x);
    // Route labels to two columns in projected order, leaving every formation
    // in its original position. Leaders move with the orbit.
    const split = Math.max(2, Math.min(3, sorted.filter(point => point.x < center).length));
    [sorted.slice(0, split), sorted.slice(split)].forEach((side, index) => {
      const right = Boolean(index);
      const labelSpacing = 6;
      const totalHeight = side.reduce((sum, point) => sum + dimensions.get(point.id)[1] + labelSpacing, 0);
      let previousBottom = width < 560 && right ? height - totalHeight - 8 : 8;
      side.sort((a, b) => a.y - b.y).forEach(({ id, x, y }, row) => {
        const { label, line, dot } = labels.get(id);
        const margin = Math.max(10, (width - 1010) / 2);
        const [labelWidth, labelHeight] = dimensions.get(id);
        const rowsBelow = side.length - row - 1;
        let top = Math.max(previousBottom, Math.min(y - labelHeight / 2,
          height - 10 - labelHeight - rowsBelow * 47));
        let left = right ? width - margin - labelWidth : margin;
        if (width < 560) {
          top = previousBottom;
          left = right ? width - labelWidth - 8 : 8;
        }
        label.style.transform = `translate(${left}px, ${top}px)`;
        previousBottom = top + labelHeight + labelSpacing;
        line.setAttribute('x1', x);
        line.setAttribute('y1', y);
        line.setAttribute('x2', right ? left : left + labelWidth);
        line.setAttribute('y2', top + labelHeight / 2);
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', y);
      });
    });
  }

  function renderReadings() {
    root.querySelector('[data-map-year]').textContent = `${state.year - 1}/${String(state.year).slice(-2)}`;
    root.querySelector('[data-map-unit]').textContent = new Intl.NumberFormat('en-CH').format(mapVolumePerCube);
    root.querySelector('tbody').replaceChildren(...formations.map(({ name, seasons, annual, area }) => {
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

    for (const item of formations) {
      const label = labels.get(item.id).label;
      label.textContent = item.name + (item.annual === null ? ' · No record' : '');
    }
    root.querySelector('[data-end]').textContent = state.year;
    const item = formations.find(item => item.id === state.selected);
    root.querySelector('.map-reading').textContent = item ? item.name + ' · Winter ' + volumeLabel(item.seasons[0].volume) +
      ' · Summer ' + volumeLabel(item.seasons[1].volume) + ' · Annual ' + volumeLabel(item.annual) + ' m³ w.e. · ' + (item.area ?? 'Unavailable') + ' km²' :
      formations.filter(item => item.annual !== null).length + ' of 5 glaciers observed';
  }

  let scene, timer, entryProgress = 1;
  document.addEventListener('atlasmapentry', event => {
    entryProgress = event.detail;
    scene?.enter(entryProgress, document.querySelector('#explorer-glacier').value);
  }, {signal:controller.signal});
  const {signal} = controller;
  const year = root.querySelector('input[type=range]');
  year.min = Math.min(...observations.map(item => item.year));
  year.max = Math.max(...observations.map(item => item.year));
  year.value = state.year;
  const coverage = root.querySelector('.map-coverage');
  for (let end = +year.min; end <= +year.max; end++) {
    const count = observations.filter(row => row.year === end && row.annual !== null).length;
    const mark = document.createElement('i');
    mark.style.height = (count * 20) + '%';
    coverage.append(mark);
  }
  root.querySelector('[data-first]').textContent = year.min;
  root.querySelector('[data-last]').textContent = year.max;
  const play = root.querySelector('[data-play]');
  function stop() { clearInterval(timer); timer = undefined; play.textContent = 'Play history'; }
  function setYear(value) {
    state.year = Number(value);
    year.value = value;
    formations = data.formationsFor(state.year);
    scene?.show(formations);
    renderReadings();
  }
  function focus(id) {
    state.selected = id;
    scene?.focus(id);
    root.querySelector('[data-map-overview]').hidden = !id;
    for (const [key,{label}] of labels) label.setAttribute('aria-pressed',String(key === id));
    renderReadings();
  }
  const expand = root.querySelector('[data-map-expand]'), full = root.querySelector('[data-map-full]');
  expand.addEventListener('click', () => {
    const expanded = root.classList.toggle('expanded');
    expand.textContent = expanded ? 'Compact view' : 'Expand view';
    expand.setAttribute('aria-pressed',String(expanded));
  }, {signal});
  function fullscreen(active) {
    root.classList.toggle('full-map',active);
    full.textContent = active ? 'Exit full screen' : 'Full screen';
  }
  full.addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (root.classList.contains('full-map')) fullscreen(false);
    else {
      fullscreen(true);
      try { await root.requestFullscreen(); } catch { /* Viewport expansion on embedded browsers. */ }
    }
  },{signal});
  document.addEventListener('fullscreenchange',()=>fullscreen(document.fullscreenElement === root),{signal});
  document.addEventListener('keydown',event=>{ if(event.key==='Escape') fullscreen(false); },{signal});
  year.addEventListener('input',()=>{ stop(); setYear(year.value); },{signal});
  year.addEventListener('wheel',event=>{
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    const next = Math.max(+year.min, Math.min(+year.max,state.year+Math.sign(event.deltaX)));
    stop(); setYear(next);
  },{passive:false,signal});
  play.addEventListener('click',()=>{
    if(timer) return stop();
    if(state.year === +year.max) setYear(year.min);
    play.textContent='Pause';
    timer=setInterval(()=>{setYear(state.year+1); if(state.year >= +year.max) stop();},600);
  },{signal});
  document.addEventListener('atlaschapter',event=>{if(event.detail!=='glacier-map') {stop(); fullscreen(false);}}, {signal});
  root.querySelector('[data-map-overview]').addEventListener('click',()=>focus(null),{signal});
  overlay.removeAttribute('aria-hidden');
  renderReadings();
  const start = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    start.disconnect();
    try {
      scene = createGeographicExplorerScene(stage, data, state.orbit, drawLabels);
      scene.show(formations);
      scene.enter(entryProgress, document.querySelector("#explorer-glacier").value);
      bindOrbit(stage, state.orbit, reset, controller.signal);
      stage.addEventListener('click',event=>{
        if(event.target.closest('button')) return;
        const id = scene.pick(event);
        if(id) focus(id);
      },{signal});
      reset.disabled = false;
    } catch {
      stage.hidden = true;
      root.querySelector('[data-map-fallback]').hidden = false;
      root.querySelector('details').open = true;
    }
  }, { rootMargin: '120px' });
  start.observe(stage);

  if (import.meta.hot) import.meta.hot.dispose(() => {
    start.disconnect();
    stop();
    controller.abort();
    scene?.dispose();
  });
}

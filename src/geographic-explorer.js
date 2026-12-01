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
  const state = { year: defaultMapYear, orbit: createOrbit() };
  const formations = data.formationsFor(state.year);
  const stage = root.querySelector('.geographic-stage');
  const overlay = root.querySelector('.geographic-labels');
  const leaders = overlay.querySelector('svg');
  const reset = root.querySelector('[data-map-reset]');
  const controller = new AbortController();
  const labels = new Map(formations.map(({ id, name }) => {
    const label = document.createElement('span');
    label.textContent = name;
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
      let previousBottom = 14;
      side.sort((a, b) => a.y - b.y).forEach(({ id, x, y }, row) => {
        const { label, line, dot } = labels.get(id);
        const margin = Math.max(10, (width - 1010) / 2);
        const [labelWidth, labelHeight] = dimensions.get(id);
        const rowsBelow = side.length - row - 1;
        const top = Math.max(previousBottom, Math.min(y - labelHeight / 2,
          height - 10 - labelHeight - rowsBelow * 47));
        const left = right ? width - margin - labelWidth : margin;
        label.style.transform = `translate(${left}px, ${top}px)`;
        previousBottom = top + labelHeight + 7;
        line.setAttribute('x1', x);
        line.setAttribute('y1', y);
        line.setAttribute('x2', right ? left : left + labelWidth);
        line.setAttribute('y2', top + labelHeight / 2);
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', y);
      });
    });
  }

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

  let scene;
  const start = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    start.disconnect();
    try {
      scene = createGeographicExplorerScene(stage, data, state.orbit, drawLabels);
      scene.show(formations);
      bindOrbit(stage, state.orbit, reset, controller.signal);
      reset.disabled = false;
    } catch {
      stage.hidden = true;
      root.querySelector('[data-map-fallback]').hidden = false;
      root.querySelector('details').open = true;
    }
  }, { rootMargin: '120px' });
  start.observe(stage);

  let scrollFrame;
  function revealFromLink() {
    if (location.hash !== '#' + root.id) return;
    root.scrollIntoView();
    // The preceding sticky chapter measures its final height after it becomes active.
    cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = requestAnimationFrame(() => {
        if (location.hash === '#' + root.id) root.scrollIntoView();
      });
    });
  }
  window.addEventListener('hashchange', revealFromLink, { signal: controller.signal });
  revealFromLink();

  if (import.meta.hot) import.meta.hot.dispose(() => {
    start.disconnect();
    cancelAnimationFrame(scrollFrame);
    controller.abort();
    scene?.dispose();
  });
}

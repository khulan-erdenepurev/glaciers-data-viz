import { cumulativeNetBalance, netHistory, swissDrinkingWater } from './atlas-story-data.js';
import { measureCubes } from './cube-layout.js';
import { connectInspection } from './inspection-leader.js';
import { dualVolume, renderVolume } from './volume-format.js';
import { bindFormationToggle, bindIceStockToggle } from './formation-mode.js';
import { bindComponentLegend, mountSeasonLegend } from './season-legend.js';
import { defaultExplorerArrangement, defaultMapYear, createGeographicExplorerData, mapVolumePerCube } from './geographic-explorer-data.js';
import { createGeographicExplorerScene } from './geographic-explorer-scene.js';
import geography from '../data/processed/swiss-glacier-map.json';

const units = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6 });
const exactVolume = value => dualVolume(value, { signed: true, exact: true });
const svgNS = 'http://www.w3.org/2000/svg';

export function mountGeographicExplorer(root, observations, story, formationMode) {
  const data = createGeographicExplorerData(geography, observations);
  const cityVolume = story.zurich.volumeM3 ?? 0;
  data.zurich = { ...measureCubes(cityVolume, mapVolumePerCube, Infinity), volume: cityVolume };
  data.swiss = { ...measureCubes(swissDrinkingWater.volumeM3, mapVolumePerCube, Infinity), volume: swissDrinkingWater.volumeM3 };
  data.waterCapacity = Math.max(data.zurich.slots, data.swiss.slots);
  const state = { year: defaultMapYear, selected: null, mode: defaultExplorerArrangement };
  root.dataset.mapMode = state.mode;
  let pinned = null, hovered = null, activeButton;
  let narrativeChapter;
  let lastOutsideView;
  let workspaceYear = defaultMapYear;
  let formations = data.formationsFor(state.year);
  let scene, timer;
  const get = selector => root.querySelector(selector);
  const stage = get('.geographic-stage');
  const stageParent = stage.parentElement;
  const gestureHint = stage.querySelector('.map-gestures');
  const storyStage = document.querySelector('#cube-stage');
  const storyLegend = document.querySelector('.story-legend');
  const storyComposition = storyStage.parentElement;
  const viewButtons = [...document.querySelectorAll('[data-side-view]')];
  let sideView = false;
  function applyView() {
    const comparison = narrativeChapter === 'comparison';
    for (const button of viewButtons) {
      button.hidden = !root.contains(button) && !comparison;
      button.toggleAttribute('data-side-active', sideView);
      button.textContent = sideView ? '3D Perspective' : '2D Side View';
    }
    gestureHint.textContent = sideView
      ? 'Locked side elevation · Switch to 3D Perspective to move the camera'
      : 'Drag to orbit · Scroll to zoom · Shift-drag to pan';
    document.body.toggleAttribute('data-side-locked', comparison && sideView);
    if (comparison) story.camera?.activate(!sideView);
    scene?.setSideView(sideView);
  }

  const storyDetails = document.querySelector('#story-comparison-details');
  const overlay = get('.geographic-labels');
  const cityLabel = document.createElement('span');
  cityLabel.className = 'story-city-anchor';
  cityLabel.textContent = 'Switzerland';
  const cityValue = document.createElement('small');
  cityValue.textContent = dualVolume(swissDrinkingWater.volumeM3, { words: true });
  cityValue.dataset.shortVolume = dualVolume(swissDrinkingWater.volumeM3);
  cityLabel.append(cityValue);
  cityLabel.hidden = true;
  overlay.append(cityLabel);
  const leaders = overlay.querySelector('svg');
  const selector = get('#map-glacier');
  const reset = get('[data-map-reset]');
  const inspector = get('.map-selection-reading');
  const details = get('.map-details');
  const compactViewport = matchMedia('(max-width: 760px)');
  const controller = new AbortController();
  const { signal } = controller;
  for (const button of viewButtons) button.addEventListener('click', () => {
    sideView = !sideView;
    applyView();
  }, { signal });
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

  function drawLabels(positions, width, height, revealed, waterLabel) {
    leaders.setAttribute('viewBox', `0 0 ${width} ${height}`);
    cityLabel.hidden = !waterLabel;
    if (waterLabel) {
      const margin = cityLabel.offsetWidth / 2 + 5;
      const x = Math.min(width - margin, Math.max(margin, waterLabel.x));
      cityLabel.style.transform = `translate(${x}px, ${waterLabel.y + 12}px) translateX(-50%)`;
    }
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
  let history;
  const interval = get('.history-interval');
  const startYear = get('[data-range-start]');
  const endYear = get('[data-range-end]');
  for (const select of [startYear, endYear]) {
    for (let n = +year.min; n <= +year.max; n++) select.add(new Option(String(n), n));
  }
  startYear.value = Math.max(+year.min, +year.max - 9);
  endYear.value = year.max;
  function renderInterval() {
    const start = +startYear.value, end = +endYear.value;
    const groupSize = state.selected ? 1 : formations.length;
    const { total, covered, observations: entries, missing, incomplete } = cumulativeNetBalance(history, start, end, groupSize);
    const name = state.selected ? formations.find(item => item.id === state.selected).name : 'Five glaciers';
    const begin = start - +year.min, count = +year.max - +year.min + 1;
    coverage.style.setProperty('--interval-start', `${100 * begin / count}%`);
    coverage.style.setProperty('--interval-end', `${100 * (end - +year.min + 1) / count}%`);
    interval.closest('.map-time').toggleAttribute('data-show-interval', interval.open);
    get('[data-range-group]').textContent = `${name} · end years ${start}–${end}`;
    const quantity = total === null ? 'No observed balance' : total < 0 ? 'Observed net loss' : total > 0 ? 'Observed net gain' : 'Observed net balance';
    get('[data-range-total]').textContent = total === null ? quantity : `${quantity} · ${dualVolume(total, { signed: true, words: true })}`;
    get('[data-range-coverage]').textContent = `${covered} of ${end - start + 1} years observed · ${entries} of ${groupSize * (end - start + 1)} glacier-years.`;
    get('[data-range-gaps]').textContent = [
      missing.length ? `Unobserved: ${missing.join(', ')}.` : '',
      incomplete.length ? `Partial group coverage: ${incomplete.join(', ')}.` : '',
    ].filter(Boolean).join(' ');
  }
  for (const select of [startYear, endYear]) {
    select.addEventListener('change', () => {
      if (+startYear.value > +endYear.value) (select === startYear ? endYear : startYear).value = select.value;
      renderInterval();
    }, { signal });
  }
  interval.addEventListener('toggle', renderInterval, { signal });
  function drawNetHistory() {
    history = netHistory(observations, state.selected, +year.min, +year.max);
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
    renderInterval();
  }
  drawNetHistory();
  get('[data-first]').textContent = year.min;
  get('[data-last]').textContent = year.max;
  const legend = get('[data-map-legend]');
  mountSeasonLegend(legend, { showWater: true });
  const leader = connectInspection(stage, legend);
  const storyLeader = connectInspection(stage, legend, storyComposition);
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
  for (const area of [root, document.querySelector('#story-controls')]) {
    bindIceStockToggle(area, formationMode, visible => scene?.setIceStock(visible), signal);
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
    play.textContent = 'Play history';
  }
  function setYear(value) {
    const next = Math.max(+year.min, Math.min(+year.max, Number(value)));
    if (state.year === next) return;
    year.value = state.year = next;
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
      scene = createGeographicExplorerScene(stage, data, drawLabels, story.renderer, anchor => {
        if (narrativeChapter === 'glacier-map') leader(anchor, activeButton);
        else storyLeader(anchor, activeButton);
      }, story.camera);
      scene.setFormation(formationMode.current, true);
      scene.setIceStock(formationMode.showIceStock);
      scene.setSideView(sideView);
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
  const legendHome = legend.parentElement;
  const storyKey = document.querySelector('#cube-unit');
  const storyRemainder = document.querySelector('#unit-remainder');
  let labelFill;
  let expandedStage = false;
  function positionStage(fit, handoff = 0) {
    // Make room for the side formations ahead of the final camera framing.
    const exit = 1 - (1 - fit) ** 3;
    if (!exit && !expandedStage) return false;
    expandedStage = exit > 0;
    stage.classList.toggle('stage-handoff', expandedStage);
    storyComposition.closest('#story').style.setProperty('--story-interface', 1 - handoff);
    if (!expandedStage) {
      for (const prop of ['inset', 'left', 'top', 'width', 'height']) stage.style.removeProperty(prop);
      return true;
    }
    const bounds = storyStage.getBoundingClientRect();
    Object.assign(stage.style, {
      inset: 'auto',
      left: `${-bounds.left * exit}px`,
      top: `${-bounds.top * exit}px`,
      width: `${bounds.width + (innerWidth - bounds.width) * exit}px`,
      height: `${bounds.height + (innerHeight - bounds.height) * exit}px`,
    });
    return true;
  }
  function updateStoryLabels(pose) {
    const fill = pose?.seasonal ?? 1;
    if (fill === labelFill) return;
    labelFill = fill;
    for (const { id, annual } of formations) {
      const { reading } = labels.get(id);
      reading.textContent = annual === null ? 'Net unavailable' : `Net ${dualVolume(annual * fill, { signed: true })}`;
    }
  }

  return function updateMap(chapter, pose) {
    const active = chapter === 'glacier-map';
    if (!active) lastOutsideView = document.body.dataset.view;
    const changed = narrativeChapter !== chapter;
    if (changed && narrativeChapter === 'glacier-map') {
      workspaceYear = state.year;
      stop();
    }
    narrativeChapter = chapter;
    if (changed) applyView();
    if (!chapter) {
      scene?.setVisible(false);
      if (changed) {
        positionStage(0);
        stageParent.prepend(stage);
        legendHome.append(legend);
        storyKey.hidden = storyRemainder.hidden = false;
        storyDetails.replaceChildren();
      }
      return;
    }
    if (changed) {
      const returningFromDetail = ['arena', 'explorer'].includes(lastOutsideView);
      if (active && !returningFromDetail) {
        state.mode = defaultExplorerArrangement;
        for (const button of root.querySelectorAll('[data-map-mode]')) {
          button.setAttribute('aria-pressed', String(button.dataset.mapMode === state.mode));
        }
        scene?.setMode(state.mode);
      }
      root.toggleAttribute('data-narration', !active);
      root.dataset.mapMode = active ? state.mode : 'comparison';
      const host = active ? stageParent : storyStage;
      if (stage.parentElement !== host) host.prepend(stage);
      const comparison = chapter === 'comparison';
      (comparison ? storyLegend : legendHome).append(legend);
      storyKey.hidden = storyRemainder.hidden = comparison;
      pinned = hovered = null;
      labelFill = undefined;
      if (!active) {
        setYear(defaultMapYear);
        scene?.focus(null);
      } else {
        setYear(workspaceYear);
        scene?.focus(state.selected, returningFromDetail);
      }
      if (comparison) {
        const table = get('table').cloneNode(true);
        storyDetails.replaceChildren(table);
      } else storyDetails.replaceChildren();
    }
    start();
    if (!scene) document.querySelector('#cube-render-status').textContent = '3D rendering is unavailable. Read the values in Data & method.';
    scene?.setVisible(true);
    const sizeChanged = positionStage(pose?.frame === 'comparison' ? pose.fit : 0, pose?.exit ?? 0);
    if (changed || sizeChanged) scene?.resize();
    if (pose) updateStoryLabels(pose);
    scene?.enter(active ? null : pose, active);
  };
}

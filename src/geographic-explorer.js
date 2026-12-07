import { zurichEstimateBasis } from './annual-water.js';
import { mountHistoryTimeline } from './history-timeline.js';
import { swissDrinkingWater } from './atlas-story-data.js';
import { measureCubes } from './cube-layout.js';
import { connectInspection, placeInspection } from './inspection-leader.js';
import { dualVolume, renderVolume } from './volume-format.js';
import { bindFormationToggle, bindIceStockToggle } from './formation-mode.js';
import { bindComponentLegend, componentLabels, mountSeasonLegend } from './season-legend.js';
import { defaultExplorerArrangement, defaultMapYear, createGeographicExplorerData, lv95ToScene, mapVolumePerCube, zurichReference } from './geographic-explorer-data.js';
import { createGeographicExplorerScene } from './geographic-explorer-scene.js';
import geography from '../data/processed/swiss-glacier-map.json';

const units = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6 });
const exactVolume = value => dualVolume(value, { signed: true, exact: true });
const svgNS = 'http://www.w3.org/2000/svg';

export function mountGeographicExplorer(root, observations, story, formationMode) {
  const data = createGeographicExplorerData(geography, observations);
  const cityVolume = story.zurich.volumeM3;
  data.zurich = { ...measureCubes(cityVolume ?? 0, mapVolumePerCube, Infinity), volume: cityVolume, position: lv95ToScene(zurichReference.point) };
  data.swiss = { ...measureCubes(swissDrinkingWater.volumeM3, mapVolumePerCube, Infinity), volume: swissDrinkingWater.volumeM3 };
  data.waterCapacity = Math.max(data.zurich.slots, data.swiss.slots);
  const state = { year: defaultMapYear, selected: null, mode: defaultExplorerArrangement };
  root.dataset.mapMode = state.mode;
  let pinned = null, hovered = null, activeButton;
  let narrativeChapter, storySelection = null, hoverGlacier = null, openHistory = false;
  let lastOutsideView;
  let workspaceYear = defaultMapYear;
  let formations = data.formationsFor(state.year);
  let scene, headerBottom = 0;
  const get = selector => root.querySelector(selector);
  const stage = get('.geographic-stage');
  const stageParent = stage.parentElement;
  const gestureHint = stage.querySelector('.map-gestures');
  const storyStage = document.querySelector('#cube-stage');
  const storyLegend = document.querySelector('.story-legend');
  const storyComposition = storyStage.parentElement;
  const viewButtons = [...document.querySelectorAll('[data-side-view]')];
  const storyProjection = document.querySelector('.story-view-switch');
  const storyGlacier = document.querySelector('#story-glacier');
  let sideView = false;
  function applyView() {
    const comparison = narrativeChapter === 'comparison';
    storyProjection.hidden = !comparison;
    for (const button of viewButtons) {
      button.setAttribute('aria-pressed', String((button.dataset.sideView === 'side') === sideView));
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
  function waterReference(name, volume) {
    const label = document.createElement('span');
    label.className = 'story-city-anchor';
    label.textContent = name;
    const value = document.createElement('small');
    value.textContent = dualVolume(volume, { words: true });
    value.dataset.shortVolume = dualVolume(volume);
    label.append(value);
    overlay.append(label);
    label.hidden = true;
    return label;
  }
  const swissLabel = waterReference('Swiss public production · 2024', swissDrinkingWater.volumeM3);
  const zurichLabel = waterReference('Zürich · municipal estimate', cityVolume);
  const leaders = overlay.querySelector('svg');
  const annotation = document.createElement('div');
  annotation.className = 'glacier-component-note';
  annotation.hidden = true;
  annotation.setAttribute('aria-hidden', 'true');
  const annotationTitle = document.createElement('strong');
  const annotationValue = document.createElement('span');
  annotation.append(annotationTitle, annotationValue);
  stage.append(annotation);
  const selector = get('#map-glacier');
  const reset = get('[data-map-reset]');
  const inspector = get('.map-selection-panel');
  const inspectorDetails = inspector.querySelector('details');
  const inspectorHome = inspector.parentElement;
  const historyLink = inspector.querySelector('[data-glacier-history]');
  const details = get('.map-details');
  const compactViewport = matchMedia('(max-width: 760px)');
  const controller = new AbortController();
  const { signal } = controller;
  const explorerHeader = get('.geographic-header');
  const measureHeader = new ResizeObserver(() => {
    headerBottom = explorerHeader.offsetTop + explorerHeader.offsetHeight;
    root.style.setProperty('--explorer-header-end', `${headerBottom}px`);
    scene?.setWorkspaceTop(headerBottom);
  });
  measureHeader.observe(explorerHeader);
  signal.addEventListener('abort', () => measureHeader.disconnect(), { once: true });
  for (const button of viewButtons) button.addEventListener('click', () => {
    sideView = button.dataset.sideView === 'side';
    applyView();
  }, { signal });
  const timeline = mountHistoryTimeline(get('.map-time'), observations, data.glacierCount, state.year,
    setYear, height => scene?.setTimelineHeight(height), signal);

  const labels = new Map(formations.map(({ id, name, shortName }, index) => {
    selector.add(new Option(name, id));
    storyGlacier.add(new Option(name, id));
    const label = document.createElement('button');
    const title = document.createElement('span');
    const reading = document.createElement('small');
    const marker = document.createElement('span');
    title.textContent = name;
    title.dataset.shortName = shortName;
    marker.textContent = String(index + 1);
    marker.className = 'map-marker-number';
    marker.setAttribute('aria-hidden', 'true');
    label.type = 'button';
    label.append(marker, title, reading);
    label.addEventListener('click', () => chooseGlacier(id), { signal });
    label.addEventListener('pointerenter', () => highlightGlacier(id), { signal });
    label.addEventListener('pointerleave', () => highlightGlacier(null), { signal });
    overlay.append(label);
    const line = document.createElementNS(svgNS, 'line');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('r', '2.75');
    leaders.append(line, dot);
    return [id, { label, reading, line, dot }];
  }));

  const inWorkspaceLegend = () => narrativeChapter === 'glacier-map' ? get('[data-map-legend]') : storyLegend;

  function drawLabels(positions, width, height, revealed, waterLabel, cityLabel) {
    leaders.setAttribute('viewBox', `0 0 ${width} ${height}`);
    swissLabel.hidden = !waterLabel;
    zurichLabel.hidden = !cityLabel;
    const occupied = [];
    const host = stage.getBoundingClientRect();
    for (const panel of [inspector, inWorkspaceLegend()]) {
      if (!panel || panel.hidden || panel.offsetWidth === 0) continue;
      const rect = panel.getBoundingClientRect();
      occupied.push({ left: rect.left - host.left, top: rect.top - host.top, w: rect.width, h: rect.height });
    }
    const inWorkspace = narrativeChapter === 'glacier-map';
    const safeTop = inWorkspace ? headerBottom + 6 : Math.max(
      document.querySelector('.story-scene-tools').getBoundingClientRect().bottom,
      document.querySelector('#story .chapter-header').getBoundingClientRect().bottom,
    ) + 6;
    const references = [[zurichLabel, cityLabel], [swissLabel, waterLabel]];
    for (const [label, anchor] of references) {
      if (!anchor) continue;
      const w = label.offsetWidth, h = label.offsetHeight;
      const left = Math.min(width - w - 5, Math.max(5, anchor.x - w / 2));
      const floor = height - (inWorkspace ? timeline.height() + 12 : 0);
      let top = anchor.y + 12 + h <= floor ? anchor.y + 12 : anchor.y - 12 - h;
      for (const other of occupied) {
        if (left < other.left + other.w + 5 && left + w + 5 > other.left && top < other.top + other.h + 5 && top + h > other.top) {
          top = other.top + other.h + 5;
        }
      }
      if (top < safeTop || top + h > floor) {
        label.hidden = true;
        continue;
      }
      label.style.transform = `translate(${left}px, ${top}px)`;
      occupied.push({ left, top, w, h });
    }
    const safeBottom = height - (inWorkspace ? timeline.height() + 12 : 4);
    const priority = narrativeChapter === 'comparison' ? storySelection : state.selected;
    const near = positions.toSorted((a, b) => Number(b.id === priority) - Number(a.id === priority)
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
      const wantedTop = top;
      for (const box of occupied.toSorted((a, b) => b.top - a.top)) {
        if (intersects(box)) top = box.top - h - 6;
      }
      if (top < safeTop || top + h > safeBottom) {
        // Try nearby lanes before hiding a label in a tightly clustered mobile map.
        let placed = false;
        for (const candidate of [wantedTop, y + 12, y + 12 + h, y - 2 * h - 21]) {
          top = Math.min(safeBottom - h, Math.max(safeTop, candidate));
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
    timeline.renderYear(state.year);
    get('tbody').replaceChildren(...formations.map(({ name, seasons, annual, area, stock }) => {
      const row = document.createElement('tr');
      const title = document.createElement('th');
      title.scope = 'row';
      title.textContent = name;
      row.append(title);
      for (const value of [...seasons.map(({ volume }) => exactVolume(volume)), exactVolume(annual), area ?? 'Unavailable', dualVolume(stock.volume, { words: true })]) {
        row.insertCell().textContent = value;
      }
      return row;
    }));
    for (const { id, name, annual, seasons, stock } of formations) {
      const { label, reading } = labels.get(id);
      const missing = annual === null && seasons.every(({ volume }) => volume === null);
      reading.textContent = missing ? 'No balance record' : annual === null ? 'Net unavailable' : `Net ${dualVolume(annual, { signed: true })}`;
      label.dataset.missing = String(missing);
      label.setAttribute('aria-label', missing ? `${name}, no balance record` : name);
      label.setAttribute('aria-pressed', String(id === (narrativeChapter === 'comparison' ? storySelection : state.selected)));
    }

    updateInspection();
    renderFocusPanel();
  }

  function renderFocusPanel() {
    const selection = narrativeChapter === 'comparison' ? storySelection : state.selected;
    const item = formations.find(({ id }) => id === selection);
    inspector.hidden = !item;
    if (!item) return;
    inspector.querySelector('[data-map-focus-name]').textContent = item.name;
    inspector.querySelector('[data-map-focus-year]').textContent = `${state.year - 1}/${String(state.year).slice(-2)} · Water equivalent`;
    for (const [key, value] of [['winter', item.seasons[0].volume], ['summer', item.seasons[1].volume], ['net', item.annual], ['stock', item.stock.volume]]) {
      renderVolume(inspector.querySelector(`[data-map-${key}]`), value, { signed: key !== 'stock' });
    }
    for (const { season, volume, count, remainder } of item.seasons) {
      inspector.querySelector(`[data-map-${season}-cubes]`).textContent = volume === null ? '' :
        `${units.format(count)} whole · ${dualVolume(remainder, { exact: true })} partial`;
    }
    inspector.querySelector('[data-map-area]').textContent = item.area === null ? 'Unavailable' : `${item.area} km²`;
  }

  const legend = get('[data-map-legend]');
  mountSeasonLegend(legend, { showWater: true });
  const waterKey = legend.querySelector('.water-colour-key');
  function describeWater(mode = state.mode) {
    const zurich = cityVolume === null ? 'Zürich estimate unavailable' : 'Zürich estimate · 2023 rate, 2025 population';
    waterKey.textContent = narrativeChapter === 'comparison' ? 'Swiss public production · 2024' :
      mode === 'map' ? zurich : 'Swiss public production · 2024';
    waterKey.title = narrativeChapter === 'comparison' || mode === 'comparison' ? swissDrinkingWater.scope : zurichEstimateBasis;
  }
  describeWater();
  const leader = connectInspection(stage, legend);
  const storyLeader = connectInspection(stage, legend, storyComposition);
  const renderInspection = bindComponentLegend(legend, component => {
    const id = narrativeChapter === 'comparison' ? storyGlacier.value :
      state.selected || formations.find(item => item.stock.volume !== null)?.id || formations[0].id;
    const same = pinned?.component === component && pinned.id === id;
    pinned = same ? null : { id, component };
    hovered = null;
    renderReadings();
  }, signal);

  storyGlacier.addEventListener('change', () => chooseGlacier(storyGlacier.value), { signal });

  function highlightGlacier(id) {
    if (id === hoverGlacier) return;
    labels.get(hoverGlacier)?.label.removeAttribute('data-hover-glacier');
    hoverGlacier = id;
    labels.get(id)?.label.setAttribute('data-hover-glacier', '');
    scene?.highlight(id);
  }

  function chooseGlacier(id) {
    pinned = hovered = null;
    if (narrativeChapter !== 'comparison') return focus(id);
    storySelection = id || null;
    storyGlacier.value = storySelection || '';
    for (const [key, { label }] of labels) label.setAttribute('aria-pressed', String(key === storySelection));
    scene?.focus(storySelection);
    renderReadings();
    if (storySelection) inspectorDetails.open = true;
  }

  inspector.querySelector('[data-glacier-overview]').addEventListener('click', () => chooseGlacier(null), { signal });
  historyLink.addEventListener('click', () => {
    if (!storySelection) return;
    openHistory = true;
    workspaceYear = state.year;
    focus(storySelection);
  }, { signal });

  function updateInspection() {
    const part = hovered || pinned;
    if (!hovered) annotation.hidden = true;
    const item = formations.find(formation => formation.id === part?.id);
    const encoding = part?.component === 'stock' ? item?.stock : item?.seasons.find(s => s.season === part?.component);
    if (!hovered) activeButton = renderInspection(part?.component, item?.name, encoding);
    if (hovered && encoding) {
      annotation.dataset.component = hovered.component;
      annotationTitle.textContent = componentLabels[hovered.component];
      annotationValue.textContent = dualVolume(encoding.volume,
        { signed: hovered.component !== 'stock', words: true });
    } else annotation.hidden = true;
    scene?.inspect(part);
  }
  function showAnnotation(anchor) {
    if (!anchor || !hovered) {
      annotation.hidden = true;
      return;
    }
    const sceneRect = stage.getBoundingClientRect();
    const toLocal = ({ left, top, right, bottom }) => ({
      left: left - sceneRect.left, top: top - sceneRect.top,
      right: right - sceneRect.left, bottom: bottom - sceneRect.top,
    });
    const panels = [inspector, inWorkspaceLegend(),
      narrativeChapter === 'comparison' ? document.querySelector('#story .chapter-header') : explorerHeader,
      narrativeChapter === 'comparison' ? document.querySelector('#story .story-scene-tools') : get('.map-time')];
    const obstacles = [...panels, ...Array.from(labels.values(), ({ label }) => label)]
      .filter(node => node && !node.hidden && node.getClientRects().length)
      .map(node => toLocal(node.getBoundingClientRect()));
    annotation.hidden = false;
    const placement = placeInspection(anchor, { width: annotation.offsetWidth, height: annotation.offsetHeight },
      toLocal({ left: Math.max(0, sceneRect.left), top: Math.max(0, sceneRect.top),
        right: Math.min(innerWidth, sceneRect.right), bottom: Math.min(innerHeight, sceneRect.bottom) }), obstacles);
    annotation.hidden = !placement;
    if (placement) annotation.style.transform = `translate(${placement.left}px, ${placement.top}px)`;
  }

  function hoverComponent(hit) {
    const selection = narrativeChapter === 'comparison' ? storySelection : state.selected;
    const next = hit?.id === selection && hit?.component ? hit : null;
    if (!next && !hovered) return;
    hovered = next;
    updateInspection();
  }
  bindFormationToggle(root, formationMode, mode => scene?.setFormation(mode), signal);
  for (const area of [root, document.querySelector('#story-controls')]) {
    bindIceStockToggle(area, formationMode, visible => scene?.setIceStock(visible), signal);
  }

  function setYear(next) {
    if (state.year === next) return;
    state.year = next;
    formations = data.formationsFor(state.year);
    scene?.show(formations);
    renderReadings();
  }
  function focus(id) {
    state.selected = id || null;
    selector.value = id || '';
    if (pinned && state.selected) pinned.id = state.selected;
    scene?.focus(state.selected);
    if (state.selected) inspectorDetails.open = true;
    timeline.selectGlacier(state.selected, formations.find(item => item.id === state.selected)?.name);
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
  document.querySelector('#story [data-narrative-reset]')?.addEventListener('click', () => {
    if (narrativeChapter === 'comparison') chooseGlacier(null);
  }, { signal });
  compactViewport.addEventListener('change', event => {
    if (state.selected) inspectorDetails.open = !event.matches;
  }, { signal });
  for (const [panel, neighbour] of [[inspectorDetails, details], [details, inspectorDetails]]) {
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
      describeWater(mode);
      scene?.setMode(mode);
    }, { signal });
  }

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
      timeline.stop();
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
        showAnnotation(anchor);
        if (narrativeChapter === 'glacier-map') leader(hovered ? null : anchor, activeButton);
        else storyLeader(hovered ? null : anchor, activeButton);
      }, story.camera);
      scene.setTimelineHeight(timeline.height());
      scene.setWorkspaceTop(headerBottom);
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
        if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) {
          down = null;
          scene.resolveStoryFocus();
        }
        if (event.buttons && hoverGlacier) { highlightGlacier(null); hoverComponent(null); }
        if (event.buttons || event.pointerType !== 'mouse' || !stage.contains(canvas) || event.timeStamp - lastProbe < 90) return;
        lastProbe = event.timeStamp;
        const hit = scene.pick(event);
        highlightGlacier(hit?.id ?? null);
        hoverComponent(hit);
        canvas.style.cursor = hit ? 'pointer' : '';
      }, { signal });
      canvas.addEventListener('pointerleave', () => {
        canvas.style.cursor = '';
        highlightGlacier(null);
        hoverComponent(null);
      }, { signal });
      canvas.addEventListener('pointercancel', () => { down = null; highlightGlacier(null); hoverComponent(null); }, { signal });
      canvas.addEventListener('click', event => {
        const tap = event.pointerType === 'touch' && event.detail > 0;
        if (!tap && (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5)) return;
        down = null;
        const hit = scene.pick(event);
        if (hit) chooseGlacier(hit.id);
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
    timeline.stop();
    controller.abort();
    scene?.dispose();
  });
  const legendHome = legend.parentElement;
  const storyKey = document.querySelector('#cube-unit');
  const storyRemainder = document.querySelector('#unit-remainder');
  let labelFill;
  function showStoryInterface(handoff) {
    storyComposition.closest('#story').style.setProperty('--story-interface', 1 - handoff);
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
      timeline.stop();
    }
    narrativeChapter = chapter;
    if (changed) {
      applyView();
      const host = chapter === 'comparison' ? storyComposition : inspectorHome;
      if (inspector.parentElement !== host) host.prepend(inspector);
      historyLink.hidden = chapter !== 'comparison';
      if (!chapter) inspector.hidden = true;
      highlightGlacier(null);
    }
    if (!chapter) {
      scene?.setVisible(false);
      if (changed) {
        showStoryInterface(0);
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
      describeWater();
      const host = active ? stageParent : storyStage;
      if (stage.parentElement !== host) host.prepend(stage);
      const comparison = chapter === 'comparison';
      (comparison ? storyLegend : legendHome).append(legend);
      storyKey.hidden = storyRemainder.hidden = comparison;
      pinned = hovered = null;
      labelFill = undefined;
      if (!active) {
        setYear(defaultMapYear);
        scene?.focus(comparison ? storySelection : null);
        renderFocusPanel();
      } else {
        setYear(workspaceYear);
        renderReadings();
        scene?.focus(state.selected, returningFromDetail || openHistory);
        openHistory = false;
      }
      if (comparison) {
        const table = get('table').cloneNode(true);
        storyDetails.replaceChildren(table);
      } else storyDetails.replaceChildren();
    }
    start();
    if (!scene) document.querySelector('#cube-render-status').textContent = '3D rendering is unavailable. Read the values in Data & method.';
    scene?.setVisible(true);
    showStoryInterface(pose?.exit ?? 0);
    if (changed) scene?.resize();
    if (pose) updateStoryLabels(pose);
    scene?.enter(active ? null : pose, active);
  };
}

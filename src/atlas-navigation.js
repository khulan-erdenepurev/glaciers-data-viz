import { waterFillProgress } from './atlas-story-data.js';
import { revealBetween } from './narrative-handoff.js';
import { mountPrologue, openingStops } from './glacier-prologue.js';

const clamp = value => Math.min(1, Math.max(0, value));

export function chapterProgress(tops, height) {
  const index = Math.max(0, tops.findLastIndex(top => top <= 0.5));
  const untilNext = tops[index + 1] ?? Infinity;
  const comparison = index < 3 ? 0 : clamp(-tops[3] / (height * 1.15));
  const transitionDistance = height * .7;
  const fraction = index < 3 ? clamp(1 - untilNext / transitionDistance) : 0;
  // The comparison rests before the final viewport-length passage into the map.
  const handoff = clamp(1 - tops[4] / (height * 1.05));
  return { index, fraction, comparison, map: handoff ** 2 * (3 - 2 * handoff), handoff };
}

export function progressChapter(chapter) {
  if (chapter === 'comparison') return 'comparison';
  if (['glacier-map', 'explorer', 'arena'].includes(chapter)) return 'glacier-map';
  return 'individual';
}

export function mountAtlasNavigation(story, updateMap) {
  const nav = document.querySelector('.chapter-nav');
  const links = [...nav.querySelectorAll('a')];
  const steps = [...document.querySelectorAll('.story-step')];
  const gateway = document.querySelector('#map-stop');
  const stops = [...steps.slice(0, 4), gateway];
  const ids = stops.map(stop => stop === gateway ? 'glacier-map' : stop.id);
  const layers = ['.story-stage', '#glacier-map', '#arena'].map(selector => document.querySelector(selector));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let destination, frame, active, workspace, fillStarted;
  const opening = openingStops.map(id => document.getElementById(id));
  const prologue = mountPrologue(document.querySelector('#prologue'), story.renderer, story.camera, document.querySelector('#cube-stage'), story.formationMode);
  const continuation = document.querySelector('.continue-story');
  let scrollHeight = innerHeight;

  function setWorkspace(id) {
    workspace = id;
    document.documentElement.classList.toggle('atlas-workspace', Boolean(id));
  }

  function centerCurrentLink() {
    const link = links.find(link => link.hash === '#' + progressChapter(active));
    if (link && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }

  function update(now) {
    frame = 0;
    const tops = stops.map(stop => stop.getBoundingClientRect().top);
    const { index, fraction, handoff, comparison } = chapterProgress(tops, innerHeight);
    const openingProgress = Math.max(0, 4 * (-opening[0].getBoundingClientRect().top) / (tops[0] - opening[0].getBoundingClientRect().top));
    const intro = !workspace && tops[0] > 0.5;
    const entering = !workspace && index === 4 && (!destination || destination === 'glacier-map');
    if (entering) {
      setWorkspace('glacier-map');
      window.scrollTo({ top: scrollY + tops[4], behavior: 'instant' });
    }

    const chapter = workspace ?? (intro ? openingStops[Math.min(3,Math.floor(openingProgress+.24))] : ids[Math.min(3, index)]);
    const map = chapter === 'glacier-map';
    const arena = chapter === 'arena';
    const narrative = ids.slice(0, 4).includes(chapter);
    const showStory = narrative || chapter === 'explorer';
    const arrival = intro && !reduced.matches ? revealBetween(openingProgress, 3.28, 4) : 0;
    layers[0].style.visibility = showStory || arrival ? 'visible' : 'hidden';
    layers[0].inert = !showStory;
    layers[0].toggleAttribute('data-opening-arrival', arrival > 0);
    layers[0].style.setProperty('--opening-arrival', arrival);
    document.body.dataset.view = chapter;
    const sequence = [...openingStops,...ids];
    continuation.href = '#' + (sequence[sequence.indexOf(chapter)+1] || 'glacier-map');
    layers[1].style.visibility = map ? 'visible' : 'hidden';
    layers[1].inert = !map;
    layers[2].style.visibility = arena ? 'visible' : 'hidden';
    layers[2].inert = !arena;

    const relief = intro && openingProgress > .12 && openingProgress < 4;
    const cameraActive = relief || showStory;
    document.querySelector('.prologue-camera').hidden = !relief || !story.renderer;
    // Release the narrative controls before the Explorer claims the shared canvas.
    if (!cameraActive) story.camera?.activate(false);
    if (active !== chapter) fillStarted = now;
    const fill = waterFillProgress(chapter, now - fillStarted, reduced.matches);
    const progress = reduced.matches ? { fill, comparison: 1, fraction: 0, handoff: 0 } : { fill, comparison, fraction, handoff };
    if (intro) {
      story.setVisible(false);
      updateMap(null);
      if (arrival) story.syncScroll('individual', { fill: 0, fraction: 0 });
      prologue(openingProgress);
    } else {
      prologue(null);
      if (chapter === 'explorer') updateMap(null);
      story.setVisible(chapter === 'explorer');
      const pose = showStory ? story.syncScroll(chapter, progress) : null;
      if (chapter !== 'explorer') updateMap(narrative || map ? chapter : null, pose);
    }

    if (cameraActive) story.camera?.activate(!document.body.hasAttribute('data-side-locked'));

    if (chapter !== active) {
      active = chapter;
      links.forEach(link => {
        if (link.hash === '#' + progressChapter(chapter)) link.setAttribute('aria-current', 'step');
        else link.removeAttribute('aria-current');
      });
      centerCurrentLink();
      if (showStory) layers[0].scrollTop = 0;
      document.dispatchEvent(new CustomEvent('atlaschapter', { detail: chapter }));
    }
    if (destination === chapter && chapter === 'glacier-map') {
      document.querySelector('#geographic-title').focus({ preventScroll: true });
    }
    if (destination === chapter) destination = undefined;
    if (!destination && location.hash !== '#' + chapter) history.replaceState(null, '', '#' + chapter);
    if (fill < 1) schedule();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function go(id, smooth = false) {
    if(openingStops.includes(id)) {
      setWorkspace(undefined);
      destination=id;
      window.scrollTo({top:opening[openingStops.indexOf(id)].offsetTop,behavior:smooth&&!reduced.matches?'smooth':'instant'});
      schedule();
      return;
    }
    const index = ids.indexOf(id);
    if (id === 'apartment') { go('city', smooth); return; }
    if (index < 0 && id !== 'arena' && id !== 'explorer') return;
    const departing = Boolean(workspace);
    destination = id;
    if (index < 0 || (id === 'glacier-map' && (departing || !smooth || reduced.matches))) {
      setWorkspace(id);
    } else {
      setWorkspace(undefined);
      window.scrollTo({
        top: scrollY + stops[index].getBoundingClientRect().top +
          (id === 'comparison' && (departing || !smooth) ? innerHeight * 1.2 : 0),
        behavior: smooth && !departing && !reduced.matches ? 'smooth' : 'instant',
      });
    }
    schedule();
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('.atlas-bar a[href^="#"], [data-atlas-link]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    go(link.hash.slice(1), !link.matches('.skip-story'));
    if (link.matches('[data-atlas-link]')) {
      requestAnimationFrame(() => {
        const heading = document.querySelector(link.hash === '#glacier-map' ? '#geographic-title' : '#chapter-title');
        if (heading && !heading.closest('[inert]')) heading.focus({ preventScroll: true });
      });
    }
  }, options);
  document.querySelector('#replay-water').addEventListener('click', () => {
    fillStarted = performance.now();
    schedule();
  }, options);
  reduced.addEventListener('change', schedule, options);
  window.addEventListener('popstate', () => go(location.hash.slice(1) || 'opening'), options);
  for (const type of ['wheel', 'touchstart', 'pointerdown']) {
    window.addEventListener(type, () => { if (!workspace) destination = undefined; }, { ...options, passive: true });
  }
  window.addEventListener('scroll', schedule, { ...options, passive: true });
  window.addEventListener('resize', () => {
    centerCurrentLink();
    if (!workspace && destination && scrollHeight !== innerHeight) {
      go(destination, false);
    } else if (!workspace && scrollHeight !== innerHeight) {
      window.scrollTo({ top: scrollY * innerHeight / scrollHeight, behavior: 'instant' });
    }
    scrollHeight = innerHeight;
    schedule();
  }, options);
  go(location.hash.slice(1) || 'opening');
  schedule();
  if (import.meta.hot) import.meta.hot.dispose(() => {
    controller.abort();
    cancelAnimationFrame(frame);
    document.documentElement.classList.remove('atlas-workspace');
  });
}

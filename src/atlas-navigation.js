import { mountPrologue, openingStops } from './glacier-prologue.js';

const clamp = value => Math.min(1, Math.max(0, value));

export function chapterProgress(tops, height) {
  const index = Math.max(0, tops.findLastIndex(top => top <= 0.5));
  const untilNext = tops[index + 1] ?? Infinity;
  // Individual: 0.65 viewport of accumulation, 0.85 of reading, then transition.
  const accumulation = index === 0 ? clamp(-tops[0] / (height * .65)) : 1;
  const transitionDistance = height * (index === 0 ? .7 : .6);
  const fraction = index < 3 ? clamp(1 - untilNext / transitionDistance) : 0;
  // The comparison rests before the final viewport-length passage into the map.
  const handoff = clamp(1 - tops[4] / (height * .85));
  return { index, fraction, accumulation, map: handoff ** 2 * (3 - 2 * handoff), handoff };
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
  let destination, frame, active, workspace;
  const opening = openingStops.map(id => document.getElementById(id));
  const prologue = mountPrologue(document.querySelector('#prologue'), story.renderer);
  const continuation = document.querySelector('.continue-story');
  let scrollHeight = innerHeight;

  function setWorkspace(id) {
    workspace = id;
    document.documentElement.classList.toggle('atlas-workspace', Boolean(id));
  }

  function centerCurrentLink() {
    const link = links.find(link => link.hash === '#' + active);
    if (link && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }

  function update() {
    frame = 0;
    const tops = stops.map(stop => stop.getBoundingClientRect().top);
    const { index, fraction, handoff, accumulation } = chapterProgress(tops, innerHeight);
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
    const sharedStage = map || ['city', 'switzerland', 'comparison'].includes(chapter);
    const storyOwnsScene = !sharedStage && !arena && !intro;
    layers[0].style.visibility = storyOwnsScene ? 'visible' : 'hidden';
    layers[0].inert = !storyOwnsScene;
    document.body.dataset.view = chapter;
    const sequence = [...openingStops,...ids];
    continuation.href = '#' + (sequence[sequence.indexOf(chapter)+1] || 'glacier-map');
    layers[1].style.visibility = sharedStage ? 'visible' : 'hidden';
    layers[1].inert = !sharedStage;
    layers[2].style.visibility = arena ? 'visible' : 'hidden';
    layers[2].inert = !arena;

    if (intro) {
      story.setVisible(false);
      updateMap(null);
      prologue(openingProgress);
    } else if (storyOwnsScene) {
      prologue(null);
      updateMap(null);
      story.setVisible(true);
      story.syncScroll(chapter === 'explorer' ? 4 : 0,
        reduced.matches || chapter === 'explorer' ? 0 : fraction, reduced.matches ? 1 : accumulation);
    } else {
      prologue(null);
      story.setVisible(false);
      updateMap(sharedStage ? chapter : null, reduced.matches ? 0 : chapter === 'comparison' ? handoff : fraction);
    }

    if (chapter !== active) {
      active = chapter;
      links.forEach(link => {
        if (link.hash === '#' + chapter) link.setAttribute('aria-current', 'step');
        else link.removeAttribute('aria-current');
      });
      centerCurrentLink();
      if (storyOwnsScene) layers[0].scrollTop = 0;
      document.dispatchEvent(new CustomEvent('atlaschapter', { detail: chapter }));
    }
    if (destination === chapter && chapter === 'glacier-map') {
      document.querySelector('#geographic-title').focus({ preventScroll: true });
    }
    if (destination === chapter) destination = undefined;
    if (!destination && location.hash !== '#' + chapter) history.replaceState(null, '', '#' + chapter);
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
        top: scrollY + stops[index].getBoundingClientRect().top,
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
        const heading = document.querySelector(link.hash === '#glacier-map' ? '#geographic-title' : ['#city','#switzerland','#comparison'].includes(link.hash) ? '.narrative-water-header h2' : '#chapter-title');
        if (heading && !heading.closest('[inert]')) heading.focus({ preventScroll: true });
      });
    }
  }, options);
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

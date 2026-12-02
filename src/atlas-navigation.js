import { mountPrologue, openingStops } from './glacier-prologue.js';
import { handoffProgress } from './narrative-handoff.js';

export function chapterProgress(tops, height) {
  const index = Math.max(0, tops.findLastIndex(top => top <= height * 0.4));
  const fraction = Math.max(0, Math.min(1, (height - (tops[index + 1] ?? Infinity)) / (height * 0.6)));
  const mapProgress = Math.max(0, Math.min(1, (height - tops[4]) / (height * 0.6)));
  return { index, fraction, map: mapProgress ** 2 * (3 - 2 * mapProgress), handoff: mapProgress };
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
  let destination, frame, active, workspace, source;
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
    const { index, fraction, handoff } = chapterProgress(tops, innerHeight);
    const openingProgress = Math.max(0, 4 * (-opening[0].getBoundingClientRect().top) / (tops[0] - opening[0].getBoundingClientRect().top));
    const intro = !workspace && openingProgress < 3.999;
    const blending = intro && openingProgress >= 3.55;
    const entering = !workspace && index === 4 && (!destination || destination === 'glacier-map');
    const preview = !workspace && handoff > 0 && !reduced.matches;
    if (!workspace && !source && (handoff > 0 || entering)) {
      story.setVisible(true);
      story.syncScroll(3, 0);
      source = story.captureComparison();
    }
    if (entering) {
      setWorkspace('glacier-map');
      window.scrollTo({ top: scrollY + tops[4], behavior: 'instant' });
    }

    const chapter = workspace ?? (intro ? openingStops[Math.min(3,Math.floor(openingProgress+.24))] : ids[Math.min(3, index)]);
    const map = chapter === 'glacier-map';
    const arena = chapter === 'arena';
    const storyOwnsScene = !preview && !map && !arena && (!intro || blending);
    const transition = handoffProgress(preview ? handoff : Number(map));
    layers[0].style.visibility = (storyOwnsScene || preview) ? 'visible' : 'hidden';
    layers[0].style.setProperty('--handoff-story', transition.story);
    layers[0].inert = !storyOwnsScene || intro;
    layers[0].style.opacity = blending ? (openingProgress-3.55)/.45 : 1;
    document.body.dataset.view = chapter;
    const sequence = [...openingStops,...ids];
    continuation.href = '#' + (sequence[sequence.indexOf(chapter)+1] || 'glacier-map');
    layers[1].style.visibility = preview || map ? 'visible' : 'hidden';
    layers[1].classList.toggle('map-arriving', preview && !map);
    layers[1].style.setProperty('--handoff-workspace', transition.workspace);
    layers[1].inert = !map;
    layers[2].style.visibility = arena ? 'visible' : 'hidden';
    layers[2].inert = !arena;

    if (intro && !blending) {
      story.setVisible(false);
      updateMap(0,false);
      prologue(openingProgress);
    } else if (storyOwnsScene) {
      prologue(blending ? openingProgress : null);
      updateMap(0, false);
      source = undefined;
      story.setVisible(true);
      story.syncScroll(chapter === 'explorer' ? 4 : Math.min(3, index), index < 3 && chapter !== 'explorer' ? fraction : 0);
      if(blending) story.revealIndividual((openingProgress-3.55)/.45);
      else if(active === 'human-scale' && chapter === 'individual') story.revealIndividual(1);
    } else {
      prologue(null);
      story.setVisible(false);
      updateMap(map ? 1 : preview ? handoff : 0, map, source);
      if (map || arena) source = undefined;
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
    if (index < 0 && id !== 'arena' && id !== 'explorer') return;
    const departing = Boolean(workspace);
    if (departing) source = undefined;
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
        const heading = document.querySelector(link.hash === '#glacier-map' ? '#geographic-title' : '#chapter-title');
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

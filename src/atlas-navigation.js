export function chapterProgress(tops, height) {
  const index = Math.max(0, tops.findLastIndex(top => top <= height * 0.4));
  const fraction = Math.max(0, Math.min(1, (height - (tops[index + 1] ?? Infinity)) / (height * 0.6)));
  const mapProgress = Math.max(0, Math.min(1, (height - tops[4]) / (height * 0.6)));
  return { index, fraction, map: mapProgress ** 2 * (3 - 2 * mapProgress) };
}

export function mountAtlasNavigation(updateStory) {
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
  let destination, frame, active, workspace, mapVisible;

  function setWorkspace(id) {
    workspace = id;
    document.documentElement.classList.toggle('atlas-workspace', Boolean(id));
  }

  function centerCurrentLink() {
    const link = links.find(link => link.hash === '#' + active);
    if (link) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }

  function update() {
    frame = 0;
    const tops = stops.map(stop => stop.getBoundingClientRect().top);
    const { index, fraction, map } = chapterProgress(tops, innerHeight);
    if (!workspace && index === 4 && (!destination || destination === 'glacier-map')) {
      setWorkspace('glacier-map');
      window.scrollTo({ top: scrollY + tops[4], behavior: 'instant' });
    }

    const chapter = workspace ?? ids[Math.min(3, index)];
    const mapOpacity = workspace ? Number(workspace === 'glacier-map') : map;
    const arena = Number(workspace === 'arena');
    if (mapVisible !== (mapOpacity > 0)) {
      mapVisible = mapOpacity > 0;
      document.dispatchEvent(new CustomEvent('atlasmapvisibility', { detail: mapVisible }));
    }
    if (chapter === 'explorer') updateStory(4, 0);
    else if (!workspace) updateStory(Math.min(3, index), index < 3 ? fraction : 0);
    const interactive = chapter === 'glacier-map' ? 1 : arena ? 2 : 0;
    [1 - mapOpacity - arena, mapOpacity, arena].forEach((opacity, i) => {
      const layer = layers[i];
      layer.style.opacity = opacity;
      layer.style.visibility = opacity > 0 ? 'visible' : 'hidden';
      layer.style.transform = i === 1 && !workspace ? `translateY(${(1 - mapOpacity) * 24}px)` : '';
      layer.inert = i !== interactive;
    });

    if (chapter !== active) {
      active = chapter;
      links.forEach(link => {
        if (link.hash === '#' + chapter) link.setAttribute('aria-current', 'step');
        else link.removeAttribute('aria-current');
      });
      centerCurrentLink();
      if (interactive === 0) layers[0].scrollTop = 0;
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
    const index = ids.indexOf(id);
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
    go(link.hash.slice(1), true);
    if (link.matches('[data-atlas-link]')) {
      requestAnimationFrame(() => {
        const heading = document.querySelector(link.hash === '#glacier-map' ? '#geographic-title' : '#chapter-title');
        if (!heading.closest('[inert]')) heading.focus({ preventScroll: true });
      });
    }
  }, options);
  window.addEventListener('popstate', () => go(location.hash.slice(1) || ids[0]), options);
  for (const type of ['wheel', 'touchstart', 'pointerdown']) {
    window.addEventListener(type, () => { if (!workspace) destination = undefined; }, { ...options, passive: true });
  }
  window.addEventListener('scroll', schedule, { ...options, passive: true });
  window.addEventListener('resize', () => {
    centerCurrentLink();
    schedule();
  }, options);
  go(location.hash.slice(1) || ids[0]);
  schedule();
  if (import.meta.hot) import.meta.hot.dispose(() => {
    controller.abort();
    cancelAnimationFrame(frame);
    document.documentElement.classList.remove('atlas-workspace');
  });
}

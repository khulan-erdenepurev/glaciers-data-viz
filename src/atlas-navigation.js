export function chapterProgress(tops, height) {
  const index = Math.max(0, tops.findLastIndex(top => top <= height * 0.4));
  const progress = top => Math.max(0, Math.min(1, (height - top) / (height * 0.6)));
  const ease = t => t * t * (3 - 2 * t);
  return {
    index,
    fraction: progress(tops[index + 1] ?? Infinity),
    map: ease(progress(tops[5])),
    arena: ease(progress(tops[6])),
  };
}

// Scroll landmarks drive both native travel and direct links. All three stages stay mounted.
export function mountAtlasNavigation(updateStory) {
  const nav = document.querySelector('.chapter-nav');
  const links = [...nav.querySelectorAll('a')];
  const ids = links.map(link => link.hash.slice(1));
  const stops = [...document.querySelectorAll('.story-step'), ...document.querySelectorAll('.atlas-stop')];
  const layers = ['.story-stage', '#glacier-map', '#arena'].map(selector => document.querySelector(selector));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let destination, frame, active, previousMap;
  const controller = new AbortController();
  const options = { signal: controller.signal };

  function update() {
    frame = 0;
    const height = innerHeight;
    const tops = stops.map(stop => stop.getBoundingClientRect().top);
    const {index, fraction, map, arena} = chapterProgress(tops,height);
    updateStory(Math.min(4,index), fraction);
    if (map !== previousMap) {
      previousMap = map;
      document.dispatchEvent(new CustomEvent('atlasmapentry', {detail:map}));
    }
    [1-map, map*(1-arena), arena].forEach((alpha, i) => {
      const layer = layers[i];
      layer.style.opacity = alpha;
      layer.style.setProperty('--caption-visibility',Math.max(0, (alpha-.55)/.45));
      layer.style.visibility = alpha > 0 ? 'visible' : 'hidden';
      layer.style.transform = 'translateY(' + (i === 0 ? -18*map : i === 1 ? (1-map)*32-arena*18 : (1-arena)*32) + 'px)';
      layer.inert = i !== (index < 5 ? 0 : index - 4);
    });
    if (index !== active) {
      active = index;
      links.forEach((link,i) => i === index ? link.setAttribute('aria-current','step') : link.removeAttribute('aria-current'));
      nav.scrollLeft = links[index].offsetLeft - nav.clientWidth/2 + links[index].offsetWidth/2;
      document.dispatchEvent(new CustomEvent('atlaschapter', {detail:ids[index]}));
    }
    if (destination === index) destination = undefined;
    if (destination === undefined && location.hash !== '#' + ids[index]) history.replaceState(null,'','#' + ids[index]);
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  function go(id, smooth) {
    const index = ids.indexOf(id);
    if (index < 0) return;
    destination = index;
    window.scrollTo({top:scrollY + stops[index].getBoundingClientRect().top, behavior:smooth && !reduced.matches ? 'smooth' : 'instant'});
    schedule();
  }
  document.querySelector('.atlas-bar').addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null,'',link.hash);
    go(link.hash.slice(1),true);
  },options);
  window.addEventListener('popstate',()=>go(location.hash.slice(1),false),options);
  for (const type of ['wheel','touchstart','pointerdown']) window.addEventListener(type,()=>{ destination=undefined; },{...options,passive:true});
  window.addEventListener('scroll',schedule,{...options,passive:true});
  window.addEventListener('resize',schedule,options);
  go(location.hash.slice(1) || ids[0],false);
  schedule();
  if(import.meta.hot) import.meta.hot.dispose(()=>{controller.abort();cancelAnimationFrame(frame);});
}

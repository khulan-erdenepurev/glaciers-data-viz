import { encodeIceStock } from './ice-stock.js';
import { dualVolume, renderVolume } from './volume-format.js';
import { mountSeasonLegend } from './season-legend.js';
import { bindFormationToggle, bindIceStockToggle } from './formation-mode.js';
import { arenaGlaciers, arenaModes, arenaCubeCapacity, arenaHistory, encodeGlacier, hydrologicalYear } from './arena-data.js';
import { createArenaScene } from './arena-scene.js';
import './arena.css';

const number = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6 });
const signed = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6, signDisplay: 'exceptZero' });

function wheelStep(control, step, signal) {
  let last = -Infinity;
  control.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.5) return;
    event.preventDefault();
    const first = event.timeStamp - last > 160;
    last = event.timeStamp;
    if (first) step(Math.sign(event.deltaX));
  }, { passive: false, signal });
}

export function mountGlacierArena(root, records, formationMode) {
  const controller = new AbortController();
  const { signal } = controller;
  const get = selector => root.querySelector(selector);
  const history = arenaHistory(records);
  const years = [...history.keys()].sort((a, b) => a - b);
  const columns = get('.arena-columns');
  const scroller = get('.arena-scroll');
  const yearControl = get('#arena-year');
  const earlier = get('#arena-earlier');
  const later = get('#arena-later');
  const back = get('#arena-back');
  const title = get('#arena-title');
  const modes = [...root.querySelectorAll('[data-mode]')];
  let year = years.includes(2025) ? 2025 : years.at(-1);
  let mode = 'volume';
  const stockCapacity = Math.max(1, ...records.map(row => encodeIceStock(row).slots));
  let duel = null;
  let scene;
  let inspected;
  let scrollBeforeDuel = 0;
  yearControl.replaceChildren(...years.toReversed().map(end => new Option(hydrologicalYear(end), end)));

  get('#arena-histories').replaceChildren(...arenaGlaciers.map(glacier => {
    const observed = years.filter(end => history.get(end).has(glacier.id));
    const ranges = [];
    for (const end of observed) {
      const last = ranges.at(-1);
      if (last && end === last[1] + 1) last[1] = end;
      else ranges.push([end, end]);
    }
    const caption = ranges.map(([start, end]) => start === end ? start : `${start}–${end}`).join(', ');
    const li = document.createElement('li');
    li.textContent = `${glacier.name} · ${glacier.id} · ${caption || 'No records'} (${observed.length} fixed-date end years)`;
    return li;
  }));

  mountSeasonLegend(get('#arena-unit'));
  let selectedFromMap;
  document.addEventListener('atlasarenaselection', ({ detail }) => {
    year = years.reduce((nearest, observed) => Math.abs(observed - detail.year) < Math.abs(nearest - detail.year) ? observed : nearest);
    selectedFromMap = detail.id;
    duel = null;
    render();
  }, { signal });

  function inspect(glacier) {
    scrollBeforeDuel = scroller.scrollLeft;
    inspected = glacier.id;
    duel = [glacier, arenaGlaciers.find(other => other.id === (glacier.id === arenaGlaciers[0].id
      ? arenaGlaciers[1].id : arenaGlaciers[0].id))];
    render();
    scroller.scrollLeft = 0;
    root.scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  const cards = [];
  function configureCard(card, glacier, index) {
    const id = glacier.id;
    card.heading.textContent = glacier.name;
    card.inspect.dataset.inspect = id;
    card.inspect.setAttribute('aria-label', `Inspect ${glacier.name}`);
    if (!duel) return;
    card.select.setAttribute('aria-label', index ? 'Right glacier' : 'Left glacier');
    card.select.value = id;
    const other = duel[1 - index].id;
    for (const option of card.select.options) option.disabled = option.value === other;
  }

  function mountCards(items) {
    columns.replaceChildren();
    cards.length = 0;
    items.forEach((glacier, index) => {
      const card = document.createElement('article');
      card.className = 'arena-card';
      card.innerHTML = `
        <div class="arena-card-name"><h3></h3><select></select><p class="arena-area"></p></div>
        <div class="arena-winter"><span class="arena-reading-label">Winter balance</span><strong></strong></div>
        <div class="arena-summer"><span class="arena-reading-label">Summer balance</span><strong></strong></div>
        <div class="arena-stock" hidden><span class="arena-reading-label">Estimated ice stock</span><strong></strong></div>
        <div class="arena-net"><span class="arena-reading-label">Annual net</span> <strong></strong><p></p></div>
        <button type="button" class="arena-inspect"></button>`;
      const select = card.querySelector('select');
      select.hidden = !duel;
      const inspectButton = card.querySelector('.arena-inspect');
      inspectButton.hidden = Boolean(duel);
      inspectButton.textContent = 'Inspect ↗';
      if (duel) {
        select.replaceChildren(...arenaGlaciers.map(g => new Option(g.name, g.id)));
        function replace(id) {
          duel[index] = arenaGlaciers.find(g => g.id === id);
          render();
        }
        select.addEventListener('change', () => replace(select.value));
        wheelStep(select, direction => {
          const available = arenaGlaciers.filter(g => g.id !== duel[1 - index].id);
          const current = available.findIndex(g => g.id === select.value);
          replace(available[(current + direction + available.length) % available.length].id);
        }, signal);
      } else {
        card.addEventListener('click', () => inspect(glacier));
      }
      columns.append(card);
      cards.push({ card, select, heading: card.querySelector('h3'), inspect: inspectButton });
    });
  }

  function render() {
    const items = duel || arenaGlaciers;
    root.dataset.view = duel ? 'duel' : 'arena';
    title.textContent = duel ? 'Glacier duel' : 'Glacier arena';
    get('#arena-kicker').textContent = duel ? '07 / Paired glacier records' : '07 / Glacier comparison';
    get('#arena-scroll-note').textContent = duel ? 'Scroll sideways to view both glaciers ↔' : 'Scroll sideways to view all glaciers ↔';
    get('#arena-year-caption').textContent = hydrologicalYear(year);
    get('#arena-quantity-caption').textContent = mode === 'stock' ? 'Modelled ice stock' : 'Ice stock and seasonal balances';
    yearControl.value = year;
    const index = years.indexOf(year);
    earlier.disabled = index <= 0;
    later.disabled = index >= years.length - 1;
    back.hidden = !duel;
    modes.forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === mode));
    if (cards.length !== items.length) mountCards(items);

    const observations = history.get(year);
    const exactRows = [];
    const data = items.map((glacier, i) => {
      const record = observations.get(glacier.id);
      const encoded = encodeGlacier(record, mode === 'stock' ? 'volume' : mode);
      const stock = encodeIceStock(record);
      const volumes = mode === 'specific' ? encodeGlacier(record, 'volume') : encoded;
      const exactRow = document.createElement('tr');
      for (const reading of [glacier.name, ...[volumes.winter.value, volumes.summer.value, volumes.annual]
        .map(value => dualVolume(value, { exact: true, signed: true })), dualVolume(stock.volume, { words: true })]) {
        exactRow.insertCell().textContent = reading;
      }
      exactRows.push(exactRow);
      const card = cards[i];
      configureCard(card, glacier, i);
      card.card.toggleAttribute('data-map-selected', glacier.id === selectedFromMap);
      card.card.querySelector('.arena-area').textContent = record?.area != null
        ? `${number.format(record.area)} km²` : 'Area unavailable';
      for (const [className, value] of [['winter', encoded.winter.value], ['summer', encoded.summer.value], ['net', encoded.annual]]) {
        const label = card.card.querySelector(`.arena-${className} strong`);
        if (mode !== 'specific') {
          renderVolume(label, value, { signed: true });
          label.title = dualVolume(value, { signed: true, exact: true });
        } else {
          label.textContent = value === null ? 'Unavailable' : `${signed.format(value)} ${arenaModes.specific.label}`;
          label.removeAttribute('title');
        }
      }
      const reading = card.card.querySelector('.arena-stock');
      reading.hidden = mode !== 'stock';
      renderVolume(reading.querySelector('strong'), stock.volume);
      for (const key of ['winter','summer','net']) card.card.querySelector('.arena-' + key).hidden = mode === 'stock';
      const note = card.card.querySelector('.arena-net p');
      const { winter, summer } = encoded;
      note.textContent = record ? `${winter.count} winter / ${summer.count} summer cubes` : 'No record for this year';
      note.title = record ? `Partial cells · winter ${dualVolume(winter.remainder, {exact: true})} / summer ${dualVolume(summer.remainder, {exact: true})}` : '';
      return { id: glacier.id, name: glacier.name, winter, summer, stock };
    });
    get('#arena-exact tbody').replaceChildren(...exactRows);
    get('#arena-zero-label').textContent = duel ? '0 / equilibrium' : '0';
    const available = items.filter(glacier => observations.has(glacier.id)).length;
    get('#arena-coverage').textContent = `${hydrologicalYear(year)} · GLAMOS records for ${available} of ${items.length} glaciers. Remainders appear as partial cubes.`;
    root.dataset.quantity = mode;
    get('#arena-definition').textContent = mode === 'stock' ? 'Deep blue shows estimated ice stock from GLAMOS area. The estimated stock is a separate quantity from seasonal change.' : mode === 'volume'
      ? 'Total volume in m³ = specific balance in mm × area in km² × 1,000.'
      : 'Readings use specific balance per unit area. Cubes still show total volume.';
    scene?.show(data);
  }

  function stepYear(step) {
    const next = years[years.indexOf(year) + step];
    if (next === undefined) return;
    year = next;
    render();
  }
  yearControl.addEventListener('change', () => { year = Number(yearControl.value); render(); }, { signal });
  earlier.addEventListener('click', () => stepYear(-1), { signal });
  later.addEventListener('click', () => stepYear(1), { signal });
  wheelStep(get('.arena-year'), stepYear, signal);
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    render();
  }
  modes.forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode), { signal }));
  wheelStep(get('.arena-modes'), step => setMode(step > 0 ? 'specific' : 'volume'), signal);
  back.addEventListener('click', () => {
    duel = null;
    render();
    root.scrollTop = 0;
    scroller.scrollLeft = scrollBeforeDuel;
    columns.querySelector(`[data-inspect="${inspected}"]`)?.focus({ preventScroll: true });
  }, { signal });

  root.hidden = false;
  bindIceStockToggle(root, formationMode, visible => scene?.setIceStock(visible), signal);
  bindFormationToggle(root, formationMode, mode => {
    scene?.setFormation(mode);
    render();
  }, signal);
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    try {
      scene = createArenaScene(get('.arena-cubes'), arenaCubeCapacity(records), arenaGlaciers.length, stockCapacity);
      scene.setFormation(formationMode.current, true);
      scene.setIceStock(formationMode.showIceStock);
      const plot = get('.arena-plot');
      const engage = get('#arena-engage');
      function setEngaged(active) {
        root.toggleAttribute('data-orbiting',active);
        scene.engage(active);
        engage.textContent = active ? 'Return to page' : 'Explore in 3D';
        engage.setAttribute('aria-pressed',String(active));
        if (!active) scene.reset();
      }
      engage.addEventListener('click',()=>setEngaged(!root.hasAttribute('data-orbiting')),{signal});
      get('#arena-reset-orbit').addEventListener('click',()=>scene.reset(),{signal});
      document.addEventListener('keydown',event=>{if(event.key==='Escape' && root.hasAttribute('data-orbiting')) setEngaged(false);},{signal});
      document.addEventListener('atlaschapter',event=>{if(event.detail!=='arena' && root.hasAttribute('data-orbiting')) setEngaged(false);},{signal});
      plot.addEventListener('click', event => {
        if (duel || root.hasAttribute('data-orbiting')) return;
        const bounds = plot.getBoundingClientRect();
        const glacier = arenaGlaciers[Math.floor((event.clientX - bounds.left) / bounds.width * arenaGlaciers.length)];
        if (glacier) inspect(glacier);
      }, { signal });
      render();
    } catch (error) {
      console.warn('Glacier arena renderer unavailable', error);
      get('#arena-render-message').hidden = false;
    }
  });
  observer.observe(root);

  if (import.meta.hot) import.meta.hot.dispose(() => {
    observer.disconnect();
    controller.abort();
    scene?.dispose();
  });
}

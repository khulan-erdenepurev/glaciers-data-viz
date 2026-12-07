import { zurichEstimateBasis, zurichIndicatorSource } from './annual-water.js';
import { connectInspection } from './inspection-leader.js';
import { encodeIceStock } from './ice-stock.js';
import { mapSeasons } from './geographic-explorer-data.js';
import { dualVolume, renderVolume } from './volume-format.js';
import { scaleLinear, select, pointer } from 'd3';
import { bindComponentLegend, mountSeasonLegend } from './season-legend.js';
import { bindFormationToggle, bindIceStockToggle } from './formation-mode.js';
import { glaciers } from './data.js';
import { municipalContext, nearestObservation, seasonalBalance, seasonalScale } from './seasonal-balance.js';

const number = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 3 });
const areaFormat = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 8 });
const signed = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 6, signDisplay: 'exceptZero' });
const hydroYear = year => `${year - 1}/${String(year).slice(-2)}`;
const value = (volume, units) => volume === null ? 'Unavailable' : `${signed.format(volume)} ${units}`;

export function mountGlacierExplorer({ get, observations, zurich, scene, signal, onSelection, formationMode }) {
  const glacier = get('explorer-glacier');
  const year = get('explorer-year');
  const timeline = select(get('explorer-timeline'));
  const byGlacier = new Map(glaciers.map(g => [g.id, observations.filter(row => row.glacierId === g.id)]));
  const annual = observations.map(row => row.annual).filter(Number.isFinite);
  const y = scaleLinear().domain([Math.min(0, ...annual), Math.max(0, ...annual)]).nice().range([74, 8]);
  const x = scaleLinear().range([58, 794]);
  let records;
  let coverageSummary;
  let record;
  let selectedYear = 2025;
  let component, hover;
  const stockCapacity = Math.max(1, ...observations.map(row => encodeIceStock(row).slots));
  const legend = get('seasonal-legend');
  const stage = get('cube-stage');
  // Place the leader over the workspace, including the separate legend column.
  const leader = connectInspection(stage, legend, stage.closest('.story-stage'));
  mountSeasonLegend(legend);
  const renderInspection = bindComponentLegend(legend, choice => {
    const next = choice === component ? null : choice;
    component = next;
    hover = null;
    if (record) inspect();
  }, signal);

  function inspect() {
    const selected = hover || component;
    const name = glaciers.find(item => item.id === glacier.value)?.name;
    let reading;
    if (selected === 'stock') reading = encodeIceStock(record);
    else if (selected && record) {
      const { volume, cubes } = seasonalBalance(record)[selected];
      reading = { volume, ...cubes };
    }
    const button = renderInspection(selected, name, reading);
    scene?.setInspection(selected, anchor => leader(anchor, button));
  }
  glacier.replaceChildren(...glaciers.map(g => new Option(g.name, g.id)));

  function drawHistory() {
    const first = records[0].year, last = records.at(-1).year;
    x.domain([first - 0.5, last + 0.5]);
    const barWidth = Math.min(18, (x(1) - x(0)) * 0.8);
    timeline.selectAll('*').remove();
    for (const tick of y.ticks(3)) {
      timeline.append('line').attr('x1', 54).attr('x2', 808).attr('y1', y(tick)).attr('y2', y(tick))
        .attr('stroke', tick === 0 ? '#65777b' : '#d6dfe0');
      timeline.append('text').attr('x', 48).attr('y', y(tick) + 4).attr('text-anchor', 'end').text(number.format(tick));
    }
    timeline.selectAll('rect').data(records.filter(r => r.annual !== null)).join('rect')
      .attr('x', r => x(r.year) - barWidth / 2).attr('width', barWidth)
      .attr('y', r => Math.min(y(r.annual), y(0))).attr('height', r => Math.max(1, Math.abs(y(r.annual) - y(0))))
      .append('title').text(r => `${hydroYear(r.year)} · ${value(r.annual, 'mm w.e.')}`);
    const gaps = [];
    records.slice(1).forEach((r, i) => {
      const start = records[i].year + 1, end = r.year - 1;
      if (start > end) return;
      const label = start === end ? String(start) : `${start}–${end}`;
      gaps.push(label);
      if (x(end) - x(start) > 90) timeline.append('text').attr('x', x((start + end) / 2))
        .attr('y', 58).attr('text-anchor', 'middle').text('No records');
    });
    for (const tick of new Set([first, last])) timeline.append('text').attr('x', x(tick))
      .attr('y', 94).attr('text-anchor', 'middle').text(tick);
    timeline.append('line').attr('class', 'selected-year').attr('y1', 3).attr('y2', 78);
    coverageSummary = `${first}–${last} · ${records.length} fixed-date end years. ${gaps.length
      ? 'Missing: ' + gaps.join(', ') + '.' : 'Continuous annual coverage.'}`;
  }

  function updateContext() {
    const { water, ratio } = municipalContext(zurich, seasonalBalance(record).annual);
    const amount = water.volumeM3 === null ? 'Zürich municipality volume unavailable'
      : `Zürich · ${dualVolume(water.volumeM3)} estimated municipal water use`;
    const comparison = ratio === null ? (record.annual >= 0 && record.annual !== null
      ? 'No annual glacier net loss in this year.' : 'Loss ratio unavailable.')
      : `Annual net loss is about ${number.format(ratio)}× the Zürich estimate by volume.`;
    get('explorer-context').textContent = `${amount}. ${zurichEstimateBasis}. This benchmark stays fixed across glacier years. ${comparison}`;
    get('explorer-water-source').href = zurichIndicatorSource;
  }

  function showYear(next, requestedYear = next.year) {
    record = next;
    selectedYear = next.year;
    year.value = String(selectedYear);
    const fallback = requestedYear === next.year ? '' :
      `No record for ${hydroYear(requestedYear)}. Showing ${hydroYear(next.year)}, the nearest available year. `;
    get('year-coverage').textContent = fallback + coverageSummary;
    get('year-back').disabled = next === records[0];
    get('year-forward').disabled = next === records.at(-1);
    const { winter, summer, annual } = seasonalBalance(next);
    for (const [name, season] of Object.entries({ winter, summer })) {
      renderVolume(get(name + '-value'), season.volume, { signed: true });
      get(name + '-specific').textContent = value(season.balance, 'mm w.e.');
    }
    renderVolume(get('explorer-net'), annual, { signed: true });
    get('explorer-scale').textContent = `Glacier area ${next.area === null ? 'unavailable' : areaFormat.format(next.area) + ' km²'}`;
    get('explorer-measurement').textContent = `${hydroYear(next.year)} · Area ${next.area === null ? 'unavailable' : next.area + ' km²'} · Annual net (winter + summer) ${value(next.annual, 'mm w.e.')}, or ${dualVolume(annual, { exact: true, signed: true })}. Winter ${dualVolume(winter.volume, {exact: true, signed: true})}. Summer ${dualVolume(summer.volume, {exact: true, signed: true})}.`;
    get('explorer-remainders').textContent = [['Winter', winter], ['Summer', summer]].map(([name, { cubes }]) =>
      name + (cubes ? `: ${cubes.count} whole cubes, ${dualVolume(cubes.remainder, { exact: true })} shown as a partial cube.` : ': volume unavailable.')).join(' ');
    timeline.selectAll('rect').classed('is-selected', r => r.year === selectedYear);
    timeline.select('.selected-year').attr('x1', x(selectedYear)).attr('x2', x(selectedYear));
    scene?.show([winter.volume, summer.volume], seasonalScale,
      { stock: encodeIceStock(next), seasons: mapSeasons(next), capacity: stockCapacity });
    get('season-axis').hidden = false;
    inspect();
    updateContext();
  }

  function loadHistory() {
    records = byGlacier.get(glacier.value);
    year.replaceChildren(...records.map(r => new Option(hydroYear(r.year), r.year)));
    drawHistory();
    showYear(nearestObservation(records, selectedYear), selectedYear);
  }

  let lastProbe = -Infinity;
  stage.addEventListener('pointermove', event => {
    if (event.buttons || event.pointerType !== 'mouse' || event.timeStamp - lastProbe < 90) return;
    lastProbe = event.timeStamp;
    const result = scene?.pickSeason(event);
    if (result === hover) return;
    hover = result;
    inspect();
  }, { signal });
  stage.addEventListener('pointerleave', () => { hover = null; if (record) inspect(); }, { signal });
  stage.addEventListener('click', event => {
    const result = scene?.pickSeason(event);
    if (result) { component = result; inspect(); }
  }, { signal });
  bindFormationToggle(get('seasonal-formations'), formationMode, mode => scene?.setFormation(mode), signal);
  bindIceStockToggle(get('seasonal-formations'), formationMode, visible => scene?.setIceStock(visible), signal);
  glacier.addEventListener('change', () => { loadHistory(); onSelection(glacier.value); }, { signal });
  year.addEventListener('change', () => showYear(records[year.selectedIndex]), { signal });
  for (const [id, dir] of [['year-back', -1], ['year-forward', 1]]) {
    get(id).addEventListener('click', () => showYear(records[year.selectedIndex + dir]), { signal });
  }
  function selectAtPointer(event) {
    const endYear = Math.round(x.invert(pointer(event, timeline.node())[0]));
    const found = records.find(r => r.year === endYear);
    if (found && found !== record) showYear(found);
  }
  const plot = timeline.node(), play = get('season-play');
  let timer;
  function pause() {
    clearInterval(timer);
    timer = undefined;
    play.textContent = 'Play years';
  }
  play.addEventListener('click', () => {
    if (timer) return pause();
    if (record === records.at(-1)) showYear(records[0]);
    play.textContent = 'Pause';
    timer = setInterval(() => {
      showYear(records[year.selectedIndex + 1]);
      if (record === records.at(-1)) pause();
    }, 650);
  }, {signal});
  for (const control of [glacier, year, get('year-back'), get('year-forward')]) {
    control.addEventListener('click', pause, {signal});
    control.addEventListener('change', pause, {signal});
  }
  document.addEventListener('atlaschapter',event=>{ if(event.detail!=='explorer') pause(); },{signal});
  signal.addEventListener('abort',pause,{once:true});
  plot.addEventListener('pointerdown', event => {
    pause();
    plot.setPointerCapture(event.pointerId);
    selectAtPointer(event);
  },{signal});
  plot.addEventListener('pointermove', event => {
    if(plot.hasPointerCapture(event.pointerId)) selectAtPointer(event);
  },{signal});
  plot.addEventListener('click',selectAtPointer,{signal});
  return {
    preview(glacierId) {
      const { winter, summer } = seasonalBalance(nearestObservation(byGlacier.get(glacierId), selectedYear));
      return [winter.volume, summer.volume];
    },
    enter(glacierId, year) {
      component = hover = null;
      if (year !== undefined) selectedYear = year;
      glacier.value = glacierId;
      loadHistory();
    },
  };
}

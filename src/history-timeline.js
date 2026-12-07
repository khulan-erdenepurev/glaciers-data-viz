import { line } from 'd3';
import { cumulativeNetBalance, netHistory } from './atlas-story-data.js';
import { dualVolume } from './volume-format.js';

const season = year => `${year - 1}/${String(year).slice(-2)}`;
const reading = value => dualVolume(value, { signed: true, words: true });
// The GLAMOS fixed-date area and balance fields resolve to hundredths of a cubic metre.
const exact = value => dualVolume(Number.isFinite(value) ? Number(value.toFixed(2)) : value, {
  signed: true, exact: true,
});
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function annualBalancePath(history, groupSize, extent) {
  return line()
    .defined(entry => entry.count === groupSize && entry.value !== null)
    .x((_, index) => 100 * (index + .5) / history.length)
    .y(entry => 50 - 46 * entry.value / extent)(history);
}

export function cumulativeHistory(history, groupSize) {
  let total = 0, skipped = 0;
  return history.map(({ value, count }) => {
    if (count !== groupSize || value === null) {
      skipped++;
      return { value: null, skipped };
    }
    total += value;
    return { value: total, skipped };
  });
}

function yearSpans(years) {
  const spans = [];
  for (const year of years) {
    const previous = spans.at(-1);
    if (previous?.[1] === year - 1) previous[1] = year;
    else spans.push([year, year]);
  }
  return spans.map(([start, end]) => start === end ? String(start) : `${start}–${end}`).join(', ');
}

export function mountHistoryTimeline(root, records, glacierCount, initialYear, selectYear, setTimelineHeight, signal) {
  const get = selector => root.querySelector(selector);
  const track = get('.timeline-track');
  const bars = get('.timeline-bars');
  const path = get('.timeline-line path');
  const cumulativePath = get('.timeline-cumulative path');
  const cumulativeToggle = get('[data-history-cumulative]');
  const scale = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
  const tooltip = get('.timeline-tip');
  const expand = get('[data-history-expand]');
  const grip = get('.timeline-resize');
  const summary = get('[data-history-value]');
  const coverage = get('[data-history-coverage]');
  const gaps = get('[data-history-gaps]');
  const shownYear = get('[data-map-year]');
  const yearInput = get('[data-history-year]');
  const startInput = get('[data-history-start]');
  const endInput = get('[data-history-end]');
  const play = get('[data-play]');
  const archive = get('[data-history-archive]');
  const fullStart = Math.min(...records.map(row => row.year));
  const last = Math.max(...records.map(row => row.year));
  const sharedStart = clamp(1967, fullStart, last);
  let first = sharedStart, current = initialYear, start = first, end = last;
  let mode = 'year', selected, name = 'Five glaciers', groupSize = glacierCount;
  let history, cumulative, timer, drag, preview, focusedInput, sizing, emphasis;
  let pendingYear, scrubFrame;
  const options = { signal };

  const position = year => (year - first + .5) / (last - first + 1) * 100;
  const at = year => history[year - first];
  const describeYear = year => {
    const entry = at(year);
    if (!entry?.count) return `${season(year)} · No observation`;
    if (entry.count !== groupSize) return `${season(year)} · ${entry.count}/${groupSize} glaciers · Partial coverage`;
    return `${season(year)} · ${exact(entry.value)}`;
  };

  function drawChart() {
    history = netHistory(records, selected, first, last);
    const extent = Math.max(1, ...history.map(({ value, count }) => count === groupSize ? Math.abs(value) : 0));
    path.setAttribute('d', annualBalancePath(history, groupSize, extent) ?? '');
    cumulative = cumulativeHistory(history, groupSize);
    const values = cumulative.flatMap(entry => entry.value === null ? [] : [entry.value]);
    const min = Math.min(0, ...values), max = Math.max(0, ...values);
    const project = value => 96 - 92 * (value - min) / (max - min || 1);
    const cumulativeLine = line()
      .defined(entry => entry.value !== null)
      .x((_, index) => index === 0 ? 0 : position(first + index - 1))
      .y(entry => project(entry.value));
    cumulativePath.setAttribute('d', cumulativeLine([
      { value: cumulative[0]?.value === null ? null : 0 }, ...cumulative,
    ]) ?? '');
    get('[data-cumulative-max]').textContent = scale.format(max);
    get('[data-cumulative-min]').textContent = scale.format(min);
    emphasis = undefined;
    bars.replaceChildren(...history.map(entry => {
      const mark = document.createElement('i');
      const { count, value } = entry;
      mark.dataset.type = count === 0 ? 'gap' : count < groupSize ? 'partial' : value === 0 ? 'zero' : value > 0 ? 'gain' : 'loss';
      if (mark.dataset.type === 'gain' || mark.dataset.type === 'loss') {
        mark.style.setProperty('--bar-height', `${46 * Math.abs(value) / extent}%`);
        mark.style.setProperty('--point-y', `${50 - 46 * value / extent}%`);
      }
      return mark;
    }));
    get('[data-first]').textContent = first;
    get('[data-last]').textContent = last;
    for (const input of [yearInput, startInput, endInput]) {
      input.min = first;
      input.max = last;
    }
    render();
  }

  function expandedReading(year) {
    const annual = at(year);
    const running = cumulative[year - first];
    const balance = annual?.count === groupSize ? exact(annual.value) :
      annual?.count ? `Partial coverage · ${annual.count}/${groupSize} glaciers` : 'No observation';
    const total = running?.value != null
      ? exact(running.value) + (running.skipped ? ` · ${running.skipped} excluded` : '') : 'Unavailable';
    return `${season(year)}\nAnnual · ${balance}\nCumulative · ${total}`;
  }

  function render() {
    shownYear.textContent = mode === 'interval' ? `3D · ${season(current)}` : season(current);
    yearInput.value = current;
    startInput.max = end;
    endInput.min = start;
    startInput.value = start;
    endInput.value = end;
    const expanded = !cumulativeToggle.hidden;
    for (const [input, year] of [[yearInput, current], [startInput, start], [endInput, end]]) {
      input.setAttribute('aria-valuetext', expanded ? expandedReading(year).replaceAll('\n', ' · ') : describeYear(year));
    }
    track.classList.toggle('has-preview', preview !== undefined && preview !== current);
    track.style.setProperty('--preview', `${position(preview ?? current)}%`);
    track.style.setProperty('--active', `${position(current)}%`);
    track.style.setProperty('--start', `${position(start)}%`);
    track.style.setProperty('--end', `${position(end)}%`);

    const focusYear = focusedInput === startInput ? start : focusedInput === endInput ? end : current;
    const tipYear = preview ?? (focusedInput ? focusYear : undefined);
    const focusMark = expanded && tipYear !== undefined ? bars.children[tipYear - first] : undefined;
    if (focusMark !== emphasis) {
      emphasis?.removeAttribute('data-emphasis');
      focusMark?.setAttribute('data-emphasis', '');
      emphasis = focusMark;
    }
    tooltip.hidden = tipYear === undefined;
    if (tipYear !== undefined) {
      const text = expanded ? expandedReading(tipYear) : describeYear(tipYear);
      if (tooltip.textContent !== text) tooltip.textContent = text;
      track.style.setProperty('--tip-x', `${position(tipYear)}%`);
    }

    if (mode === 'year') {
      const year = current;
      const entry = at(year);
      const count = entry?.count ?? 0;
      const value = count === groupSize ? reading(entry.value) : count ? `Partial · ${count}/${groupSize} glaciers` : 'No observation';
      summary.textContent = `${name} · ${value}`;
      summary.title = describeYear(year);
      coverage.textContent = `${name} · ${describeYear(year)}`;
      gaps.textContent = groupSize > 1 ? 'A group bar requires observations for all five glaciers in the same year.' : '';
      return;
    }

    const { total, covered, complete, observations, missing, incomplete } = cumulativeNetBalance(history, start, end, groupSize);
    const period = start === end ? season(start) : `${season(start)}–${season(end)}`;
    const length = end - start + 1;
    const net = total === null ? 'No complete observations' : `Net ${total < 0 ? 'loss' : total > 0 ? 'gain' : 'change'} ${reading(total)}`;
    summary.textContent = `${period} · ${net} · ${complete}/${length} years used`;
    summary.title = total === null ? 'No complete observations' : exact(total);
    coverage.textContent = `${name} · ${period}. ${covered} of ${length} years observed (${observations} usable glacier records). ${complete} complete ${complete === 1 ? 'year' : 'years'} used.${total === null ? '' : ` Exact net change ${exact(total)}.`}`;
    gaps.textContent = [
      missing.length ? `Missing end years ${yearSpans(missing)}.` : 'No fully missing years.',
      incomplete.length ? `Partial end years excluded ${yearSpans(incomplete)}.` : '',
    ].filter(Boolean).join(' ');
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
    play.textContent = 'Play';
  }

  function changeYear(year) {
    preview = undefined;
    const next = clamp(year, first, last);
    if (next === current) render();
    else selectYear(next);
  }

  function changeEdge(edge, year) {
    if (edge === 'start') start = clamp(year, first, end);
    else end = clamp(year, start, last);
    render();
  }

  for (const button of root.querySelectorAll('[data-history-mode]')) {
    button.addEventListener('click', () => {
      mode = root.dataset.mode = button.dataset.historyMode;
      preview = focusedInput = undefined;
      if (mode === 'interval') stop();
      for (const option of root.querySelectorAll('[data-history-mode]')) {
        option.setAttribute('aria-pressed', String(option === button));
      }
      yearInput.hidden = get('[data-history-playback]').hidden = mode === 'interval';
      for (const item of [startInput, endInput, get('.timeline-band'), ...root.querySelectorAll('.timeline-handle')]) {
        item.hidden = mode !== 'interval';
      }
      render();
    }, options);
  }

  const styles = [...root.querySelectorAll('[data-history-style]')];
  for (const button of styles) {
    button.addEventListener('click', () => {
      root.dataset.style = button.dataset.historyStyle;
      for (const option of styles) option.setAttribute('aria-pressed', String(option === button));
    }, options);
  }

  function heightLimits() {
    const { minHeight, maxHeight } = getComputedStyle(root);
    return [parseFloat(minHeight), parseFloat(maxHeight)];
  }

  function updateHeight(value) {
    const [min, max] = heightLimits();
    const height = clamp(value, min, max);
    const expanded = height > min + 2;
    if (expanded) root.style.setProperty('--history-height', `${height}px`);
    else root.style.removeProperty('--history-height');
    expand.setAttribute('aria-expanded', String(expanded));
    expand.textContent = expanded ? 'Collapse' : 'Expand';
    if (cumulativeToggle.hidden === expanded) {
      cumulativeToggle.hidden = !expanded;
      updateCumulative();
      render();
    }
  }

  function updateCumulative() {
    root.toggleAttribute('data-cumulative', !cumulativeToggle.hidden &&
      cumulativeToggle.getAttribute('aria-pressed') === 'true');
  }

  cumulativeToggle.addEventListener('click', () => {
    const pressed = cumulativeToggle.getAttribute('aria-pressed') === 'true';
    cumulativeToggle.setAttribute('aria-pressed', String(!pressed));
    updateCumulative();
  }, options);

  function publishHeight() {
    const height = root.getBoundingClientRect().height;
    if (!height) return;
    const [min, max] = heightLimits();
    root.parentElement.style.setProperty('--timeline-height', `${height}px`);
    grip.setAttribute('aria-valuenow', String(Math.round(100 * clamp((height - min) / (max - min || 1), 0, 1))));
    grip.setAttribute('aria-valuetext', `${Math.round(height)} pixels high`);
    setTimelineHeight(height);
  }

  const chartSize = new ResizeObserver(publishHeight);
  chartSize.observe(root);
  signal.addEventListener('abort', () => chartSize.disconnect(), { once: true });
  expand.addEventListener('click', () => {
    const [min, max] = heightLimits();
    updateHeight(expand.getAttribute('aria-expanded') === 'true' ? min : max);
  }, options);
  grip.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    sizing = { id: event.pointerId, y: event.clientY, height: root.getBoundingClientRect().height };
    grip.setPointerCapture(event.pointerId);
    root.setAttribute('data-resizing', '');
  }, options);
  grip.addEventListener('pointermove', event => {
    if (sizing?.id === event.pointerId) updateHeight(sizing.height + sizing.y - event.clientY);
  }, options);
  grip.addEventListener('lostpointercapture', () => {
    sizing = undefined;
    root.removeAttribute('data-resizing');
  }, options);
  grip.addEventListener('keydown', event => {
    const height = root.getBoundingClientRect().height;
    const [min, max] = heightLimits();
    const sizes = { ArrowDown: height - 24, ArrowUp: height + 24, Home: min, End: max };
    if (!Object.hasOwn(sizes, event.key)) return;
    event.preventDefault();
    updateHeight(sizes[event.key]);
  }, options);
  window.addEventListener('resize', () => {
    if (root.style.getPropertyValue('--history-height')) {
      updateHeight(parseFloat(root.style.getPropertyValue('--history-height')));
    }
  }, options);

  archive.addEventListener('click', () => {
    const expanded = archive.getAttribute('aria-pressed') === 'true';
    stop();
    archive.setAttribute('aria-pressed', String(!expanded));
    first = expanded ? sharedStart : fullStart;
    start = Math.max(first, start);
    end = Math.max(first, end);
    if (current < first) selectYear(first);
    preview = undefined;
    drawChart();
  }, options);

  for (const input of [yearInput, startInput, endInput]) {
    input.addEventListener('focus', () => {
      if (input.matches(':focus-visible') && !drag) focusedInput = input;
      render();
    }, options);
    input.addEventListener('keydown', () => {
      focusedInput = input;
      preview = undefined;
      render();
    }, options);
    input.addEventListener('blur', () => { focusedInput = undefined; render(); }, options);
  }

  yearInput.addEventListener('input', () => { stop(); changeYear(+yearInput.value); }, options);
  startInput.addEventListener('input', () => changeEdge('start', +startInput.value), options);
  endInput.addEventListener('input', () => changeEdge('end', +endInput.value), options);

  function finishScrub() {
    if (scrubFrame !== undefined) cancelAnimationFrame(scrubFrame);
    scrubFrame = undefined;
    if (pendingYear !== undefined) changeYear(pendingYear);
    pendingYear = undefined;
  }

  signal.addEventListener('abort', () => cancelAnimationFrame(scrubFrame), { once: true });

  function pointerYear(event) {
    const { left, width } = track.getBoundingClientRect();
    return clamp(first + Math.floor((event.clientX - left) / width * (last - first + 1)), first, last);
  }
  track.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const year = pointerYear(event);
    preview = focusedInput = undefined;
    const edge = event.target.dataset.edge || (Math.abs(year - start) <= Math.abs(year - end) ? 'start' : 'end');
    drag = { id: event.pointerId, edge, collapsed: start === end && year === start };
    track.setPointerCapture(event.pointerId);
    if (mode === 'year') {
      stop();
      yearInput.focus({ preventScroll: true });
      changeYear(year);
    } else {
      (edge === 'start' ? startInput : endInput).focus({ preventScroll: true });
      changeEdge(edge, year);
    }
  }, options);
  track.addEventListener('pointermove', event => {
    const year = pointerYear(event);
    if (drag?.id === event.pointerId) {
      if (mode === 'year') {
        pendingYear = year;
        scrubFrame ??= requestAnimationFrame(finishScrub);
      } else {
        if (drag.collapsed && year !== start) {
          drag.edge = year < start ? 'start' : 'end';
          drag.collapsed = false;
          (drag.edge === 'start' ? startInput : endInput).focus({ preventScroll: true });
        }
        changeEdge(drag.edge, year);
      }
    } else if (event.pointerType === 'mouse' && preview !== year) {
      preview = year;
      render();
    }
  }, options);
  track.addEventListener('pointerleave', () => { preview = undefined; render(); }, options);
  track.addEventListener('wheel', event => {
    if (mode !== 'year' || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    stop();
    changeYear(current + Math.sign(event.deltaX));
  }, { signal, passive: false });
  track.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId || mode !== 'year') return;
    pendingYear = pointerYear(event);
    finishScrub();
  }, options);
  track.addEventListener('lostpointercapture', () => { drag = undefined; finishScrub(); }, options);
  get('[data-restart]').addEventListener('click', () => { stop(); changeYear(first); }, options);
  play.addEventListener('click', () => {
    if (timer) return stop();
    if (current === last) changeYear(first);
    play.textContent = 'Pause';
    timer = setInterval(() => {
      changeYear(current + 1);
      if (current === last) stop();
    }, 600);
  }, options);

  root.dataset.mode = mode;
  root.dataset.style = 'bar';
  drawChart();
  return {
    stop,
    height: () => root.getBoundingClientRect().height,
    renderYear(year) { current = year; render(); },
    selectGlacier(id, label) {
      selected = id;
      name = label ?? 'Five glaciers';
      groupSize = id ? 1 : glacierCount;
      drawChart();
    },
  };
}

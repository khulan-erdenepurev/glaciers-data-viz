import { line } from 'd3';
import { cumulativeNetBalance, netHistory } from './atlas-story-data.js';
import { dualVolume, volumeUnits } from './volume-format.js';

const season = year => `${year - 1}/${String(year).slice(-2)}`;
const reading = value => dualVolume(value, { signed: true, words: true });
const exact = value => dualVolume(value, { signed: true, exact: true });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function cumulativeHistory(history, groupSize, from = 0, to = history.length - 1) {
  let total = 0, skipped = 0;
  return history.map(({ value, count }, index) => {
    if (index < from || index > to) return { value: null, skipped };
    if (count !== groupSize || value === null) {
      skipped++;
      return { value: null, skipped };
    }
    total += value;
    return { value: total, skipped };
  });
}

export function playbackStart(current, from, to, resume = true) {
  return !resume || current < from || current >= to ? from : current;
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
  const cumulativePaths = root.querySelectorAll('.timeline-cumulative path');
  const lineKey = get('[data-line-key]');
  const lineInfo = get('[data-line-info]');
  const lineToggle = get('[data-line-toggle]');
  const point = get('.timeline-point');
  const lineNote = get('#timeline-line-note');
  const intervalSummary = get('[data-history-interval]');
  const scale = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
  const tooltip = get('.timeline-tip');
  const expand = get('[data-history-expand]');
  const grip = get('.timeline-resize');
  const summary = get('[data-history-value]');
  const coverage = get('[data-history-coverage]');
  const gaps = get('[data-history-gaps]');
  const shownYear = get('[data-map-year]');
  const startInput = get('[data-history-start]');
  const endInput = get('[data-history-end]');
  const play = get('[data-play]');
  const archive = get('[data-history-archive]');
  const fullStart = Math.min(...records.map(row => row.year));
  const last = Math.max(...records.map(row => row.year));
  const sharedStart = clamp(1967, fullStart, last);
  let first = sharedStart, current = initialYear, start = first, end = last;
  let mode = 'year', selected, name = 'Five glaciers', groupSize = glacierCount;
  let history, cumulative, projectCumulative, timer, drag, preview, focusedInput, sizing, emphasis;
  let pendingYear, scrubFrame, lineHovered = false, visibleLine, linePreference, intervalRun = false;
  let focusedYear, rovingYear = initialYear, selectedMark, touchPreview = false;
  const options = { signal };

  const position = year => (year - first + .5) / (last - first + 1) * 100;
  const at = year => history[year - first];
  const describeYear = year => {
    const entry = at(year);
    if (!entry?.count) return `${season(year)} · No record`;
    if (entry.count !== groupSize) return `${season(year)} · ${entry.count}/${groupSize} glaciers · Partial coverage`;
    return `${season(year)} · ${exact(entry.value)}`;
  };

  function drawCumulative() {
    const from = mode === 'interval' ? start : first;
    const to = mode === 'interval' ? end : last;
    cumulative = cumulativeHistory(history, groupSize, from - first, to - first);
    const values = cumulative.flatMap(entry => entry.value === null ? [] : [entry.value]);
    const min = Math.min(0, ...values), max = Math.max(0, ...values);
    projectCumulative = value => max === min ? 50 : 96 - 92 * (value - min) / (max - min);
    // Insert a zero origin immediately before the first usable starting year.
    const points = cumulative.map(({ value }, index) => ({ value, x: position(first + index) }));
    if (points[from - first]?.value != null) {
      points.splice(from - first, 0, { value: 0, x: position(from) - 50 / history.length });
    }
    const cumulativeLine = line()
      .defined(entry => entry.value !== null)
      .x(entry => entry.x)
      .y(entry => projectCumulative(entry.value));
    const shape = cumulativeLine(points) ?? '';
    for (const path of cumulativePaths) path.setAttribute('d', shape);
    get('[data-cumulative-max]').textContent = values.length && min !== max ? scale.format(max) : '';
    get('[data-cumulative-min]').textContent = values.length && min !== max ? scale.format(min) : '';
  }

  function drawChart() {
    history = netHistory(records, selected, first, last);
    drawCumulative();
    const extent = Math.max(1, ...history.map(({ value, count }) => count === groupSize ? Math.abs(value) : 0));
    emphasis = selectedMark = undefined;
    rovingYear = clamp(rovingYear, first, last);
    bars.replaceChildren(...history.map(entry => {
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.dataset.year = entry.year;
      mark.tabIndex = entry.year === rovingYear ? 0 : -1;
      const { count, value } = entry;
      mark.dataset.type = count === 0 ? 'gap' : count < groupSize ? 'partial' : value === 0 ? 'zero' : value > 0 ? 'gain' : 'loss';
      if (mark.dataset.type === 'gain' || mark.dataset.type === 'loss') {
        mark.style.setProperty('--bar-height', `${46 * Math.abs(value) / extent}%`);
      }
      return mark;
    }));
    get('[data-first]').textContent = first;
    get('[data-last]').textContent = last;
    for (const input of [startInput, endInput]) {
      input.min = first;
      input.max = last;
    }
    labelBars();
    render();
  }

  function yearDetails(year) {
    const annual = at(year);
    const running = cumulative[year - first];
    const from = mode === 'interval' ? start : first;
    const count = annual?.count ?? 0;
    const inPeriod = year >= from && (mode !== 'interval' || year <= end);
    return {
      year: season(year),
      annual: `Annual · ${count === groupSize ? exact(annual.value) : 'Unavailable'}`,
      cumulative: running?.value != null ? `Cumulative since ${season(from)} · ${exact(running.value)}` :
        inPeriod ? 'Cumulative · No complete value for this year' : 'Cumulative · Outside selected interval',
      coverage: `Coverage · ${count}/${groupSize} glacier records` +
        (running?.skipped && inPeriod ? ` · ${running.skipped} ${running.skipped === 1 ? 'year' : 'years'} excluded` : ''),
    };
  }

  function labelBars() {
    for (const mark of bars.children) mark.setAttribute('aria-label',
      Object.values(yearDetails(Number(mark.dataset.year))).join('. '));
  }

  function updateLine() {
    const expanded = expand.getAttribute('aria-expanded') === 'true';
    const lineMode = root.dataset.style === 'line';
    lineKey.hidden = !(expanded || lineMode || mode === 'interval');
    visibleLine = !lineKey.hidden && (linePreference ?? (expanded || lineMode || intervalRun));
    root.toggleAttribute('data-cumulative', visibleLine);
    lineToggle.setAttribute('aria-pressed', String(visibleLine));
  }

  function render() {
    shownYear.textContent = season(current);
    startInput.max = end;
    endInput.min = start;
    startInput.value = start;
    endInput.value = end;
    for (const [input, year] of [[startInput, start], [endInput, end]]) {
      input.setAttribute('aria-valuetext', describeYear(year));
    }
    track.style.setProperty('--active', `${position(current)}%`);
    track.style.setProperty('--start', `${position(start)}%`);
    track.style.setProperty('--end', `${position(end)}%`);
    track.style.setProperty('--half-year', `${50 / history.length}%`);
    track.style.setProperty('--progress', `${position(current)}%`);
    root.toggleAttribute('data-interval-run', intervalRun);
    updateLine();

    const committedMark = bars.children[current - first];
    if (committedMark !== selectedMark) {
      selectedMark?.removeAttribute('aria-current');
      committedMark?.setAttribute('aria-current', 'date');
      selectedMark = committedMark;
    }
    if (focusedYear === undefined && current >= first && current <= last && rovingYear !== current) {
      bars.children[rovingYear - first]?.setAttribute('tabindex', '-1');
      rovingYear = current;
      committedMark?.setAttribute('tabindex', '0');
    }
    const focusYear = focusedInput === startInput ? start : focusedInput === endInput ? end : focusedYear;
    const tipYear = preview ?? focusYear;
    const focusMark = tipYear === undefined ? undefined : bars.children[tipYear - first];
    if (focusMark !== emphasis) {
      emphasis?.removeAttribute('data-emphasis');
      focusMark?.setAttribute('data-emphasis', '');
      emphasis = focusMark;
    }
    track.classList.toggle('has-preview', Boolean(focusMark && tipYear !== current));
    track.style.setProperty('--preview', `${position(tipYear ?? current)}%`);
    tooltip.hidden = !focusMark;
    const pointYear = tipYear ?? (timer ? current : undefined);
    const pointValue = cumulative[pointYear - first]?.value;
    point.hidden = !visibleLine || pointValue == null;
    if (!point.hidden) {
      point.style.left = `${position(pointYear)}%`;
      point.style.top = `${projectCumulative(pointValue)}%`;
    }
    if (focusMark) {
      const details = yearDetails(tipYear);
      for (const [key, value] of Object.entries(details)) get(`[data-tip-${key}]`).textContent = value;
      const panel = root.getBoundingClientRect();
      const plot = track.getBoundingClientRect();
      root.style.setProperty('--tip-x', `${plot.left - panel.left + plot.width * position(tipYear) / 100}px`);
    }

    if (mode === 'year') {
      const year = current;
      const entry = at(year);
      const count = entry?.count ?? 0;
      const value = count === groupSize ? reading(entry.value) : count ? `Partial · ${count}/${groupSize} glaciers` : 'No record';
      summary.textContent = `${name} · Annual net · ${value}`;
      summary.title = describeYear(year);
      coverage.textContent = `${name} · ${describeYear(year)}`;
      gaps.textContent = groupSize > 1 ? 'A group bar requires usable records for all five glaciers in the same year.' : '';
      return;
    }

    const { total, covered, complete, observations, missing, incomplete } = cumulativeNetBalance(history, start, end, groupSize);
    const period = start === end ? season(start) : `${season(start)}–${season(end)}`;
    const length = end - start + 1;
    const net = total < 0 ? 'loss' : total > 0 ? 'gain' : 'change';
    const [metres, litres = ''] = volumeUnits(total, { signed: true, words: true });
    const fields = {
      period: `${name} · ${period} · Cumulative net ${net}`,
      volume: total === null ? 'No complete records' : metres,
      litres,
      years: `${complete} of ${length} years used`,
      average: `Annual average · ${complete ? reading(total / complete) : 'Unavailable'}`,
    };
    for (const [key, value] of Object.entries(fields)) {
      const field = get(`[data-interval-${key}]`);
      if (field.textContent !== value) field.textContent = value;
    }
    get('[data-interval-volume]').title = total === null ? '' : exact(total);
    get('[data-interval-average]').title = complete ? exact(total / complete) : '';
    coverage.textContent = `${name} · ${period}. ${covered} of ${length} years with records (${observations} usable glacier records). ${complete} complete ${complete === 1 ? 'year' : 'years'} used.${total === null ? '' : ` Exact net change ${exact(total)}.`}`;
    gaps.textContent = [
      missing.length ? `Missing end years ${yearSpans(missing)}.` : 'No fully missing years.',
      incomplete.length ? `Partial end years excluded ${yearSpans(incomplete)}.` : '',
    ].filter(Boolean).join(' ');
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
    root.removeAttribute('data-playing');
    play.querySelector('b').textContent = 'Play';
    if (history) render();
  }

  function changeYear(year, keepPreview = false) {
    if (!keepPreview) preview = undefined;
    const next = clamp(year, first, last);
    if (next === current) render();
    else selectYear(next);
  }

  function changeEdge(edge, year) {
    const next = edge === 'start' ? clamp(year, first, end) : clamp(year, start, last);
    if (next === (edge === 'start' ? start : end)) return;
    if (edge === 'start') start = next;
    else end = next;
    intervalRun = false;
    stop();
    drawCumulative();
    labelBars();
    render();
  }

  for (const button of root.querySelectorAll('[data-history-mode]')) {
    button.addEventListener('click', () => {
      mode = root.dataset.mode = button.dataset.historyMode;
      preview = focusedInput = undefined;
      intervalRun = false;
      stop();
      for (const option of root.querySelectorAll('[data-history-mode]')) {
        option.setAttribute('aria-pressed', String(option === button));
      }
      intervalSummary.hidden = mode !== 'interval';
      summary.hidden = mode === 'interval';
      for (const item of [startInput, endInput, get('.timeline-band'), ...root.querySelectorAll('.timeline-handle')]) {
        item.hidden = mode !== 'interval';
      }
      drawCumulative();
      labelBars();
      render();
    }, options);
  }

  const styles = [...root.querySelectorAll('[data-history-style]')];
  for (const button of styles) {
    button.addEventListener('click', () => {
      root.dataset.style = button.dataset.historyStyle;
      for (const option of styles) option.setAttribute('aria-pressed', String(option === button));
      linePreference = root.dataset.style === 'line' ? true : undefined;
      lineNote.hidden = true;
      lineInfo.setAttribute('aria-expanded', 'false');
      render();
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
    render();
  }

  function showLineNote(show) {
    lineInfo.setAttribute('aria-expanded', String(show));
    lineNote.hidden = !show;
  }

  lineInfo.addEventListener('click', () => showLineNote(lineNote.hidden), options);
  lineToggle.addEventListener('click', () => {
    linePreference = !visibleLine;
    render();
  }, options);
  document.addEventListener('pointerdown', event => {
    if (!lineNote.hidden && !lineKey.contains(event.target)) showLineNote(false);
    if (touchPreview && !track.contains(event.target)) {
      touchPreview = false;
      preview = undefined;
      render();
    }
  }, options);
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      showLineNote(false);
      preview = focusedYear = undefined;
      render();
    }
  }, options);

  function publishHeight() {
    const height = root.getBoundingClientRect().height;
    if (!height) return;
    const [min, max] = heightLimits();
    root.parentElement.style.setProperty('--timeline-height', `${height}px`);
    grip.setAttribute('aria-valuenow', String(Math.round(100 * clamp((height - min) / (max - min || 1), 0, 1))));
    grip.setAttribute('aria-valuetext', `${Math.round(height)} pixels high`);
    setTimelineHeight(height);
    if (!tooltip.hidden) render();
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
    intervalRun = false;
    preview = focusedYear = undefined;
    drawChart();
    if (current < first) selectYear(first);
  }, options);

  for (const input of [startInput, endInput]) {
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

  startInput.addEventListener('input', () => changeEdge('start', +startInput.value), options);
  endInput.addEventListener('input', () => changeEdge('end', +endInput.value), options);

  function commitYear(year) {
    intervalRun = false;
    stop();
    changeYear(year);
  }

  bars.addEventListener('focusin', event => {
    const year = Number(event.target.dataset.year);
    if (!Number.isFinite(year)) return;
    bars.children[rovingYear - first]?.setAttribute('tabindex', '-1');
    rovingYear = year;
    event.target.tabIndex = 0;
    focusedYear = year;
    preview = undefined;
    render();
  }, options);
  bars.addEventListener('focusout', event => {
    if (bars.contains(event.relatedTarget)) return;
    focusedYear = undefined;
    render();
  }, options);
  bars.addEventListener('keydown', event => {
    const targets = { ArrowLeft: rovingYear - 1, ArrowRight: rovingYear + 1, Home: first, End: last };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    bars.children[clamp(targets[event.key], first, last) - first]?.focus({ preventScroll: true });
  }, options);
  bars.addEventListener('click', event => {
    if (event.detail === 0 && event.target.dataset.year) commitYear(Number(event.target.dataset.year));
  }, options);

  function finishScrub() {
    if (scrubFrame !== undefined) cancelAnimationFrame(scrubFrame);
    scrubFrame = undefined;
    if (pendingYear !== undefined) changeYear(pendingYear);
    pendingYear = undefined;
  }

  signal.addEventListener('abort', () => { stop(); cancelAnimationFrame(scrubFrame); }, { once: true });

  function pointerYear(event) {
    const { left, width } = track.getBoundingClientRect();
    return clamp(first + Math.floor((event.clientX - left) / width * (last - first + 1)), first, last);
  }
  track.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const year = pointerYear(event);
    preview = focusedInput = undefined;
    touchPreview = false;
    const edge = event.target.closest('[data-edge]')?.dataset.edge;
    drag = { id: event.pointerId, edge, collapsed: start === end && Boolean(edge) };
    track.setPointerCapture(event.pointerId);
    if (edge) {
      track.dataset.dragEdge = edge;
      (edge === 'start' ? startInput : endInput).focus({ preventScroll: true });
    } else {
      event.preventDefault();
      commitYear(year);
    }
  }, options);
  track.addEventListener('pointermove', event => {
    const year = pointerYear(event);
    if (drag?.id === event.pointerId) {
      if (!drag.edge) {
        pendingYear = year;
        scrubFrame ??= requestAnimationFrame(finishScrub);
      } else {
        if (drag.collapsed && year !== start) {
          drag.edge = year < start ? 'start' : 'end';
          track.dataset.dragEdge = drag.edge;
          drag.collapsed = false;
          (drag.edge === 'start' ? startInput : endInput).focus({ preventScroll: true });
        }
        changeEdge(drag.edge, year);
      }
    } else if (event.pointerType !== 'touch') {
      const overLine = event.target.classList.contains('timeline-cumulative-hit');
      if (overLine !== lineHovered) {
        lineHovered = overLine;
        track.classList.toggle('has-line-hover', lineHovered);
      }
      if (preview !== year) {
        preview = year;
        render();
      }
    }
  }, options);
  track.addEventListener('pointerleave', () => {
    if (touchPreview) return;
    preview = undefined;
    lineHovered = false;
    track.classList.remove('has-line-hover');
    render();
  }, options);
  track.addEventListener('wheel', event => {
    if (mode !== 'year' || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    stop();
    changeYear(current + Math.sign(event.deltaX));
  }, { signal, passive: false });
  track.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId || drag.edge) return;
    const year = pointerYear(event);
    pendingYear = year;
    finishScrub();
    if (event.pointerType === 'touch') {
      touchPreview = true;
      preview = year;
      render();
    }
  }, options);
  track.addEventListener('lostpointercapture', () => {
    drag = undefined;
    delete track.dataset.dragEdge;
    finishScrub();
  }, options);

  const playbackBounds = () => mode === 'interval' ? [start, end] : [first, last];
  get('[data-restart]').addEventListener('click', () => {
    stop();
    intervalRun = mode === 'interval';
    changeYear(playbackBounds()[0]);
  }, options);
  play.addEventListener('click', () => {
    if (timer) return stop();
    const [from, to] = playbackBounds();
    const next = playbackStart(current, from, to, mode !== 'interval' || intervalRun);
    intervalRun = mode === 'interval';
    changeYear(next);
    if (next === to) return;
    root.setAttribute('data-playing', '');
    play.querySelector('b').textContent = 'Pause';
    timer = setInterval(() => {
      changeYear(Math.min(to, current + 1), true);
      if (current === to) stop();
    }, 600);
    render();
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

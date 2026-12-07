import { revealBetween } from './narrative-handoff.js';
import { glaciers, waterEquivalentVolume } from './data.js';
import { estimateIceStock } from './ice-stock.js';

const fillDurations = { individual: 1500, city: 2200, switzerland: 3000 };

export function waterFillProgress(chapter, elapsed, reduced = false) {
  if (reduced || !Object.hasOwn(fillDurations, chapter)) return 1;
  return revealBetween(elapsed, 0, fillDurations[chapter]);
}

export const swissDrinkingWater = Object.freeze({
  volumeM3: 916_000_000,
  year: 2024,
  scope: 'Public drinking-water production. Excludes self-supply by commerce, industry and agriculture.',
  source: 'https://dam-api.bfs.admin.ch/hub/api/dam/assets/36768514/master#page=2',
});

export function waterStoryPose(chapter, { fill, comparison, handoff }, resident, zurich) {
  if (Object.hasOwn(fillDurations, chapter)) {
    const total = chapter === 'individual' ? resident : chapter === 'city' ? zurich : swissDrinkingWater.volumeM3;
    const reading = Number.isFinite(total) ? total * fill : null;
    return { reading, water: reading, fill, fit: chapter === 'individual' ? 0 : fill,
      frame: chapter, stock: 0, seasonal: 0, exit: 0, filling: reading !== null && fill < 1 };
  }
  const eased = revealBetween(comparison, 0, 1);
  return { reading: null, water: swissDrinkingWater.volumeM3,
    fit: eased, frame: 'comparison', stock: revealBetween(eased, 0, .48),
    seasonal: revealBetween(eased, .48, 1), exit: revealBetween(handoff, 0, 1) };
}

export function fiveGlacierComparison(records, year) {
  const rows = glaciers.map(({ id }) => records.find(row => row.glacierId === id && row.year === year));
  const available = rows.filter(Boolean);
  const history = netHistory(available, null, year, year);
  const { total: net } = cumulativeNetBalance(history, year, year, glaciers.length);
  const stocks = rows.map(row => estimateIceStock(row)?.volume);
  const stock = stocks.every(Number.isFinite) ? stocks.reduce((sum, value) => sum + value, 0) : null;
  return { net, stock };
}

export function netHistory(records, selected, first, last) {
  const sums = new Map();
  for (const row of records) {
    if (selected && row.glacierId !== selected) continue;
    const volume = waterEquivalentVolume(row.annual, row.area);
    if (volume === null) continue;
    const current = sums.get(row.year) ?? { value: 0, count: 0 };
    current.value += volume;
    current.count++;
    sums.set(row.year, current);
  }
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const year = first + index;
    return { year, ...(sums.get(year) ?? { value: null, count: 0 }) };
  });
}

export function cumulativeNetBalance(history, from, to, groupSize) {
  let total = null;
  const missing = [], incomplete = [];
  let covered = 0, complete = 0, observations = 0;
  for (const { year, value, count } of history) {
    if (year < from || year > to) continue;
    if (value === null) {
      missing.push(year);
      continue;
    }
    covered++;
    observations += count;
    if (count !== groupSize) {
      incomplete.push(year);
      continue;
    }
    total = (total ?? 0) + value;
    complete++;
  }
  return { total, covered, complete, observations, missing, incomplete };
}

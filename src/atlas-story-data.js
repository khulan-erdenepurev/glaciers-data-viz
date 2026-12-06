import { revealBetween } from './narrative-handoff.js';
import { waterEquivalentVolume } from './data.js';

const lerp = (from, to, progress) => from * (1 - progress) + to * progress;

export const swissDrinkingWater = Object.freeze({
  volumeM3: 916_000_000,
  year: 2024,
  scope: 'Public drinking-water production. Excludes self-supply by commerce, industry and agriculture.',
  source: 'https://dam-api.bfs.admin.ch/hub/api/dam/assets/36768514/master#page=2',
});

export function waterStoryPose(chapter, { accumulation, handoff }, resident, zurich) {
  const fill = revealBetween(accumulation, 0, 1);
  if (chapter === 'individual') {
    const reading = resident * fill;
    return { reading, water: reading, fit: 0, frame: 'individual', stock: 0, seasonal: 0, exit: 0 };
  }
  if (chapter === 'city' || chapter === 'switzerland') {
    const city = chapter === 'city';
    const start = city ? resident : zurich;
    const end = city ? zurich : swissDrinkingWater.volumeM3;
    const reading = lerp(start, end, fill);
    return { reading, water: reading, fit: fill, frame: city ? 'city' : 'switzerland', stock: 0, seasonal: 0, exit: 0 };
  }
  const seasonal = revealBetween(fill, .48, 1);
  const exit = revealBetween(handoff, 0, 1);
  return { reading: null, water: swissDrinkingWater.volumeM3,
    fit: fill, frame: 'comparison', stock: revealBetween(fill, 0, .48), seasonal, exit };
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
    if (count < groupSize) {
      incomplete.push(year);
      continue;
    }
    total = (total ?? 0) + value;
    complete++;
  }
  return { total, covered, complete, observations, missing, incomplete };
}

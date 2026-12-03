import { revealBetween } from './narrative-handoff.js';
import { waterEquivalentVolume } from './data.js';

export const swissDrinkingWater = Object.freeze({
  volumeM3: 916_000_000,
  year: 2024,
  scope: 'Public drinking-water production. Excludes self-supply by commerce, industry and agriculture.',
  source: 'https://dam-api.bfs.admin.ch/hub/api/dam/assets/36768514/master#page=2',
});

// A single scroll position carries the Zürich instances through all three views.
export function waterStoryPose(chapter, progress) {
  if (chapter === 'city') {
    const t = revealBetween(progress, 0, 1);
    return { city: 1, swiss: t, glaciers: 0, reveal: t, stage: 'national' };
  }
  if (chapter === 'switzerland') {
    const enter = revealBetween(progress, .18, .95);
    return { city: 1, swiss: 1 - revealBetween(progress, 0, .45), glaciers: enter, reveal: enter, stage: 'compare' };
  }
  return { city: 1 - revealBetween(progress, 0, .92), swiss: 0, glaciers: 1,
    reveal: revealBetween(progress, 0, 1), stage: 'explore' };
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

import { readFileSync } from 'node:fs';
import { parseGlacierBalances } from '../src/data.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cumulativeNetBalance, fiveGlacierComparison, netHistory, swissDrinkingWater, waterFillProgress, waterStoryPose } from '../src/atlas-story-data.js';
import { cumulativeHistory, playbackStart } from '../src/history-timeline.js';
import { measureCubes } from '../src/cube-layout.js';
import { waterEquivalentCubeUnit } from '../src/measurement-scale.js';

test('elapsed time drives the same water volume for the readout and geometry from zero to the exact endpoint', () => {
  const resident = 95.63, zurich = 42_166_614.05;
  for (const [chapter, duration, total] of [
    ['individual', 1500, resident], ['city', 2200, zurich], ['switzerland', 3000, swissDrinkingWater.volumeM3],
  ]) {
    const at = (elapsed, reduced = false) => waterStoryPose(chapter,
      { fill: waterFillProgress(chapter, elapsed, reduced) }, resident, zurich);
    assert.equal(at(0).water, 0);
    assert.equal(at(-10).water, 0);
    assert.equal(at(duration).water, total);
    assert.equal(at(duration * 2).water, total);
    assert.equal(at(0, true).water, total);
    assert.equal(at(0, true).filling, false);
    const frame = at(duration / 2);
    assert.equal(frame.water, total / 2);
    assert.equal(frame.reading, frame.water);
    assert.equal(frame.filling, true);
    const cells = measureCubes(frame.water, waterEquivalentCubeUnit, Infinity);
    assert.ok(Math.abs((cells.count + cells.fraction) * waterEquivalentCubeUnit - frame.reading) < 1e-6);
  }
  assert.equal(measureCubes(resident, waterEquivalentCubeUnit).fraction, resident / 500_000);
  assert.equal(waterStoryPose('comparison', { comparison: 1, handoff: 1 }, resident, zurich).seasonal, 1);
});

test('the national figure retains its distinct historical year and public-supply boundary', () => {
  assert.equal(swissDrinkingWater.year, 2024);
  assert.equal(swissDrinkingWater.volumeM3, 916_000_000);
  assert.match(swissDrinkingWater.scope, /Excludes self-supply/);
  const result = measureCubes(swissDrinkingWater.volumeM3, waterEquivalentCubeUnit, Infinity);
  assert.equal(result.count, 1_832);
  assert.equal(result.remainder, 0);
});

test('story comparison requires all five valid inputs independently for stock and annual change', () => {
  const source = new URL('../data/massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv', import.meta.url);
  const rows = parseGlacierBalances(readFileSync(source, 'utf8')).filter(row => row.year === 2025);
  const complete = fiveGlacierComparison(rows, 2025);
  assert.equal(complete.net.toFixed(2), '-149502458.53');
  assert.equal(Math.round(complete.stock), 13_065_336_984);
  assert.deepEqual(fiveGlacierComparison([...rows.slice(1), rows[1]], 2025), { net: null, stock: null });
  assert.deepEqual(fiveGlacierComparison([{ ...rows[0], annual: null }, ...rows.slice(1)], 2025),
    { net: null, stock: complete.stock });
  assert.deepEqual(fiveGlacierComparison([{ ...rows[0], area: 0 }, ...rows.slice(1)], 2025),
    { net: null, stock: null });
});

test('an unavailable water reference does not become a zero-volume narrative reading', () => {
  const pose = waterStoryPose('city', { fill: 1 }, 95.63, null);
  assert.equal(pose.reading, null);
  assert.equal(pose.water, null);
  assert.equal(pose.filling, false);
});

test('net history preserves signed area-weighted values, zero and missing observations', () => {
  const observations = [
    { glacierId: 'a', year: 2022, annual: -100, area: 2 },
    { glacierId: 'b', year: 2022, annual: 50, area: 1 },
    { glacierId: 'a', year: 2023, annual: 0, area: 2 },
    { glacierId: 'a', year: 2024, annual: null, area: 2 },
    { glacierId: 'b', year: 2024, annual: 99, area: null },
  ];
  assert.deepEqual(netHistory(observations, null, 2022, 2024), [
    { year: 2022, value: -150_000, count: 2 },
    { year: 2023, value: 0, count: 1 },
    { year: 2024, value: null, count: 0 },
  ]);
  assert.deepEqual(netHistory(observations, 'b', 2022, 2023).map(item => item.value), [50_000, null]);
});

test('cumulative net balance sums signed observations and discloses interval coverage', () => {
  const history = [
    { year: 2019, value: 999, count: 2 },
    { year: 2020, value: -150, count: 2 },
    { year: 2021, value: null, count: 0 },
    { year: 2022, value: 0, count: 1 },
    { year: 2023, value: 50, count: 2 },
  ];
  assert.deepEqual(cumulativeNetBalance(history, 2020, 2023, 2), {
    total: -100, covered: 3, complete: 2, observations: 5, missing: [2021], incomplete: [2022],
  });
  assert.equal(cumulativeNetBalance(history, 2021, 2021, 2).total, null);
  assert.equal(cumulativeNetBalance(history, 2022, 2022, 1).total, 0);
  assert.equal(cumulativeNetBalance(history, 2022, 2022, 2).total, null);
  assert.equal(cumulativeNetBalance(history, 2023, 2023, 2).total, 50);
});

test('the shared GLAMOS interval has 295 valid glacier-years and excludes earlier partial years', () => {
  const source = new URL('../data/massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv', import.meta.url);
  const history = netHistory(parseGlacierBalances(readFileSync(source, 'utf8')), null, 1915, 2025);
  const interval = cumulativeNetBalance(history, 1967, 2025, 5);
  assert.equal(interval.observations, 295);
  assert.equal(interval.complete, 59);
  assert.deepEqual(interval.incomplete, []);
  assert.deepEqual(interval.missing, []);
  assert.equal(interval.total.toFixed(2), '-4449823165.54');
  assert.equal(cumulativeNetBalance(history, 1915, 1966, 5).total, null);
});

test('the cumulative overlay skips gaps and incomplete years without resetting the observed total', () => {
  const history = [
    { value: -8, count: 5 }, { value: null, count: 0 },
    { value: -250, count: 4 }, { value: 3, count: 5 },
    { value: 0, count: 5 },
  ];
  assert.deepEqual(cumulativeHistory(history, 5), [
    { value: -8, skipped: 0 }, { value: null, skipped: 1 },
    { value: null, skipped: 2 }, { value: -5, skipped: 2 },
    { value: -5, skipped: 2 },
  ]);
});

test('the interval line resets at the inclusive start and stops at the inclusive end', () => {
  const history = [
    { value: 70, count: 5 }, { value: -8, count: 5 },
    { value: 1, count: 3 }, { value: 3, count: 5 }, { value: -10, count: 5 },
  ];
  assert.deepEqual(cumulativeHistory(history, 5, 1, 3), [
    { value: null, skipped: 0 }, { value: -8, skipped: 0 },
    { value: null, skipped: 1 }, { value: -5, skipped: 1 }, { value: null, skipped: 1 },
  ]);
});

test('interval playback starts at its lower bound and resumes only within an unfinished run', () => {
  assert.equal(playbackStart(2004, 2000, 2005, false), 2000);
  assert.equal(playbackStart(2004, 2000, 2005), 2004);
  assert.equal(playbackStart(2005, 2000, 2005), 2000);
  assert.equal(playbackStart(1999, 2000, 2005), 2000);
  assert.equal(playbackStart(2010, 2000, 2005), 2000);
  assert.equal(playbackStart(2000, 2000, 2000), 2000);
});

import { readFileSync } from 'node:fs';
import { parseGlacierBalances } from '../src/data.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cumulativeNetBalance, netHistory, swissDrinkingWater, waterStoryPose } from '../src/atlas-story-data.js';
import { annualBalancePath } from '../src/history-timeline.js';
import { measureCubes } from '../src/cube-layout.js';
import { waterEquivalentCubeUnit } from '../src/measurement-scale.js';

test('the story model supplies the same exact water volume to the readout and cube fill', () => {
  const resident = 95.63, zurich = 42_166_614.05;
  const pose = (chapter, accumulation, handoff = 0) =>
    waterStoryPose(chapter, { accumulation, fraction: 0, handoff }, resident, zurich);
  for (const [chapter, from, to] of [['city', resident, zurich], ['switzerland', zurich, swissDrinkingWater.volumeM3]]) {
    assert.equal(pose(chapter, 0).water, from);
    assert.equal(pose(chapter, 1).water, to);
    for (const fraction of [.2, .5, .8]) {
      const frame = pose(chapter, fraction);
      assert.ok(frame.water > from && frame.water < to);
      assert.equal(frame.reading, frame.water);
      const cubes = measureCubes(frame.water, waterEquivalentCubeUnit, Infinity);
      assert.ok(Math.abs((cubes.count + cubes.fraction) * waterEquivalentCubeUnit - frame.reading) < 1e-6);
    }
  }
  assert.equal(pose('comparison', 0).water, pose('switzerland', 1).water);
  assert.equal(pose('comparison', 1).water, swissDrinkingWater.volumeM3);
  assert.equal(pose('comparison', .4).seasonal, 0);
  assert.equal(pose('comparison', 1, 1).water, swissDrinkingWater.volumeM3);
  assert.equal(pose('comparison', 1, 1).stock, 1);
  assert.equal(pose('comparison', 1, 1).seasonal, 1);
  assert.equal(measureCubes(zurich, waterEquivalentCubeUnit).slots, 85);
  assert.equal(measureCubes(resident, waterEquivalentCubeUnit).fraction, resident / 500_000);
});

test('the national figure retains its distinct historical year and public-supply boundary', () => {
  assert.equal(swissDrinkingWater.year, 2024);
  assert.equal(swissDrinkingWater.volumeM3, 916_000_000);
  assert.match(swissDrinkingWater.scope, /Excludes self-supply/);
  const result = measureCubes(swissDrinkingWater.volumeM3, waterEquivalentCubeUnit, Infinity);
  assert.equal(result.count, 1_832);
  assert.equal(result.remainder, 0);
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

test('the line uses the annual zero baseline and breaks across missing and partial years', () => {
  const values = [
    { value: 4, count: 5 }, { value: 0, count: 5 },
    { value: null, count: 0 }, { value: 7, count: 4 },
    { value: -4, count: 5 }, { value: -2, count: 5 },
  ];
  assert.equal(annualBalancePath(values, 5, 4), 'M8.333,4L25,50M75,96L91.667,73');
});

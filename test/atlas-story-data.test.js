import test from 'node:test';
import assert from 'node:assert/strict';
import { netHistory, swissDrinkingWater, waterStoryPose } from '../src/atlas-story-data.js';
import { measureCubes } from '../src/cube-layout.js';
import { waterEquivalentCubeUnit } from '../src/measurement-scale.js';

test('Zürich stays present through both comparisons on the common unit', () => {
  for (const chapter of ['city', 'switzerland']) {
    for (const fraction of [0, .25, .5, .75, 1]) {
      assert.equal(waterStoryPose(chapter, fraction).city, 1);
    }
  }
  const { city, swiss, glaciers } = waterStoryPose('city', 1);
  assert.deepEqual({ city, swiss, glaciers }, { city: 1, swiss: 1, glaciers: 0 });
  assert.deepEqual(waterStoryPose('switzerland', 0), { city, swiss, glaciers, reveal: 0, stage: 'compare' });
  assert.equal(waterStoryPose('switzerland', 1).glaciers, waterStoryPose('comparison', 0).glaciers);
  assert.equal(waterStoryPose('comparison', 1).city, 0);
  assert.equal(waterStoryPose('comparison', 1).glaciers, 1);
  assert.equal(measureCubes(42_166_614.05, waterEquivalentCubeUnit).slots, 85);
  assert.equal(measureCubes(95.63, waterEquivalentCubeUnit).fraction, 95.63 / 500_000);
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

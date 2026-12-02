import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { annualZurichWater, findZurich } from '../src/annual-water.js';
import { parseSwissWater } from '../src/swiss-water.js';
import { parseGlacierBalances, glaciers } from '../src/data.js';
import { comparisonScale, comparisonVolumePerCube, glacierLoss, lossRatio } from '../src/comparison.js';
import { createPileSlots, quantifyVolume } from '../src/cube-layout.js';
const read = path => readFileSync(new URL('../data/' + path, import.meta.url), 'utf8');
const records = parseGlacierBalances(read('massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv')).filter(row => row.year === 2025);
const cities = parseSwissWater(...[
  'swiss_water_observations', 'swiss_city_comparison_candidates', 'swiss_city_population',
].map(file => read('processed/swiss_water_cleaned/' + file + '.csv')));
const volume = annualZurichWater(findZurich(cities)).volumeM3;
const scale = comparisonScale([volume], records);

test('the five Zürich comparisons use shared bounded units and exact signed-loss ratios', () => {
  assert.equal(records.length, 5);
  assert.equal(scale.volumePerCube, comparisonVolumePerCube);
  for (const glacier of glaciers) {
    const loss = glacierLoss(records.find(row => row.glacierId === glacier.id));
    assert.ok(loss > 0);
    for (const value of [loss, volume]) {
      const cubes = quantifyVolume(value, scale.volumePerCube, scale.limit);
      assert.ok(cubes.count > 0 && cubes.count <= scale.limit);
      assert.ok(Math.abs(cubes.represented + cubes.remainder - value) < 1e-6);
    }
    assert.equal(lossRatio(loss, volume), loss / volume);
  }
});
test('Aletsch 2025 is net loss, and gain/missing records are not losses', () => {
  const loss = glacierLoss(records.find(row => row.glacierId === 'B36-26'));
  assert.equal(loss, 122361375);
  assert.equal(lossRatio(loss, volume), 122361375 / 42_166_614.05);
  assert.equal(glacierLoss({ annual: 100, area: 2 }), 0);
  assert.equal(glacierLoss(null), null);
  assert.equal(lossRatio(0, 100), null);
});


test('extended comparison stacks retain every established city slot and stay supported', () => {
  const citySlots = createPileSlots();
  const slots = createPileSlots(scale.limit);
  assert.equal(slots.length, scale.limit);
  assert.deepEqual(slots.slice(0, citySlots.length), citySlots);
  const heights = new Map();
  for (const { x, y, z } of slots) {
    const key = `${x}:${z}`;
    assert.equal(y, heights.get(key) ?? 0);
    heights.set(key, y + 1);
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { waterEquivalentCubeUnit } from '../src/measurement-scale.js';
import { glaciers, parseGlacierBalances } from '../src/data.js';
import { arenaCubeCapacity, arenaGlaciers, arenaHistory, arenaModes, encodeGlacier } from '../src/arena-data.js';

const source = readFileSync(new URL('../data/massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv', import.meta.url), 'utf8');
const records = parseGlacierBalances(source, arenaGlaciers);
const history = arenaHistory(records);

test('all five requested glacier IDs have verified 2024/25 observations and known coverage', () => {
  assert.equal(records.length, 374);
  assert.equal(arenaGlaciers, glaciers);
  assert.deepEqual(arenaGlaciers.map(({ id }) => {
    const rows = records.filter(row => row.glacierId === id);
    const { winter, summer, annual, area } = history.get(2025).get(id);
    return [id, rows.length, rows[0].year, rows.at(-1).year, winter, summer, annual, area];
  }), [
    ['B36-26', 111, 1915, 2025, 1083, -2697, -1614, 75.8125],
    ['B52-29', 70, 1956, 2025, 996, -1852, -856, 8.67375],
    ['B52-24', 70, 1956, 2025, 1634, -2885, -1251, 4.72875],
    ['B82-14', 59, 1967, 2025, 947, -2153, -1206, 4.86813],
    ['B45-04', 64, 1962, 2025, 1462, -3639, -2177, 3.6425],
  ]);
  assert.equal(history.has(2026), false);
});

test('coverage follows the chosen year and missing observations do not become zero readings', () => {
  assert.deepEqual([...history.get(1961).keys()].sort(), ['B36-26', 'B52-24', 'B52-29']);
  assert.equal(history.get(1966).has('B82-14'), false);
  assert.equal(history.get(1967).has('B82-14'), true);
  assert.equal(history.has(1910), false);
  for (const mode of Object.keys(arenaModes)) {
    const missing = encodeGlacier(history.get(1966).get('B82-14'), mode);
    assert.equal(missing.annual, null);
    assert.equal(missing.winter.value, null);
    assert.equal(missing.winter.count, 0);
  }
});

test('specific balance changes numeric readings without changing the volume cubes', () => {
  const aletsch = history.get(2025).get('B36-26');
  const volume = encodeGlacier(aletsch, 'volume');
  const specific = encodeGlacier(aletsch, 'specific');
  assert.deepEqual([volume.winter.count, volume.summer.count, volume.annual], [164, 408, -122361375]);
  assert.deepEqual([specific.winter.count, specific.summer.count, specific.annual], [164, 408, -1614]);
  assert.ok(encodeGlacier(history.get(1916).get('B36-26'), 'volume').annual > 0);
  const reversed = encodeGlacier({ winter: -45, summer: 28, annual: -17, area: 5 }, 'specific');
  assert.equal(reversed.winter.sign, -1);
  assert.equal(reversed.summer.sign, 1);
  const capacity = arenaCubeCapacity(records);
  for (const row of records) {
    const { winter, summer } = encodeGlacier(row, 'volume');
    for (const season of [winter, summer]) {
      assert.ok(season.slots <= capacity);
      assert.ok(Math.abs((season.count + season.fraction) * waterEquivalentCubeUnit - Math.abs(season.value)) < 1e-6);
    }
  }
});

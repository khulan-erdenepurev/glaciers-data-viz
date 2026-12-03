import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { annualResidentWater, annualZurichWater, findZurich } from '../src/annual-water.js';
import { comparisonVolumePerCube } from '../src/comparison.js';
import { advanceLayout, createPileSlots, createTowerSlots, interpolateSlot } from '../src/cube-layout.js';
import { parseGlacierBalances } from '../src/data.js';
import { bindFormationToggle, createFormationMode } from '../src/formation-mode.js';
import { mapCubePose, mapSeasons, mapSlotIndex, mapVolumePerCube } from '../src/geographic-explorer-data.js';
import { householdCubeUnit, towerSide, waterEquivalentCubeUnit } from '../src/measurement-scale.js';
import { apartmentScale, individualScale } from '../src/scale-transition.js';
import { seasonalBalance, seasonalScale } from '../src/seasonal-balance.js';
import { parseSwissWater } from '../src/swiss-water.js';

const read = path => readFileSync(new URL('../data/' + path, import.meta.url), 'utf8');
const history = parseGlacierBalances(read('massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv'));

test('Zürich is selected by municipality ID and the stored annual estimate is used unchanged', () => {
  const cities = parseSwissWater(...['swiss_water_observations', 'swiss_city_comparison_candidates', 'swiss_city_population']
    .map(file => read('processed/swiss_water_cleaned/' + file + '.csv')));
  const zurich = findZurich(cities.toReversed());
  assert.equal(zurich.municipalityId, '0261');
  assert.throws(() => findZurich(cities.filter(city => city !== zurich)), /Zürich/);
  assert.equal(annualZurichWater(zurich).year, 2025);
  assert.equal(annualZurichWater(zurich).period, 'annual');
  assert.equal(annualZurichWater(zurich).volumeM3, 42_166_614.05);
  assert.equal(annualResidentWater(zurich, 1), 95.63);
  assert.equal(annualResidentWater(zurich, 80), 7650.4);
  assert.equal(individualScale.volumePerCube, householdCubeUnit);
  assert.equal(apartmentScale.volumePerCube, householdCubeUnit);
});

test('both layouts encode the same signed seasonal volume in every glacier-year without a third annual pile', () => {
  assert.equal(comparisonVolumePerCube, waterEquivalentCubeUnit);
  assert.equal(seasonalScale.volumePerCube, waterEquivalentCubeUnit);
  assert.equal(mapVolumePerCube, waterEquivalentCubeUnit);
  const mountain = createPileSlots();
  const tower = createTowerSlots(mountain.length);
  assert.deepEqual(createTowerSlots(tower.length), tower);
  const base = tower.filter(slot => slot.y === 0);
  assert.equal(base.length, 100);
  assert.equal(new Set(base.map(slot => slot.x)).size, 10);
  assert.equal(new Set(base.map(slot => slot.z)).size, 10);
  assert.ok(base.every(slot => Number.isInteger(slot.x) && Number.isInteger(slot.z)));
  for (const [index, slot] of tower.entries()) {
    assert.equal(slot.y, Math.floor(index / towerSide ** 2));
    if (slot.y) {
      const support = tower[index - towerSide ** 2];
      assert.deepEqual(support, { ...slot, y: slot.y - 1 });
    }
  }
  for (const record of history) {
    const seasons = mapSeasons(record);
    assert.equal(seasons.length, 2);
    assert.ok(Math.abs(seasons.reduce((sum, season) => sum + season.volume, 0) - seasonalBalance(record).annual) < 1e-6);
    for (const season of seasons) {
      let rendered = 0;
      for (let index = 0; index < season.slots; index++) {
        const slot = mapSlotIndex(season, index);
        const fraction = index === season.count ? season.fraction : 1;
        const a = mapCubePose(mountain[slot], season.sign, 1, fraction);
        const b = mapCubePose(tower[slot], season.sign, 1, fraction);
        assert.equal(a.height, b.height);
        assert.ok(season.sign * a.y >= a.height / 2 - 1e-12);
        assert.ok(season.sign * b.y >= b.height / 2 - 1e-12);
        rendered += fraction * waterEquivalentCubeUnit;
      }
      assert.ok(Math.abs(season.sign * rendered - season.volume) < 1e-6);
    }
  }
  assert.deepEqual(mapSeasons({ winter: -14, summer: 9, area: 2 }).map(s => s.sign), [-1, 1]);
});

test('rapid retargeting is reversible and leaves shared control state independent of year, playback and map arrangement', () => {
  const formation = createFormationMode();
  const map = { year: 2022, playing: true, arrangement: 'comparison', glacier: 'B36-26' };
  const state = { ...map };
  const button = mode => Object.assign(new EventTarget(), { dataset: { formation: mode }, setAttribute() {} });
  const mountain = button('mountain'), tower = button('tower');
  const lifecycle = new AbortController();
  const notified = [];
  bindFormationToggle({ querySelectorAll: () => [mountain, tower] }, formation, mode => notified.push(mode), lifecycle.signal);
  tower.dispatchEvent(new Event('click'));
  const partial = advanceLayout(0, 1, 40, false);
  assert.ok(partial > 0 && partial < 1);
  mountain.dispatchEvent(new Event('click'));
  assert.ok(advanceLayout(partial, 0, 40, false) < partial);
  assert.deepEqual(interpolateSlot({ x: 1, y: 0, z: -1 }, { x: -1, y: 4, z: 1 }, 0.5), { x: 0, y: 2, z: 0 });
  assert.deepEqual(notified, ['mountain', 'tower', 'mountain']);
  assert.deepEqual(map, state);
  lifecycle.abort();
});

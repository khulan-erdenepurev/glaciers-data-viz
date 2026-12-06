import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { polygonContains } from 'd3';
import { parseGlacierBalances, glaciers } from '../src/data.js';
import { createPileSlots, createTowerSlots } from '../src/cube-layout.js';
import { supportedCapSlots } from '../src/glacier-formation.js';
import {
  createGeographicExplorerData, defaultMapYear, lv95ToScene, mapCubePose, mapCubeSize,
  mapSeasons, mapSlotIndex, mapVolumePerCube, zurichReference,
} from '../src/geographic-explorer-data.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const geography = JSON.parse(read('../data/processed/swiss-glacier-map.json'));
const observations = parseGlacierBalances(read('../data/massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv'));
const map = createGeographicExplorerData(geography, observations);

test('every historical positive layer sits on the modelled stock lattice in both forms', () => {
  const layouts = [
    [createPileSlots(map.stockCapacity), createPileSlots(map.slotCapacity)],
    [createTowerSlots(map.stockCapacity), createTowerSlots(map.slotCapacity)],
  ];
  for (const year of new Set(observations.map(row => row.year))) {
    for (const { stock, seasons } of map.formationsFor(year)) {
      const positive = seasons.filter(part => part.sign > 0 && part.slots);
      const indices = positive.flatMap(part => Array.from({ length: part.slots }, (_, i) => mapSlotIndex(part, i)));
      if (!stock.count || !indices.length) continue;
      assert.equal(new Set(indices).size, indices.length);
      for (const [body, seasonal] of layouts) {
        const cap = supportedCapSlots(body, stock, seasonal, Math.max(...indices) + 1);
        for (const index of indices) assert.ok(cap[index].base > 0 && cap[index].y >= cap[index].base);
      }
    }
  }
});

test('all five inventory points are inside the Swiss outline and use the same LV95 scene transform', () => {
  const fixtures = {
    'B36-26': [2645545.94, 1150470.70],
    'B52-29': [2635415.34, 1097375.92],
    'B52-24': [2637447.08, 1094386.51],
    'B82-14': [2596539.99, 1092716.41],
    'B45-04': [2667666.12, 1142563.03],
  };
  assert.deepEqual(Object.keys(geography.locations).sort(), Object.keys(fixtures).sort());
  assert.deepEqual(lv95ToScene([2_670_000, 1_195_000]), { x: 1, y: 0, z: -1 });
  assert.deepEqual(map.polygons[0][0][0], lv95ToScene(geography.polygons[0][0][0]));
  const asPair = ({ x, z }) => [x, z];
  for (const { id, point, position } of map.formationsFor(defaultMapYear)) {
    assert.deepEqual(point.map(metres => Number(metres.toFixed(2))), fixtures[id]);
    assert.deepEqual(position, lv95ToScene(point));
    assert.ok(map.polygons.some(([exterior, ...holes]) => polygonContains(exterior.map(asPair), asPair(position)) &&
      holes.every(hole => !polygonContains(hole.map(asPair), asPair(position)))));
  }
});

test('2024/25 uses the selected GLAMOS observations and one exact encoding including remainders', () => {
  assert.equal(defaultMapYear, 2025);
  assert.equal(mapVolumePerCube, 500_000);
  const formations = map.formationsFor(defaultMapYear);
  assert.deepEqual(formations.map(({ id }) => id), glaciers.map(({ id }) => id));
  assert.deepEqual(formations[0].seasons.map(({ volume }) => volume), [82_104_937.5, -204_466_312.5]);
  assert.equal(formations[0].annual, -122_361_375);
  assert.equal(formations[2].annual.toFixed(2), '-5915666.25');
  for (const formation of formations) {
    const row = observations.find(record => record.year === 2025 && record.glacierId === formation.id);
    assert.equal(formation.area, row.area);
    for (const { volume, count, fraction, season, sign } of formation.seasons) {
      assert.equal(volume, row[season] * row.area * 1_000);
      assert.equal(sign, season === 'winter' ? 1 : -1);
      assert.ok(Math.abs(sign * (count + fraction) * mapVolumePerCube - volume) < 1e-6);
    }
  }
  for (const formation of map.formationsFor(2026)) {
    assert.equal(formation.annual, null);
    assert.ok(formation.seasons.every(season => season.volume === null && season.slots === 0));
  }
});

test('signed formations and fractional bases grow from world zero in either direction', () => {
  const slots = createPileSlots(map.slotCapacity);
  const base = slots[0];
  assert.deepEqual([base.x, base.y, base.z], [0, 0, 0]);
  for (const sign of [1, -1]) {
    for (const fraction of [1, 0.43, 0.02]) {
      const { y, height: size } = mapCubePose(base, sign, 1, fraction);
      assert.equal(sign * y - size / 2, 0);
      assert.ok(Math.abs((size / mapCubeSize) - fraction) < 1e-10);
      for (const progress of [0.1, 0.5, 0.99]) {
        const moving = mapCubePose(base, sign, progress, fraction);
        assert.ok(sign * moving.y - size / 2 < 0 && sign * moving.y + size / 2 > 0);
      }
    }
  }
  for (const { seasons } of map.formationsFor(defaultMapYear)) {
    for (const formation of seasons) {
      for (let i = 0; i < formation.slots; i++) {
        const slot = slots[mapSlotIndex(formation, i)];
        const pose = mapCubePose(slot, formation.sign, 1, i === formation.count ? formation.fraction : 1);
        assert.ok(formation.sign * pose.y - pose.height / 2 >= -1e-12);
      }
    }
  }
  const unexpected = mapSeasons({ winter: -1250, summer: -2300, area: 3 });
  assert.deepEqual(unexpected.map(({ sign }) => sign), [-1, -1]);
  const occupied = unexpected.flatMap(formation => Array.from({ length: formation.slots }, (_, i) => mapSlotIndex(formation, i)));
  assert.equal(new Set(occupied).size, occupied.length);
});

test('the Zürich map reference uses LV95 and is separate from historical glacier formations', () => {
  assert.deepEqual(zurichReference.point, [2_682_932, 1_245_751]);
  const { x, z } = lv95ToScene(zurichReference.point);
  assert.deepEqual([x, z], [2.2932, -6.0751]);
  assert.ok(map.polygons.some(([exterior, ...holes]) =>
    polygonContains(exterior.map(point => [point.x, point.z]), [x, z]) &&
    holes.every(hole => !polygonContains(hole.map(point => [point.x, point.z]), [x, z]))));
  assert.equal(map.formationsFor(2025).length, 5);
  assert.equal(mapVolumePerCube, 500_000);
});

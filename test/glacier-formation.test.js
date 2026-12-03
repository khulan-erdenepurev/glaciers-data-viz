import test from 'node:test';
import assert from 'node:assert/strict';
import { createPileSlots, createTowerSlots, measureCubes } from '../src/cube-layout.js';
import { supportedCapSlots } from '../src/glacier-formation.js';
import { gridCubePose } from '../src/cube-grid.js';
import { waterCubeEdge, waterEquivalentCubeUnit } from '../src/measurement-scale.js';

test('mountain and tower caps share supported columns and leave fractional stock intact', () => {
  const stock = measureCubes(123.5 * waterEquivalentCubeUnit, waterEquivalentCubeUnit);
  const winter = measureCubes(35.25 * waterEquivalentCubeUnit, waterEquivalentCubeUnit);
  const summer = measureCubes(54.75 * waterEquivalentCubeUnit, waterEquivalentCubeUnit);
  for (const slots of [createPileSlots(200), createTowerSlots(200)]) {
    const cap = supportedCapSlots(slots, stock, slots, winter.slots);
    const key = ({ x, y, z }) => `${x}/${y}/${z}`;
    const occupied = new Set(slots.slice(0, stock.slots).map(key));
    assert.equal(cap.length, winter.slots);
    for (const cell of cap) {
      assert.ok(!occupied.has(key(cell)), 'no overlap with stock or other winter cells');
      assert.ok(occupied.has(key({ ...cell, y: cell.y - 1 })), 'winter cell has support');
      assert.ok(cell.base > 0);
      occupied.add(key(cell));
    }
    assert.equal(cap.some(cell => cell.x === slots[stock.count].x && cell.z === slots[stock.count].z), false);
    const winterFill = gridCubePose(cap.at(-1), waterCubeEdge, 1, winter.fraction);
    assert.equal(winterFill.height / waterCubeEdge, .25);
    const firstLoss = gridCubePose(slots[0], waterCubeEdge, -1);
    assert.equal(firstLoss.y + firstLoss.height / 2, 0);
    const partialLoss = gridCubePose(slots[summer.count], waterCubeEdge, -1, summer.fraction);
    assert.ok(partialLoss.y < 0);
    assert.ok(Math.abs(partialLoss.height / waterCubeEdge - .75) < 1e-12);
  }
});

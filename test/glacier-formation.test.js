import test from 'node:test';
import assert from 'node:assert/strict';
import { createPileSlots, createTowerSlots, measureCubes } from '../src/cube-layout.js';
import { seasonalSlot, supportedCapSlots } from '../src/glacier-formation.js';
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

test('hiding stock brings the signed seasonal layers onto the same zero cell', () => {
  for (const slots of [createPileSlots(200), createTowerSlots(200)]) {
    const stock = measureCubes(150.5 * waterEquivalentCubeUnit, waterEquivalentCubeUnit);
    const [cap] = supportedCapSlots(slots, stock, slots, 1);
    const ground = slots[0];
    const fraction = .25;
    const placements = [1, .5, 0].map(support => {
      const { slot, base } = seasonalSlot(cap, cap, ground, ground, 0, support);
      const pose = gridCubePose(slot, waterCubeEdge, 1, fraction);
      return { ...pose, y: pose.y + base * waterCubeEdge };
    });
    const loss = gridCubePose(ground, waterCubeEdge, -1, fraction);
    assert.ok(placements[0].y > placements[1].y && placements[1].y > placements[2].y);
    assert.ok(placements.every(pose => pose.height === waterCubeEdge * fraction));
    assert.equal(placements[2].y - placements[2].height / 2, 0);
    assert.equal(loss.y + loss.height / 2, 0);
    assert.deepEqual([placements[2].x, placements[2].z], [loss.x, loss.z]);
  }
});

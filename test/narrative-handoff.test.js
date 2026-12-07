import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handoffProgress, residentHandoff } from '../src/narrative-handoff.js';

test('the resident handoff overlaps both scenes and is reversible by scroll position', () => {
  assert.deepEqual(residentHandoff(3), { wire: 1, grid: 0, outline: 0 });
  assert.deepEqual(residentHandoff(4), { wire: 0, grid: 1, outline: 1 });
  const steps = [3, 3.2, 3.5, 3.8, 4];
  const forward = steps.map(residentHandoff);
  assert.ok(forward[2].wire > 0 && forward[2].grid > 0 && forward[2].outline > 0);
  assert.deepEqual(steps.toReversed().map(residentHandoff), forward.toReversed());
});

test('the geographic handoff retains the comparison at entry and hands over a complete map', () => {
  assert.deepEqual(handoffProgress(0), {
    travel: 0, zoom: 0, city: 1, annual: 1, boundary: 0, seasonal: 0, neighbours: 0, story: 1, workspace: 0,
  });
  assert.deepEqual(handoffProgress(1), {
    travel: 1, zoom: 1, city: 0, annual: 0, boundary: 1, seasonal: 1, neighbours: 1, story: 0, workspace: 1,
  });
  const middle = handoffProgress(0.56);
  assert.equal(middle.city, 0);
  assert.ok(middle.annual > 0 && middle.seasonal > 0);
  assert.ok(middle.boundary > middle.neighbours);
  const positions = [0, 0.1, 0.4, 0.56, 0.9, 1];
  assert.deepEqual(positions.toReversed().map(handoffProgress), positions.map(handoffProgress).toReversed());
});

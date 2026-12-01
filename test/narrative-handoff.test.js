import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handoffProgress } from '../src/narrative-handoff.js';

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

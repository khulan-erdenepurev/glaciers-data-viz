import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterProgress } from '../src/atlas-navigation.js';

const stops = [0, 2200, 3200, 4200, 5950];
const frame = scroll => chapterProgress(stops.map(top => top - scroll), 1000);

test('the individual accumulation and hold precede the Zürich transition', () => {
  assert.equal(frame(325).accumulation, .5);
  assert.equal(frame(650).accumulation, 1);
  assert.deepEqual(frame(650), frame(1499));
  assert.equal(frame(1850).fraction, .5);
  assert.equal(frame(2200).index, 1);
});

test('the shared comparison holds before the geographic handoff', () => {
  assert.deepEqual(frame(4200), frame(5100));
  assert.equal(frame(5525).handoff, .5);
  assert.equal(frame(5950).index, 4);
  assert.equal(frame(5950).map, 1);
});

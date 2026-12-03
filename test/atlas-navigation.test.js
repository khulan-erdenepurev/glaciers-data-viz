import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterProgress } from '../src/atlas-navigation.js';

const stops = [0, 2200, 4750, 7300, 10150];
const frame = scroll => chapterProgress(stops.map(top => top - scroll), 1000);

test('the individual accumulation and hold precede the Zürich transition', () => {
  assert.equal(frame(325).accumulation, .5);
  assert.equal(frame(650).accumulation, 1);
  assert.deepEqual(frame(650), frame(1499));
  assert.equal(frame(1850).fraction, .5);
  assert.equal(frame(2200).index, 1);
});

test('the shared comparison holds before the geographic handoff', () => {
  assert.deepEqual(frame(8450), frame(9099));
  assert.equal(frame(9625).handoff, .5);
  assert.equal(frame(10150).index, 4);
  assert.equal(frame(10150).map, 1);
});

test('Zürich and Switzerland have an accumulation span and a separate reading hold', () => {
  for (const start of stops.slice(1, 3)) {
    assert.equal(frame(start).accumulation, 0);
    assert.equal(frame(start + 455).accumulation, .5);
    assert.equal(frame(start + 910).accumulation, 1);
    assert.deepEqual(frame(start + 910), frame(start + 1849));
    assert.equal(frame(start + 2200).fraction, .5);
  }
});

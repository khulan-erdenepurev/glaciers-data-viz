import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterProgress, progressChapter } from '../src/atlas-navigation.js';

const stops = [0, 2600, 5500, 8400, 11750];
const frame = scroll => chapterProgress(stops.map(top => top - scroll), 1000);

test('the individual accumulation and hold precede the Zürich transition', () => {
  assert.equal(frame(325).accumulation, .5);
  assert.equal(frame(650).accumulation, 1);
  assert.deepEqual(frame(650), frame(1899));
  assert.equal(frame(2250).fraction, .5);
  assert.equal(frame(2600).index, 1);
});

test('the shared comparison holds before the geographic handoff', () => {
  assert.deepEqual(frame(9550), frame(10699));
  assert.equal(frame(11225).handoff, .5);
  assert.equal(frame(11750).index, 4);
  assert.equal(frame(11750).map, 1);
});

test('Zürich and Switzerland have an accumulation span and a separate reading hold', () => {
  for (const start of stops.slice(1, 3)) {
    assert.equal(frame(start).accumulation, 0);
    assert.equal(frame(start + 455).accumulation, .5);
    assert.equal(frame(start + 910).accumulation, 1);
    assert.deepEqual(frame(start + 910), frame(start + 2199));
    assert.equal(frame(start + 2550).fraction, .5);
  }
});

test('the rail groups all story stops into three visible chapters', () => {
  const story = ['opening', 'aletsch', 'storage', 'human-scale', 'individual', 'city',
    'switzerland', 'comparison', 'glacier-map', 'explorer', 'arena'];
  assert.deepEqual(story.map(progressChapter), [
    'individual', 'individual', 'individual', 'individual', 'individual', 'individual', 'individual',
    'comparison', 'glacier-map', 'glacier-map', 'glacier-map',
  ]);
});

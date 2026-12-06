import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterProgress, progressChapter } from '../src/atlas-navigation.js';

const stops = [0, 2600, 5500, 8400, 11750];
const frame = scroll => chapterProgress(stops.map(top => top - scroll), 1000);

test('scroll navigates the water chapters and their exits without producing water fill progress', () => {
  assert.equal(frame(325).comparison, 0);
  assert.equal(frame(650).comparison, 0);
  assert.deepEqual(frame(650), frame(1899));
  assert.equal(frame(2250).fraction, .5);
  assert.equal(frame(2600).index, 1);
  assert.equal(frame(5500).index, 2);
  assert.equal(frame(8975).comparison, .5);
});

test('the shared comparison holds before the geographic handoff', () => {
  assert.deepEqual(frame(9550), frame(10699));
  assert.equal(frame(11225).handoff, .5);
  assert.equal(frame(11750).index, 4);
  assert.equal(frame(11750).map, 1);
});

test('the rail groups all story stops into three visible chapters', () => {
  const story = ['opening', 'aletsch', 'storage', 'human-scale', 'individual', 'city',
    'switzerland', 'comparison', 'glacier-map', 'explorer', 'arena'];
  assert.deepEqual(story.map(progressChapter), [
    'individual', 'individual', 'individual', 'individual', 'individual', 'individual', 'individual',
    'comparison', 'glacier-map', 'glacier-map', 'glacier-map',
  ]);
});

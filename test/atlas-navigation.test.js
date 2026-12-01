import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterProgress } from '../src/atlas-navigation.js';

const frame = progress => chapterProgress(Array.from({ length: 5 }, (_, i) => (i - progress) * 1000), 1000);

test('the Explorer entrance follows the four story chapters and fades with scroll progress', () => {
  for (let i = 0; i < 5; i++) {
    const pose = frame(i);
    assert.equal(pose.index, i);
    assert.equal(pose.fraction, 0);
    assert.equal(pose.map, Number(i === 4));
  }
  const path = [0, 0.4, 2, 2.3, 3.3, 4];
  assert.deepEqual(path.toReversed().map(frame), path.map(frame).toReversed());
  assert.ok(Math.abs(frame(3.3).map - 0.5) < 1e-12);
});

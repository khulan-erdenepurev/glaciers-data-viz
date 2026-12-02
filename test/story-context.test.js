import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene, Vector3 } from 'three';
import { createStoryContext } from '../src/story-context.js';

test('household scenes contain only measurement cubes and the city returns reversibly', () => {
  const scene = new Scene();
  const context = createStoryContext(scene);
  const group = scene.children[0];
  function counts(t) {
    context.render(new Vector3(), 1, t, 40, 1);
    return group.children.map(mesh => mesh.count);
  }
  assert.deepEqual(counts(0), [0,0]);
  assert.deepEqual(counts(1), [0,0]);
  const partial = counts(1.35);
  assert.deepEqual(counts(2), [11,10]);
  assert.deepEqual(counts(1.35),partial);
  assert.deepEqual(counts(1),[0,0]);
  context.dispose();
  assert.equal(scene.children.length,0);
});

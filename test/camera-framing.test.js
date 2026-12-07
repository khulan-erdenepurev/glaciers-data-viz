import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { boundsZoom, chapterCameraAt, chapterFrame, mixFrame, revealProgress, viewDirection, viewRight, viewUp } from '../src/camera-framing.js';
import { createOrbit, orbitView } from '../src/orbit.js';
import { createPileSlots, quantifyVolume } from '../src/cube-layout.js';
import { cityCubeScale } from '../src/scale-transition.js';

const slots = createPileSlots();

test('Explorer framing accounts for off-centre geometry and space reserved for the timeline', () => {
  const bounds = new Box3(new Vector3(20, -3, 9), new Vector3(30, 5, 13));
  const target = bounds.getCenter(new Vector3());
  const direction = new Vector3(0, 0, 1);
  assert.equal(boundsZoom(bounds, target, direction, 10, 2, { width: 1, height: 1 }), 2.5);
  assert.equal(boundsZoom(bounds, target, direction, 10, 2, { width: 1, height: .5 }), 1.25);
  assert.ok(boundsZoom(bounds, target, direction, 10, 2, { width: 1, height: 1 }, 20) < 2.5);
});

test('the fixed annual Zürich cubes fit portrait and landscape camera frames', () => {
  const volume = 42_166_614.05;
  const scale = cityCubeScale(volume);
  const count = quantifyVolume(volume, scale.volumePerCube).count;
  const size = 0.26 * scale.edgeRatio;
  for (const aspect of [0.5, 1, 1.8, 3]) {
    const frame = chapterFrame(slots, count, size, aspect);
    for (const slot of slots.slice(0, count)) {
      for (const dx of [-0.5, 0.5]) for (const dy of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) {
        const point = new Vector3((slot.x * 1.045 + dx) * size,
          (slot.y * 1.045 + 0.5 + dy) * size, (slot.z * 1.045 + dz) * size).sub(frame.center);
        assert.ok(Math.abs(point.dot(viewRight)) < frame.halfHeight * aspect);
        assert.ok(Math.abs(point.dot(viewUp)) < frame.halfHeight);
      }
    }
  }
});

test('late reveal has exact reversible endpoints and no jump at its start', () => {
  const from = { center: new Vector3(0, 2, 0), halfHeight: 8 };
  const to = { center: new Vector3(5, 30, 4), halfHeight: 300 };
  assert.equal(revealProgress(0.55), 0);
  assert.equal(revealProgress(1), 1);
  assert.deepEqual(mixFrame(from, to, revealProgress(1)), to);
  const forward = [0, 0.55, 0.6, 0.8, 1].map(t => mixFrame(from, to, revealProgress(t)));
  const backward = [1, 0.8, 0.6, 0.55, 0].map(t => mixFrame(from, to, revealProgress(t))).reverse();
  assert.deepEqual(forward, backward);
});

test('orbit crosses the seam at full yaw and preserves elevation and a fixed frame', () => {
  const orbit = createOrbit();
  const changes = [];
  const unsubscribe = orbit.subscribe(() => changes.push(orbit.angle));
  const aspect = 0.7;
  const frame = chapterFrame(slots, 300, 2, aspect);
  for (const [input, bound] of [[90, 90], [180, 180], [270, 270], [359, 359], [361, 1], [-1, 359], [720, 0]]) {
    orbit.set(input);
    const view = orbitView(viewDirection, orbit.angle);
    assert.equal(orbit.angle, bound);
    assert.equal(view.direction.y, viewDirection.y);
    assert.ok(Math.abs(view.direction.dot(view.right)) < 1e-12);
    assert.ok(Math.abs(view.direction.dot(view.up)) < 1e-12);
    for (const { x, y, z } of slots.slice(0, 300)) {
      const center = new Vector3(2.09 * x, 2.09 * y + 1, 2.09 * z);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
        const corner = center.clone().add(new Vector3(dx, dy, dz)).sub(frame.center);
        assert.ok(Math.abs(corner.dot(view.right)) <= frame.halfHeight * aspect);
        assert.ok(Math.abs(corner.dot(view.up)) <= frame.halfHeight);
      }
    }
  }
  assert.ok(orbitView(viewDirection, 359).direction.distanceTo(orbitView(viewDirection, 361).direction) < 0.04);
  unsubscribe();
  assert.deepEqual(changes, [90, 180, 270, 359, 1, 359, 0]);
});

test('narrative camera covers a single monotonic path and returns to both fitted endpoints', () => {
  const frames = [
    chapterFrame(slots, 382, 1.1, 1.75),
    chapterFrame(slots, 1584, 12.1, 1.75),
    chapterFrame(slots, 244, 32.25, 2.8, 32.25 * 17),
  ];
  for (let i = 1; i < frames.length; i++) {
    const [from, to] = frames.slice(i - 1, i + 1);
    const samples = Array.from({ length: 101 }, (_, n) => chapterCameraAt(from, to, n / 100).halfHeight);
    assert.equal(samples[0], from.halfHeight);
    assert.ok(Math.abs(samples.at(-1) - to.halfHeight) < 1e-12);
    assert.ok(samples.every((height, n) => n === 0 || height >= samples[n - 1]));
  }
});

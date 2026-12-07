import { createFormationMode } from '../src/formation-mode.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrthographicCamera, Vector3 } from 'three';
import { gridCubePose, gridMultiple } from '../src/cube-grid.js';
import { createPileSlots, createTowerSlots } from '../src/cube-layout.js';
import { encodeIceStock, estimateIceStock, stockModel } from '../src/ice-stock.js';
import { placeInspection, projectAnchor } from '../src/inspection-leader.js';

test('local annotations choose a visible position clear of the panel', () => {
  const viewport = { left: 0, top: 0, right: 400, bottom: 300 };
  const card = { width: 100, height: 45 };
  const anchor = { x: 210, y: 115 };
  assert.deepEqual(placeInspection(anchor, card, viewport, [{ left: 224, top: 55, right: 400, bottom: 250 }]),
    { left: 96, top: 64 });
  assert.equal(placeInspection(anchor, card, viewport, [viewport]), null);
});
import { defaultExplorerArrangement, mapSeasons } from '../src/geographic-explorer-data.js';
import { waterEquivalentCubeUnit } from '../src/measurement-scale.js';

test('full and partial cells share one lattice and signed fills preserve the whole footprint', () => {
  const edge = .23;
  const unit = waterEquivalentCubeUnit;
  for (const sign of [1, -1]) {
    for (const fraction of [.1, .5, 1]) {
      const [a, b] = [{ x: 2, y: 0, z: 3 }, { x: 3, y: 0, z: 3 }]
        .map(slot => gridCubePose(slot, edge, sign, fraction));
      assert.ok(Math.abs((b.x - a.x) - edge) < 1e-12);
      assert.equal(a.z, b.z);
      assert.equal(sign * a.y - a.height / 2, 0);
      assert.equal(a.cellY, sign * edge / 2);
      assert.equal(unit * (a.height / edge), unit * fraction);
    }
  }
  assert.equal(gridMultiple(3.07, edge), 13 * edge);
});

test('stock is estimated from observed area and remains separate from seasonal and annual change', () => {
  const record = { area: 75.8125, year: 2025, annual: -1614, winter: 1083, summer: -2697 };
  const stock = encodeIceStock(record);
  assert.equal(stock.year, 2025);
  assert.equal(stock.iceKm3, .034 * 75.8125 ** 1.375);
  assert.equal(stock.volume, stock.iceKm3 * 1e9 * .9);
  assert.ok(Math.abs((stock.count + stock.fraction) * waterEquivalentCubeUnit - stock.volume) < 1e-4);
  assert.equal(estimateIceStock({ ...record, area: null }), null);
  assert.match(stockModel.source, /2014RG000470/);
  const annual = mapSeasons(record).reduce((sum, part) => sum + part.volume, 0);
  assert.equal(annual, record.annual * record.area * 1000);
  for (const slots of [createPileSlots(stock.slots), createTowerSlots(stock.slots)]) {
    const occupied = new Set(slots.map(({x,y,z}) => `${x},${y},${z}`));
    assert.equal(occupied.size, stock.slots);
    for (const {x,y,z} of slots) {
      assert.ok([x,y,z].every(Number.isInteger));
      if (y) assert.ok(occupied.has(`${x},${y - 1},${z}`));
    }
  }
});

test('map opens first and annotation anchors follow the camera or leave the frame', () => {
  assert.equal(defaultExplorerArrangement, 'map');
  const camera = new OrthographicCamera(-2, 2, 2, -2, .1, 100);
  camera.position.set(0,0,10);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const cell = new Vector3(1, 0, 0);
  assert.deepEqual(projectAnchor(cell, camera, 800, 400), { x:600, y:200 });
  camera.zoom = 1.5;
  camera.updateProjectionMatrix();
  assert.deepEqual(projectAnchor(cell, camera, 800, 400), { x:700, y:200 });
  camera.position.set(10,0,0);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  assert.ok(Math.abs(projectAnchor(cell, camera, 800, 400).x - 400) < 1e-8);
  assert.equal(projectAnchor(new Vector3(1, 3, 0), camera, 800, 400), null);
});

test('stock visibility defaults on and does not change the formation mode', () => {
  const settings = createFormationMode();
  const visibility = [];
  const formations = [];
  settings.subscribeIceStock(value => visibility.push(value));
  settings.subscribe(value => formations.push(value));
  settings.set('tower');
  settings.setIceStock(false);
  settings.setIceStock(true);
  assert.deepEqual(visibility, [true, false, true]);
  assert.deepEqual(formations, ['mountain', 'tower']);
  assert.equal(settings.current, 'tower');
});

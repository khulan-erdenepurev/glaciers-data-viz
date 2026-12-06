import { addCubeGrid, addPartialOutlines } from './grid-render.js';
import { gridCubePose, gridMultiple } from './cube-grid.js';
import { seasonalSlot, supportedCapSlots } from './glacier-formation.js';
import { towerSide, waterCubeEdge as edge } from './measurement-scale.js';
import { BoxGeometry, InstancedMesh, Object3D, OrthographicCamera, Plane, Scene, Vector3, WebGLRenderer } from 'three';
import { createPileSlots, createTowerSlots, advanceLayout, retargetPile, pileIsSettled } from './cube-layout.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { framingEnvelope, viewDirection, viewRight, viewUp } from './camera-framing.js';
import { addSeasonLights, createSeasonMaterials, cubeFaceMaterials, stockFaces } from './season-materials.js';


export function createArenaScene(host, capacity, columnCount, stockCapacity) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);

  const scene = new Scene();
  addSeasonLights(scene);
  const cameraDistance = Math.max(200, Math.ceil(stockCapacity / towerSide ** 2) + 20) * edge;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, cameraDistance * 3);
  const stockGrid = addCubeGrid(scene, 449, 41);
  const partials = addPartialOutlines(scene);
  const geometry = new BoxGeometry();
  const transform = new Object3D();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const layoutSlots = createPileSlots(capacity);
  const towerSlots = createTowerSlots(capacity);
  const mountainBounds = framingEnvelope(layoutSlots, capacity, edge);
  const towerBounds = framingEnvelope(towerSlots, capacity, edge);
  let showIceStock = true, support = 1;
  let stockMesh, stockMountain, stockTower, stockMountainBounds, stockTowerBounds;
  let layout = 0, layoutTarget = 0;
  camera.position.copy(viewDirection).multiplyScalar(cameraDistance);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enabled = false;
  controls.enablePan = false;
  controls.rotateSpeed = .65;
  controls.minPolarAngle = .06;
  controls.maxPolarAngle = Math.PI - .06;
  renderer.domElement.tabIndex = -1;
  renderer.domElement.setAttribute('aria-label','Arena camera. Arrow keys rotate, plus and minus zoom. Escape returns to page navigation.');
  renderer.domElement.removeAttribute('aria-hidden');
  renderer.domElement.addEventListener('keydown',event => {
    if (!controls.enabled) return;
    const keys = {
      ArrowLeft: () => controls.rotateLeft(.15), ArrowRight: () => controls.rotateLeft(-.15),
      ArrowUp: () => controls.rotateUp(.15), ArrowDown: () => controls.rotateUp(-.15),
      '+': () => controls.dollyIn(1.15), '-': () => controls.dollyOut(1.15)
    };
    if (keys[event.key]) {event.preventDefault(); keys[event.key](); controls.update();}
  });
  controls.minZoom = .45;
  controls.maxZoom = 5;
  controls.zoomSpeed = .75;
  controls.update();
  controls.saveState();
  const markers = new Map();
  // Opposite clipping planes keep emerging cubes on their signed side of zero.
  const materials = createSeasonMaterials();
  const meshes = materials.map(material => [1, -1].map(sign => {
    const clippingPlanes = [new Plane(new Vector3(0,sign,0), 0)];
    const side = material.map(face => {
      const meshFace = face.clone();
      meshFace.onBeforeCompile = face.onBeforeCompile;
      meshFace.clippingPlanes = clippingPlanes;
      return meshFace;
    });
    const mesh = new InstancedMesh(geometry, side, capacity * columnCount);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }));

  const piles = new Map();
  let frame;
  let previous = 0;
  let columns = columnCount;
  let halfHeight;
  let hostWidth = 0;
  let hostHeight = 0;

  function draw(elapsed) {
    if (!hostWidth || !hostHeight) return false;
    layout = advanceLayout(layout, layoutTarget, elapsed, reducedMotion.matches);
    support = advanceLayout(support, Number(showIceStock), elapsed, reducedMotion.matches);
    const mountain = stockMountainBounds ?? mountainBounds;
    const tower = stockTowerBounds ?? towerBounds;
    const width = mountain.radius + (tower.radius - mountain.radius) * layout;
    const top = mountain.top + mountainBounds.top + (tower.top + towerBounds.top - mountain.top - mountainBounds.top) * layout;
    const height = top * viewUp.y + 2 * width * Math.hypot(viewUp.x, viewUp.z);
    const aspect = hostWidth / hostHeight;
    const duel = columns === 2;
    // Fit the maximum extent once per composition. Changing data never changes the scale.
    const targetHeight = Math.max(height * 1.08, width * columns / (aspect * (duel ? 0.55 : 0.89)));
    const mix = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 95);
    halfHeight = halfHeight === undefined ? targetHeight : halfHeight + (targetHeight - halfHeight) * mix;
    const columnStep = Math.ceil(width * 2 / edge + 2) * edge;
    stockGrid.place(edge, layout, .65);
    partials.reset();
    camera.updateMatrixWorld();
    const vertical = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const columnExtent = columnStep * (columns - 1) / 2;
    const projectedHeight = columnExtent * Math.abs(vertical.dot(viewRight)) +
      width * Math.hypot(vertical.x, vertical.z) + (top + edge) * Math.abs(vertical.y);
    const fit = Math.max(halfHeight, (columnExtent + width) * 1.10 / aspect, projectedHeight * 1.15);
    const centerHeight = top * .26;
    controls.target.y = centerHeight;
    camera.lookAt(controls.target);
    camera.left = -fit * aspect;
    camera.right = fit * aspect;
    camera.top = fit;
    camera.bottom = -fit;
    camera.updateProjectionMatrix();

    for (const {position,label} of markers.values()) {
      const point = new Vector3(gridMultiple((position - .5) * columns * columnStep, edge), top + edge, 0);
      point.project(camera);
      label.style.left = ((point.x+1)*50)+'%';
      label.style.top = ((1-point.y)*50)+'%';
    }
    const counts = [[0, 0], [0, 0]];
    let stockIndex = 0;
    let moving = layout !== layoutTarget || Math.abs(halfHeight - targetHeight) > 0.005;
    for (const [key, pile] of piles) {
      pile.position += (pile.destination - pile.position) * mix;
      pile.progress = reducedMotion.matches ? Array(pile.target).fill(1)
        : pileIsSettled(pile.progress, pile.target) ? pile.progress : retargetPile(pile.progress, pile.target, elapsed);
      if (!pile.target && !pile.progress.length) {
        piles.delete(key);
        continue;
      }
      moving ||= !pileIsSettled(pile.progress, pile.target) || Math.abs(pile.position - pile.destination) > 0.0001;
      const side = Number(pile.sign < 0);
      const isStock = pile.season === 2;
      if (isStock && (!showIceStock || support < .997)) continue;
      const mesh = isStock ? stockMesh : meshes[pile.season][side];
      const offset = gridMultiple((pile.position - .5) * columns * columnStep, edge);
      pile.progress.forEach((amount, index) => {
        if (amount <= 0) return;
        const slotIndex = pile.cells[index].slotIndex;
        const from = pile.mountain[slotIndex], to = pile.tower[slotIndex];
        if (!from || !to) return;
        const capped = !isStock && pile.sign > 0;
        const placement = seasonalSlot(from, to, capped ? layoutSlots[slotIndex] : from,
          capped ? towerSlots[slotIndex] : to, layout, capped ? support : 1);
        const { slot } = placement;
        const base = placement.base * edge;
        const { fraction } = pile.cells[index];
        const { x, y, z, height: fill, cellY } = gridCubePose(slot, edge, pile.sign, fraction, amount);
        transform.position.set(x + offset, base + y, z);
        transform.scale.set(edge, fill, edge);
        if (fraction < 1 && amount > .998) partials.push(x + offset, base + cellY, z, edge);
        transform.updateMatrix();
        mesh.setMatrixAt(isStock ? stockIndex++ : counts[pile.season][side]++, transform.matrix);
      });
    }
    meshes.forEach((pair, season) => pair.forEach((mesh, side) => {
      mesh.count = counts[season][side];
      mesh.instanceMatrix.needsUpdate = true;
    }));
    if (stockMesh) {
      stockMesh.count = stockIndex;
      stockMesh.instanceMatrix.needsUpdate = true;
    }
    renderer.domElement.dataset.activeCubes = stockIndex + counts.flat().reduce((sum, count) => sum + count, 0);
    renderer.domElement.dataset.formationProgress = layout.toFixed(4);
    renderer.domElement.dataset.view = [camera.position.x,camera.position.y,camera.position.z,camera.zoom].map(v=>v.toFixed(3)).join(',');
    partials.finish();
    renderer.render(scene, camera);
    return moving || support !== Number(showIceStock);
  }

  function tick(now) {
    frame = undefined;
    const elapsed = Math.min(64, now - previous);
    previous = now;
    if (draw(elapsed)) frame = requestAnimationFrame(tick);
  }

  function animate() {
    if (frame !== undefined) return;
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const observer = new ResizeObserver(() => {
    hostWidth = host.clientWidth;
    hostHeight = host.clientHeight;
    renderer.setSize(hostWidth, hostHeight);
    animate();
  });
  observer.observe(host);

  function show(items) {
    if (!stockMesh) {
      stockMountain = createPileSlots(stockCapacity);
      stockTower = createTowerSlots(stockCapacity);
      stockMountainBounds = framingEnvelope(stockMountain, stockCapacity, edge);
      stockTowerBounds = framingEnvelope(stockTower, stockCapacity, edge);
      stockMesh = new InstancedMesh(geometry, cubeFaceMaterials(stockFaces), stockCapacity * columnCount);
      stockMesh.count = 0;
      stockMesh.frustumCulled = false;
      scene.add(stockMesh);
    }
    columns = items.length;
    for (const {label} of markers.values()) label.remove();
    markers.clear();
    for (const pile of piles.values()) pile.target = 0;
    items.forEach(({ id, winter, summer, stock }, column) => {
      const position = (column + .5) / columns;
      const label = document.createElement('span');
      label.className = 'arena-world-label';
      label.textContent = items[column].name;
      label.dataset.number = column + 1;
      host.append(label);
      markers.set(id,{position,label});
      const sameSide = winter.sign && winter.sign === summer.sign;
      const capCount = sameSide && winter.sign > 0 ? winter.slots + summer.slots :
        Math.max(winter.sign > 0 ? winter.slots : 0, summer.sign > 0 ? summer.slots : 0);
      const capMountain = supportedCapSlots(stockMountain, stock, layoutSlots, capCount);
      const capTower = supportedCapSlots(stockTower, stock, towerSlots, capCount);
      [winter, summer, stock].forEach(({ count, slots, fraction, sign }, season) => {
        if (!slots) return;
        const key = `${id}/${season}/${sign}`;
        const pile = piles.get(key) ?? { season, sign, progress: [], cells: [], position };
        for (let index = 0; index < slots; index++) {
          const offset = sameSide && season === 1 ? winter.count : 0;
          const remainderIndex = winter.count + summer.count + (season === 1 ? Number(winter.fraction > 0) : 0);
          pile.cells[index] = {
            fraction: index < count ? 1 : fraction,
            slotIndex: season < 2 && sameSide && index === count ? remainderIndex : offset + index,
          };
        }
        const mountain = season === 2 ? stockMountain : sign > 0 ? capMountain : layoutSlots;
        const tower = season === 2 ? stockTower : sign > 0 ? capTower : towerSlots;
        Object.assign(pile, { target: slots, destination: position, mountain, tower });
        piles.set(key, pile);
      });
    });
    animate();
  }

  controls.addEventListener('change',animate);
  function dispose() {
    controls.dispose();
    for (const {label} of markers.values()) label.remove();
    observer.disconnect();
    cancelAnimationFrame(frame);
    stockGrid.dispose();
    stockMesh?.material.forEach(face => face.dispose());
    stockMesh?.dispose();
    partials.dispose();
    geometry.dispose();
    meshes.flat().forEach(mesh => { mesh.material.forEach(face => face.dispose()); mesh.dispose(); });
    materials.flat().forEach(material => material.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { show, dispose, setIceStock(visible) { showIceStock = visible; animate(); }, setFormation(mode, immediate = false) {
    layoutTarget = Number(mode === 'tower');
    if (immediate) layout = layoutTarget;
    animate();
  }, engage(active) { controls.enabled = active; renderer.domElement.tabIndex = active ? 0 : -1; if (active) renderer.domElement.focus({preventScroll:true}); }, reset() { controls.reset(); animate(); } };
}

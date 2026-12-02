import { BoxGeometry, InstancedMesh, Object3D, OrthographicCamera, Plane, Scene, Vector3, WebGLRenderer } from 'three';
import { createPileSlots, createTowerSlots, interpolateSlot, advanceLayout, retargetPile, pileIsSettled } from './cube-layout.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { framingEnvelope, viewDirection, viewRight, viewUp } from './camera-framing.js';
import { addSeasonLights, createSeasonMaterials } from './season-materials.js';

const spacing = 1.035;


export function createArenaScene(host, capacity, columnCount) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);

  const scene = new Scene();
  addSeasonLights(scene);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  const geometry = new BoxGeometry();
  const transform = new Object3D();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const layoutSlots = createPileSlots(capacity);
  const towerSlots = createTowerSlots(capacity);
  const mountainBounds = framingEnvelope(layoutSlots, capacity, 1);
  const towerBounds = framingEnvelope(towerSlots, capacity, 1);
  let layout = 0, layoutTarget = 0;
  camera.position.copy(viewDirection).multiplyScalar(200);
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
    const width = mountainBounds.radius + (towerBounds.radius - mountainBounds.radius) * layout;
    const top = mountainBounds.top + (towerBounds.top - mountainBounds.top) * layout;
    const height = top * viewUp.y + 2 * width * Math.hypot(viewUp.x, viewUp.z);
    const aspect = hostWidth / hostHeight;
    const duel = columns === 2;
    // Fit the maximum extent once per composition. Changing data never changes the scale.
    const targetHeight = Math.max(height * 1.08, width * columns / (aspect * (duel ? 0.55 : 0.89)));
    const mix = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 95);
    halfHeight = halfHeight === undefined ? targetHeight : halfHeight + (targetHeight - halfHeight) * mix;
    const span = 2 * halfHeight * aspect;
    camera.updateMatrixWorld();
    const vertical = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const columnExtent = span * (columns - 1) / (2 * columns);
    const projectedHeight = columnExtent * Math.abs(vertical.dot(viewRight)) +
      width * Math.hypot(vertical.x, vertical.z) + (top + 1) * Math.abs(vertical.y);
    const fit = Math.max(halfHeight, projectedHeight * 1.06);
    camera.left = -fit * aspect;
    camera.right = fit * aspect;
    camera.top = fit;
    camera.bottom = -fit;
    camera.updateProjectionMatrix();

    for (const {position,label} of markers.values()) {
      const point = viewRight.clone().multiplyScalar((position-.5)*span);
      point.y = top + 1;
      point.project(camera);
      label.style.left = ((point.x+1)*50)+'%';
      label.style.top = ((1-point.y)*50)+'%';
    }
    const counts = [[0, 0], [0, 0]];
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
      const mesh = meshes[pile.season][side];
      const offset = (pile.position - 0.5) * 2 * halfHeight * aspect;
      pile.progress.forEach((amount, index) => {
        if (amount <= 0) return;
        const { x, y, z } = interpolateSlot(layoutSlots[index], towerSlots[index], layout);
        const size = Math.cbrt(pile.cells[index]);
        transform.position.set(x * spacing, pile.sign * ((y + size) * amount - size / 2), z * spacing);
        transform.position.addScaledVector(viewRight, offset);
        transform.scale.setScalar(size);
        transform.updateMatrix();
        mesh.setMatrixAt(counts[pile.season][side]++, transform.matrix);
      });
    }
    meshes.forEach((pair, season) => pair.forEach((mesh, side) => {
      mesh.count = counts[season][side];
      mesh.instanceMatrix.needsUpdate = true;
    }));
    renderer.domElement.dataset.activeCubes = counts.flat().reduce((sum, count) => sum + count, 0);
    renderer.domElement.dataset.formationProgress = layout.toFixed(4);
    renderer.domElement.dataset.view = [camera.position.x,camera.position.y,camera.position.z,camera.zoom].map(v=>v.toFixed(3)).join(',');
    renderer.render(scene, camera);
    return moving;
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
    columns = items.length;
    for (const {label} of markers.values()) label.remove();
    markers.clear();
    for (const pile of piles.values()) pile.target = 0;
    items.forEach(({ id, winter, summer }, column) => {
      const position = (column + .5) / columns;
      const label = document.createElement('span');
      label.className = 'arena-world-label';
      label.textContent = items[column].name;
      label.dataset.number = column + 1;
      host.append(label);
      markers.set(id,{position,label});
      [winter, summer].forEach(({ count, slots, fraction, sign }, season) => {
        if (!slots) return;
        const key = `${id}/${season}/${sign}`;
        const pile = piles.get(key) ?? { season, sign, progress: [], cells: [], position };
        for (let index = 0; index < slots; index++) pile.cells[index] = index < count ? 1 : fraction;
        Object.assign(pile, { target: slots, destination: position });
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
    geometry.dispose();
    meshes.flat().forEach(mesh => { mesh.material.forEach(face => face.dispose()); mesh.dispose(); });
    materials.flat().forEach(material => material.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { show, dispose, setFormation(mode, immediate = false) {
    layoutTarget = Number(mode === 'tower');
    if (immediate) layout = layoutTarget;
    animate();
  }, engage(active) { controls.enabled = active; renderer.domElement.tabIndex = active ? 0 : -1; if (active) renderer.domElement.focus({preventScroll:true}); }, reset() { controls.reset(); animate(); } };
}

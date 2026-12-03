import { addCubeGrid, addPartialOutlines } from './grid-render.js';
import { gridCubePose, gridMultiple } from './cube-grid.js';
import { projectAnchor } from './inspection-leader.js';
import {
  Color, Raycaster, Vector2, BoxGeometry, BufferGeometry, DoubleSide, Group, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial,
  Object3D, OrthographicCamera, Path, Plane, PlaneGeometry, Quaternion, Scene, Shape, ShapeGeometry, Vector3,
} from 'three';
import { framingEnvelope } from './camera-framing.js';
import { createPileSlots, createTowerSlots, interpolateSlot, advanceLayout, pileIsSettled, retargetPile } from './cube-layout.js';
import { defaultExplorerArrangement, mapCubePose, mapCubeSize, mapSlotIndex } from './geographic-explorer-data.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cubeFaceMaterials, createSeasonMaterials, stockFaces } from './season-materials.js';

const mapView = new Vector3(0.5, 7, 10).normalize();
const rowView = new Vector3(0, 1.7, 10).normalize();
const cameraDistance = 360;

const origin = new Vector3();

function addBoundary(scene, polygons) {
  const boundary = new Group();
  scene.add(boundary);
  const outline = new LineBasicMaterial({ color: '#567985', transparent: true, depthWrite: false });
  // The reference plane tints cubes beneath it, without writing to their depth buffer.
  const surface = new MeshBasicMaterial({
    color: '#9abfc7', transparent: true, opacity: 0.32, depthWrite: false, side: DoubleSide,
  });
  const geometries = [];
  for (const [exterior, ...interiors] of polygons) {
    const shape = new Shape();
    for (const [index, ring] of [exterior, ...interiors].entries()) {
      const path = index === 0 ? shape : new Path();
      path.moveTo(ring[0].x, ring[0].z);
      for (const { x, z } of ring.slice(1)) path.lineTo(x, z);
      if (index) shape.holes.push(path);
      const line = new BufferGeometry().setFromPoints(ring.slice(0, -1).map(point => new Vector3(point.x, 0, point.z)));
      geometries.push(line);
      boundary.add(new LineLoop(line, outline));
    }
    const fill = new ShapeGeometry(shape).rotateX(Math.PI / 2);
    geometries.push(fill);
    boundary.add(new Mesh(fill, surface));
  }
  return {
    fade(opacity) {
      boundary.visible = opacity > 0;
      outline.opacity = opacity;
      surface.opacity = opacity * 0.32;
    },
    dispose() {
      geometries.forEach(geometry => geometry.dispose());
      outline.dispose();
      surface.dispose();
    },
  };
}

export function createGeographicExplorerScene(host, data, drawLabels, renderer, drawInspection) {
  const canvas = renderer.domElement;
  const scene = new Scene();
  const mapFactor = data.mapMagnification * 2.7;
  const polygons = data.polygons.map(polygon => polygon.map(ring => ring.map(({ x, z }) =>
    ({ x: x * mapFactor, y: 0, z: z * mapFactor }))));
  const boundary = addBoundary(scene, polygons);
  const seasonalHalfWidth = 16;
  const rowSurface = new PlaneGeometry(seasonalHalfWidth * 2, 13.8).rotateX(-Math.PI / 2);
  const rowMaterial = new MeshBasicMaterial({
    color: '#87b6c8', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide,
  });
  const rowPlane = new Mesh(rowSurface, rowMaterial);
  scene.add(rowPlane);
  const grid = addCubeGrid(scene, 99);
  const stockGrid = addCubeGrid(scene, 449, 99);
  const mapGrids = Array.from({ length: data.glacierCount }, () => addCubeGrid(scene, 13, 13));
  const mapStockGrids = Array.from({ length: data.glacierCount }, () => addCubeGrid(scene, 61, 61));
  const outlines = addPartialOutlines(scene);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 1400);
  camera.position.copy(mapView).multiplyScalar(cameraDistance);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minPolarAngle = 0.025;
  controls.maxPolarAngle = Math.PI - 0.025;
  controls.minZoom = 0.44;
  controls.maxZoom = 48;
  controls.maxTargetRadius = 42;
  controls.enabled = false;
  controls.listenToKeyEvents(canvas);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const geometry = new BoxGeometry();
  const transform = new Object3D();
  const projected = new Vector3();
  const slots = createPileSlots(data.slotCapacity);
  const towerSlots = createTowerSlots(data.slotCapacity);
  const stockSlots = createPileSlots(data.stockCapacity);
  const stockTower = createTowerSlots(data.stockCapacity, 35);
  const stockMountainBounds = framingEnvelope(stockSlots, stockSlots.length, mapCubeSize);
  const stockTowerBounds = framingEnvelope(stockTower, stockTower.length, mapCubeSize);
  const mountainBounds = framingEnvelope(slots, slots.length, mapCubeSize);
  const towerBounds = framingEnvelope(towerSlots, towerSlots.length, mapCubeSize);
  let layout = 0, layoutTarget = 0;
  const stackBounds = { ...mountainBounds };
  const boundaryPoints = polygons.flat(2);
  const boundaryRadius = Math.max(...boundaryPoints.map(({ x, z }) => Math.hypot(x, z)));
  controls.maxTargetRadius = Math.max(42, boundaryRadius);
  const mapRight = new Vector3(mapView.z, 0, -mapView.x).normalize();
  const mapUp = new Vector3().crossVectors(mapView, mapRight);
  const mapHalfWidth = Math.max(...boundaryPoints.map(point => Math.abs(mapRight.dot(point))));
  const mapHalfDepth = Math.max(...boundaryPoints.map(point => Math.abs(mapUp.dot(point))));
  const planes = [new Plane(new Vector3(0, 1, 0), 0), new Plane(new Vector3(0, -1, 0), 0)];
  const materials = createSeasonMaterials();
  const meshes = materials.map(faces => planes.map(plane => {
    const clipped = faces.map(face => {
      const material = face.clone();
      material.onBeforeCompile = face.onBeforeCompile;
      material.clippingPlanes = [plane];
      return material;
    });
    const mesh = new InstancedMesh(geometry, clipped, slots.length * data.glacierCount);
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }));
  const stockMesh = new InstancedMesh(geometry, cubeFaceMaterials(stockFaces), data.stockCapacity * data.glacierCount);
  stockMesh.count = 0;
  stockMesh.frustumCulled = false;
  scene.add(stockMesh);
  const seasonalMeshes = meshes.flat();
  const renderMeshes = [...seasonalMeshes, stockMesh];
  for (const [index, mesh] of seasonalMeshes.entries()) mesh.userData.component = index < 2 ? 'winter' : 'summer';
  stockMesh.userData.component = 'stock';
  const waterMaterials = cubeFaceMaterials();
  const waterSlots = createPileSlots(data.waterCapacity);
  const waterTower = createTowerSlots(data.waterCapacity);
  const waterPiles = [0, 1].map(() => {
    const pile = new InstancedMesh(geometry, waterMaterials, data.waterCapacity);
    pile.count = 0;
    pile.frustumCulled = false;
    scene.add(pile);
    return pile;
  });
  const waterCenter = new Vector3();
  let narrative = null;
  const piles = new Map();
  let formations = [];
  let selected = null;
  let mode = defaultExplorerArrangement, mixture = 1, framing = 'reset';
  let inspection = null, spacing = 1;
  const rowWidth = () => spacing * (data.glacierCount - 1) / 2 + stackBounds.radius + mapCubeSize;
  const waterBounds = [data.zurich.slots, data.swiss.slots].map(count => framingEnvelope(waterSlots, count, mapCubeSize));
  const towerWaterBounds = [data.zurich.slots, data.swiss.slots].map(count => framingEnvelope(waterTower, count, mapCubeSize));
  let halfHeight = 1;
  const centers = new Map();
  const direction = new Vector3(), desiredTarget = new Vector3(), oldTarget = new Vector3();
  const turn = new Quaternion(), easedTurn = new Quaternion();
  const tint = new Color(), picker = new Raycaster();
  const owners = new Map(renderMeshes.map(mesh => [mesh, []]));
  let width = 0, height = 0;
  let frame, previous;
  let visible = false;

  function overviewZoom(view, aspect) {
    if (view === 'comparison') {
      return halfHeight / Math.max(rowWidth() / (aspect * 0.96), (stackBounds.top * .61 + 1.65) / .82);
    }
    const fraction = width < 620 ? 0.9 : 0.75;
    return halfHeight / Math.max(mapHalfWidth / (aspect * fraction), (mapHalfDepth + stackBounds.top / 2) / .79);
  }

  function frameCamera(blend) {
    if (!framing) return false;
    const aspect = width / height;
    const focus = framing === 'focus' && centers.get(selected);
    desiredTarget.copy(focus || origin);
    desiredTarget.y += stackBounds.top * .33;
    oldTarget.copy(controls.target);
    controls.target.lerp(desiredTarget, blend);
    camera.position.add(controls.target).sub(oldTarget);

    const goalZoom = focus
      ? halfHeight / Math.max((stackBounds.radius + 0.4) / (aspect * 0.83), stackBounds.top + 0.85)
      : overviewZoom(mode, aspect);
    camera.zoom += (goalZoom - camera.zoom) * blend;

    const goalDirection = mode === 'comparison' ? rowView : mapView;
    direction.copy(camera.position).sub(controls.target).normalize();
    const turnCamera = framing === 'reset';
    if (turnCamera) {
      turn.setFromUnitVectors(direction, goalDirection);
      direction.applyQuaternion(easedTurn.identity().slerp(turn, blend));
      camera.position.copy(direction).multiplyScalar(cameraDistance).add(controls.target);
    }
    camera.updateProjectionMatrix();
    const settling = Math.abs(camera.zoom - goalZoom) > 0.002 ||
      controls.target.distanceToSquared(desiredTarget) > 0.000004 ||
      (turnCamera && direction.distanceToSquared(goalDirection) > 0.000004);
    if (!settling && layout === layoutTarget && (mixture === 0 || mixture === 1)) {
      camera.position.add(desiredTarget).sub(controls.target);
      controls.target.copy(desiredTarget);
      if (turnCamera) camera.position.copy(goalDirection).multiplyScalar(cameraDistance).add(desiredTarget);
      camera.zoom = goalZoom;
      camera.updateProjectionMatrix();
      framing = undefined;
    }
    return settling || layout !== layoutTarget;
  }

  function draw(elapsed) {
    if (!width || !height) return false;
    layout = advanceLayout(layout, layoutTarget, elapsed, reducedMotion.matches);
    stackBounds.radius = Math.max(mountainBounds.radius, stockMountainBounds.radius)
      + (Math.max(towerBounds.radius, stockTowerBounds.radius) - Math.max(mountainBounds.radius, stockMountainBounds.radius)) * layout;
    stackBounds.top = Math.max(mountainBounds.top, stockMountainBounds.top)
      + (Math.max(towerBounds.top, stockTowerBounds.top) - Math.max(mountainBounds.top, stockMountainBounds.top)) * layout;
    const stockRadius = stockMountainBounds.radius + (stockTowerBounds.radius - stockMountainBounds.radius) * layout;
    const seasonRadius = mountainBounds.radius + (towerBounds.radius - mountainBounds.radius) * layout;
    const depthOffset = gridMultiple(stockRadius + seasonRadius + mapCubeSize, mapCubeSize);
    spacing = Math.ceil((stackBounds.radius * 2 + mapCubeSize * 2) / (2 * mapCubeSize)) * 2 * mapCubeSize;
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 125);
    const goal = narrative ? 1 : Number(mode === 'comparison');
    mixture += (goal - mixture) * blend;
    if (Math.abs(goal - mixture) < .001 || narrative) mixture = goal;
    const progress = mixture ** 2 * (3 - 2 * mixture);
    const glaciersVisible = !narrative || narrative.glaciers > 0;
    boundary.fade(glaciersVisible ? 1 - progress : 0);
    rowMaterial.opacity = 0;
    rowPlane.visible = false;
    stockGrid.place(mapCubeSize, layout, glaciersVisible ? progress * .62 : 0, 0, -gridMultiple(depthOffset / 2, mapCubeSize));
    grid.place(mapCubeSize, layout, narrative ? 1 - narrative.glaciers : 0);
    outlines.reset();

    const cityX = -spacing * data.glacierCount / 2;
    const rowShift = narrative ? spacing / 2 * narrative.city : 0;
    formations.forEach(({ id, position }, index) => {
      const center = centers.get(id) ?? new Vector3();
      const rowX = (index - (data.glacierCount - 1) / 2) * spacing + rowShift;
      center.set(position.x * mapFactor * (1 - progress) + rowX * progress, 0, position.z * mapFactor * (1 - progress));
      centers.set(id, center);
      mapGrids[index].place(mapCubeSize, layout, glaciersVisible ? (1 - progress) * .62 : 0, center.x, center.z);
      mapStockGrids[index].place(mapCubeSize, layout, glaciersVisible ? (1 - progress) * .48 : 0, center.x, center.z - depthOffset);
    });
    let moving = false;
    waterPiles.forEach(pile => { pile.count = 0; });
    if (narrative) {
      const { stage, reveal, city, swiss } = narrative;
      const aspect = width / height;
      const bounds = waterBounds.map(({ radius, top }, index) => ({
        radius: radius + (towerWaterBounds[index].radius - radius) * layout,
        top: top + (towerWaterBounds[index].top - top) * layout,
      }));
      const citySoloFit = Math.max((bounds[0].radius + .9) / aspect, bounds[0].top + .7);
      const nationalFit = Math.max((bounds[1].radius + bounds[0].radius + 2.6) / aspect, bounds[1].top * .7 + 1);
      const comparisonFit = Math.max((rowWidth() + spacing * .72) / (.96 * aspect), stackBounds.top * .68 + 2);
      const explorerFit = halfHeight / overviewZoom('comparison', aspect);
      const [from, to] = stage === 'national' ? [citySoloFit, nationalFit]
        : stage === 'compare' ? [nationalFit, comparisonFit] : [comparisonFit, explorerFit];
      const [startY, endY] = stage === 'national' ? [bounds[0].top * .36, bounds[1].top * .28]
        : stage === 'compare' ? [bounds[1].top * .28, stackBounds.top * .33] : [stackBounds.top * .33, stackBounds.top * .33];
      const y = startY + (endY - startY) * reveal;
      const leftWater = gridMultiple(bounds[1].radius + mapCubeSize, mapCubeSize);
      const cx = stage === 'national' ? -leftWater * reveal : stage === 'compare'
        ? -leftWater + (cityX + leftWater) * reveal : cityX;
      controls.target.set(0, y, 0);
      direction.set(.30 * (1 - narrative.glaciers), .20 + .24 * (1 - narrative.glaciers), 1).normalize();
      // The final scroll pose matches the Explorer's comparison reset pose.
      if (stage === 'explore') direction.copy(rowView);
      else if (stage === 'compare') direction.lerp(rowView, reveal).normalize();
      camera.position.copy(direction).multiplyScalar(cameraDistance).add(controls.target);
      camera.lookAt(controls.target);
      camera.zoom = halfHeight / (from * (to / from) ** reveal);
      camera.updateProjectionMatrix();

      for (const [group, encoding] of [data.zurich, data.swiss].entries()) {
        const part = group === 0 ? city : swiss;
        const mesh = waterPiles[group];
        const visibleCount = encoding.slots * part;
        waterCenter.set(group === 0 ? cx : gridMultiple(bounds[0].radius * .8, mapCubeSize), 0, 0);
        for (let index = 0; index < Math.ceil(visibleCount); index++) {
          const slot = interpolateSlot(waterSlots[index], waterTower[index], layout);
          const fraction = Math.min(1, visibleCount - index) * (index < encoding.count ? 1 : encoding.fraction);
          const pose = gridCubePose(slot, mapCubeSize, 1, fraction);
          transform.position.set(waterCenter.x + pose.x, pose.y, pose.z);
          transform.scale.set(mapCubeSize, pose.height, mapCubeSize);
          transform.updateMatrix();
          mesh.setMatrixAt(mesh.count++, transform.matrix);
          if (fraction < 1) outlines.push(transform.position.x, pose.cellY, pose.z, mapCubeSize);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
      moving = layout !== layoutTarget;
    } else {
      moving = frameCamera(blend);
      moving = controls.update() || moving || mixture !== goal || layout !== layoutTarget;
    }
    camera.updateMatrixWorld();

    renderMeshes.forEach(mesh => { mesh.count = 0; });
    let anchor;
    const tops = new Map();
    for (const [key, pile] of piles) {
      const { glacier, season, sign, target } = pile;
      if (narrative?.glaciers === 0) continue;
      if (!narrative) pile.progress = reducedMotion.matches ? Array(target).fill(1)
        : pileIsSettled(pile.progress, target) ? pile.progress : retargetPile(pile.progress, target, elapsed);
      if (!narrative && !pile.progress.length) {
        piles.delete(key);
        continue;
      }
      moving ||= !narrative && !pileIsSettled(pile.progress, target);
      const stock = season === 2;
      const mesh = stock ? stockMesh : meshes[season][Number(sign < 0)];
      const mountainSlots = stock ? stockSlots : slots;
      const alignedSlots = stock ? stockTower : towerSlots;
      const emphasizing = inspection?.id === glacier.id && inspection.component === mesh.userData.component;
      const limit = narrative ? (stock ? Math.ceil(target * narrative.glaciers) : target) : pile.progress.length;
      for (let index = 0; index < limit; index++) {
        const amount = narrative ? narrative.glaciers : pile.progress[index];
        if (amount <= 0) continue;
        const { slotIndex, fraction } = pile.cells[index];
        const slot = interpolateSlot(mountainSlots[slotIndex], alignedSlots[slotIndex], layout);
        const { x, y, z, height: fill, cellY } = mapCubePose(slot, sign, stock ? 1 : amount, fraction);
        const zOffset = stock ? -depthOffset : 0;
        const center = centers.get(glacier.id);
        transform.position.set(center.x + x, y, center.z + z + zOffset);
        transform.scale.set(mapCubeSize, fill, mapCubeSize);
        if (fraction < 1 && amount > .998) outlines.push(center.x + x, cellY, center.z + z + zOffset, mapCubeSize);
        if (emphasizing && index % (stock ? 83 : 7) === 0) {
          const point = projectAnchor(transform.position, camera, width, height);
          if (point && (!anchor || point.x > anchor.x)) anchor = point;
        }
        transform.updateMatrix();
        owners.get(mesh)[mesh.count] = glacier.id;
        tint.set(inspection && !emphasizing ? "#8f9eae" : focused && selected !== glacier.id ? "#a6b6c2" : "#ffffff");
        mesh.setColorAt(mesh.count,tint);
        mesh.setMatrixAt(mesh.count++, transform.matrix);
        if (stock) tops.set(glacier.id, Math.max(tops.get(glacier.id) ?? 0, y + fill / 2));
      }
    }
    outlines.finish();
    renderMeshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.boundingSphere = null; });
    renderer.domElement.dataset.activeCubes = String(renderMeshes.reduce((sum, mesh) => sum + mesh.count, 0));
    canvas.dataset.azimuth = controls.getAzimuthalAngle().toFixed(4);
    canvas.dataset.elevation = (Math.PI / 2 - controls.getPolarAngle()).toFixed(4);
    canvas.dataset.zoom = camera.zoom.toFixed(4);
    canvas.dataset.cameraTarget = controls.target.toArray().map(value => value.toFixed(3)).join(',');
    canvas.dataset.comparisonProgress = progress.toFixed(4);
    canvas.dataset.formationProgress = layout.toFixed(4);
    canvas.dataset.waterCubes = waterPiles.map(pile => pile.count).join(',');
    canvas.dataset.iceCubes = String(stockMesh.count);
    renderer.localClippingEnabled = true;
    renderer.render(scene, camera);
    drawLabels(formations.map(({ id }) => {
      projected.copy(centers.get(id));
      projected.y = tops.get(id) ?? 0;
      if (tops.has(id)) projected.z -= depthOffset;
      projected.project(camera);
      return { id, x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2, depth: projected.z };
    }), width, height, glaciersVisible);
    drawInspection(anchor);
    return moving;
  }

  function tick(now) {
    const elapsed = Math.max(1, Math.min(64, now - previous));
    previous = now;
    frame = draw(elapsed) ? requestAnimationFrame(tick) : undefined;
  }

  function animate() {
    if (!visible || frame !== undefined) return;
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function show(items) {
    formations = items;
    for (const pile of piles.values()) pile.target = 0;
    for (const glacier of formations) {
      const parts = [...glacier.seasons, glacier.stock];
      parts.forEach((encoding, season) => {
        if (!encoding) return;
        const { count, sign, slots: target, fraction } = encoding;
        if (!target) return;
        const key = `${glacier.id}/${season}/${sign}`;
        const pile = piles.get(key) ?? { glacier, season, sign, progress: [], cells: [] };
        pile.target = target;
        for (let index = 0; index < target; index++) {
          pile.cells[index] = { slotIndex: mapSlotIndex(encoding, index), fraction: index < count ? 1 : fraction };
        }
        piles.set(key, pile);
      });
    }
    animate();
  }

  function resize() {
    if (!visible) return;
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    halfHeight = Math.max(boundaryRadius, seasonalHalfWidth) / Math.min(1, aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    if (!interacted && !narrative) framing = focused ? 'focus' : 'reset';
    animate();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  let interacted = false, focused = false;
  controls.addEventListener('change', animate);
  controls.addEventListener('start', () => {
    interacted = true;
    framing = undefined;
  });
  function reframe(next) {
    interacted = false;
    framing = next;
    animate();
  }

  function dispose() {
    observer.disconnect();
    controls.dispose();
    cancelAnimationFrame(frame);
    boundary.dispose();
    grid.dispose();
    stockGrid.dispose();
    mapGrids.forEach(grid => grid.dispose());
    mapStockGrids.forEach(grid => grid.dispose());
    outlines.dispose();
    rowSurface.dispose();
    rowMaterial.dispose();
    geometry.dispose();
    for (const mesh of renderMeshes) {
      mesh.material.forEach(material => material.dispose());
      mesh.dispose();
    }
    materials.flat().forEach(material => material.dispose());
    waterPiles.forEach(mesh => mesh.dispose());
    waterMaterials.forEach(material => material.dispose());
  }
  function pick(event) {
    const rect = host.getBoundingClientRect();
    picker.setFromCamera(new Vector2((event.clientX-rect.left)/rect.width*2-1, 1-(event.clientY-rect.top)/rect.height*2),camera);
    const hit = picker.intersectObjects(renderMeshes, false).find(({ object, point }) =>
      !object.material[0].clippingPlanes || object.material[0].clippingPlanes[0].distanceToPoint(point) >= -0.000001);
    return hit && { id: owners.get(hit.object)[hit.instanceId], component: hit.object.userData.component };

  }
  return {
    show, dispose, pick,
    inspect(part) { inspection = part; animate(); },
    setFormation(mode, immediate = false) {
      layoutTarget = Number(mode === 'tower');
      if (immediate) layout = layoutTarget;
      if (!interacted) framing = focused ? 'focus' : 'fit';
      animate();
    },
    setVisible(value) {
      if (visible === value) return;
      visible = value;
      if (value) {
        host.prepend(canvas);
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.removeAttribute('aria-hidden');
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', 'Glacier formations in 3D. Drag to orbit, scroll to zoom, or use arrow keys to pan.');
        resize();
      } else {
        controls.enabled = false;
        cancelAnimationFrame(frame);
        frame = undefined;
      }
    },
    enter(pose, active) {
      const previousPose = narrative;
      narrative = pose;
      controls.enabled = active;
      canvas.style.touchAction = active ? 'none' : 'pan-y';
      if (previousPose && active) {
        for (const pile of piles.values()) pile.progress = Array(pile.target).fill(1);
        framing = 'reset';
      }
      if (narrative) draw(0);
      animate();
    },
    setMode(value) {
      mode = value;
      focused = false;
      reframe('reset');
    },
    focus(id) {
      selected = id;
      focused = Boolean(id);
      reframe(id ? 'focus' : 'reset');
    },
    reset() {
      focused = false;
      reframe('reset');
    },
  };
}

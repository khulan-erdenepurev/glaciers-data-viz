import {
  Color, Raycaster, Vector2, BoxGeometry, BufferGeometry, DoubleSide, Group, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial,
  Object3D, OrthographicCamera, Path, Plane, PlaneGeometry, Quaternion, Scene, Shape, ShapeGeometry, Vector3,
} from 'three';
import { framingEnvelope } from './camera-framing.js';
import { createPileSlots, createTowerSlots, interpolateSlot, advanceLayout, pileIsSettled, retargetPile } from './cube-layout.js';
import { mapCubePose, mapCubeSize, mapSlotIndex } from './geographic-explorer-data.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { handoffProgress, revealBetween } from './narrative-handoff.js';
import { cubeFaceMaterials, createSeasonMaterials } from './season-materials.js';

const mapView = new Vector3(0.5, 7, 10).normalize();
const rowView = new Vector3(0, 1.7, 10).normalize();
const cameraDistance = 64;
const rowSpacing = 3.5;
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

export function createGeographicExplorerScene(host, data, drawLabels, renderer) {
  const canvas = renderer.domElement;
  const scene = new Scene();
  const boundary = addBoundary(scene, data.polygons);
  const rowHalfWidth = rowSpacing * (data.glacierCount - 1) / 2 + 2.3;
  const rowSurface = new PlaneGeometry(rowHalfWidth * 2, 4.8).rotateX(-Math.PI / 2);
  const rowMaterial = new MeshBasicMaterial({
    color: '#87b6c8', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide,
  });
  const rowPlane = new Mesh(rowSurface, rowMaterial);
  scene.add(rowPlane);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 240);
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
  const mountainBounds = framingEnvelope(slots, slots.length, mapCubeSize);
  const towerBounds = framingEnvelope(towerSlots, towerSlots.length, mapCubeSize);
  let layout = 0, layoutTarget = 0;
  const stackBounds = { ...mountainBounds };
  const boundaryPoints = data.polygons.flat(2);
  const boundaryRadius = Math.max(...boundaryPoints.map(({ x, z }) => Math.hypot(x, z)));
  const mapRight = new Vector3(mapView.z, 0, -mapView.x).normalize();
  const mapUp = new Vector3().crossVectors(mapView, mapRight);
  const mapHalfWidth = Math.max(...boundaryPoints.map(point => Math.abs(mapRight.dot(point))));
  const mapHalfDepth = Math.max(...boundaryPoints.map(point => Math.abs(mapUp.dot(point))));
  const planes = [new Plane(new Vector3(0, 1, 0), 0), new Plane(new Vector3(0, -1, 0), 0)];
  const materials = createSeasonMaterials();
  const meshes = materials.map(faces => planes.map(plane => {
    const clipped = faces.map(face => {
      const material = face.clone();
      material.clippingPlanes = [plane];
      return material;
    });
    const mesh = new InstancedMesh(geometry, clipped, slots.length * data.glacierCount);
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }));
  const annualMaterials = cubeFaceMaterials();
  const annualPiles = [0, 1].map(() => {
    const pile = new InstancedMesh(geometry, annualMaterials, data.storyCapacity);
    pile.count = 0;
    pile.frustumCulled = false;
    scene.add(pile);
    return pile;
  });
  const storySlots = createPileSlots(data.storyCapacity);
  const storyTowerSlots = createTowerSlots(data.storyCapacity);
  const arrival = new Vector3();
  let handoff;
  const piles = new Map();
  let formations = [];
  let selected = null;
  let mode = 'map', mixture = 0, framing = 'reset';
  let halfHeight = 1;
  const centers = new Map();
  const direction = new Vector3(), desiredTarget = new Vector3(), oldTarget = new Vector3();
  const turn = new Quaternion(), easedTurn = new Quaternion();
  const tint = new Color(), picker = new Raycaster();
  const owners = new Map(meshes.flat().map(mesh => [mesh, []]));
  let width = 0, height = 0;
  let frame, previous;
  let visible = false;

  function overviewZoom(view, aspect) {
    if (view === 'comparison') {
      return halfHeight / Math.max(rowHalfWidth / (aspect * 0.9), (stackBounds.top + 1.5) / 0.82);
    }
    const fraction = width < 620 ? 0.9 : 0.75;
    return halfHeight / Math.max(mapHalfWidth / (aspect * fraction), mapHalfDepth / 0.67);
  }

  function frameCamera(blend) {
    if (!framing) return false;
    const aspect = width / height;
    const focus = framing === 'focus' && centers.get(selected);
    desiredTarget.copy(focus || origin);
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
    stackBounds.radius = mountainBounds.radius + (towerBounds.radius - mountainBounds.radius) * layout;
    stackBounds.top = mountainBounds.top + (towerBounds.top - mountainBounds.top) * layout;
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 125);
    const goal = Number(mode === 'comparison');
    mixture = handoff ? 0 : mixture + (goal - mixture) * blend;
    if (Math.abs(goal - mixture) < 0.001) mixture = goal;
    const progress = mixture ** 2 * (3 - 2 * mixture);
    const passage = handoff && handoffProgress(handoff.progress);
    boundary.fade(passage ? passage.boundary : 1 - progress);
    rowMaterial.opacity = progress * 0.28;
    rowPlane.visible = progress > 0;

    formations.forEach(({ id, position }, index) => {
      const center = centers.get(id) ?? new Vector3();
      const rowX = (index - (data.glacierCount - 1) / 2) * rowSpacing;
      center.set(position.x + (rowX - position.x) * progress, 0, position.z * (1 - progress));
      if (passage && id === handoff.id) {
        arrival.copy(handoff.right).multiplyScalar(handoff.separation * handoff.unitScale);
        center.lerpVectors(arrival, center, passage.travel);
      }
      centers.set(id, center);
    });
    let moving = false;
    annualPiles.forEach(pile => { pile.count = 0; });
    if (passage) {
      const { center, direction: fromDirection, unitScale, edge, piles, separation } = handoff;
      const aspect = width / height;
      direction.copy(fromDirection).lerp(mapView, passage.travel).normalize();
      controls.target.copy(center).multiplyScalar(unitScale * (1 - passage.travel));
      camera.position.copy(direction).multiplyScalar(cameraDistance).add(controls.target);
      camera.lookAt(controls.target);
      const entryHeight = handoff.halfHeight * unitScale;
      const mapHeight = halfHeight / overviewZoom('map', aspect);
      camera.zoom = halfHeight / (entryHeight + (mapHeight - entryHeight) * passage.zoom);
      camera.updateProjectionMatrix();

      annualPiles.forEach((mesh, group) => {
        const amountVisible = group === 0 ? passage.city : passage.annual;
        const values = piles[group] ?? [];
        const center = group === 0
          ? arrival.copy(handoff.right).multiplyScalar((-separation - (1 - passage.city) * handoff.halfHeight * 1.2) * unitScale)
          : centers.get(handoff.id);
        for (let index = 0; index < Math.ceil(values.length * amountVisible); index++) {
          const amount = values[index];
          if (!amount) continue;
          const slot = interpolateSlot(storySlots[index],storyTowerSlots[index],handoff.layout ?? 0);
          const size = edge * unitScale;
          const liftScale = Math.min(edge / 0.26, handoff.halfHeight * 0.22);
          const lift = (1 - amount) ** 2 * (0.85 + (index % 7) * 0.12) * liftScale * unitScale;
          transform.position.set(slot.x * size * 1.045 + center.x, slot.y * size * 1.045 + size / 2 + lift, slot.z * size * 1.045 + center.z);
          transform.scale.setScalar(size);
          transform.updateMatrix();
          mesh.setMatrixAt(mesh.count++, transform.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      });
    } else {
      moving = frameCamera(blend);
      moving = controls.update() || moving || mixture !== goal || layout !== layoutTarget;
    }
    camera.updateMatrixWorld();

    meshes.flat().forEach(mesh => { mesh.count = 0; });
    const tops = new Map();
    for (const [key, pile] of piles) {
      const { glacier, season, sign, target } = pile;
      if (!passage) pile.progress = reducedMotion.matches ? Array(target).fill(1)
        : pileIsSettled(pile.progress, target) ? pile.progress : retargetPile(pile.progress, target, elapsed);
      if (!passage && !pile.progress.length) {
        piles.delete(key);
        continue;
      }
      moving ||= !passage && !pileIsSettled(pile.progress, target);
      const mesh = meshes[season][Number(sign < 0)];
      // The outgoing annual loss pile sits above zero during the handoff.
      // Fill the negative seasonal side first and clear the annual pile before
      // introducing any positive seasonal volume at that location.
      let reveal = 1;
      if (passage) reveal = glacier.id !== handoff.id ? passage.neighbours
        : sign < 0 ? passage.seasonal : revealBetween(handoff.progress, 0.72, 0.94);
      const values = passage ? Array(target).fill(reveal) : pile.progress;
      values.forEach((amount, index) => {
        if (amount <= 0) return;
        const { slotIndex, fraction } = pile.cells[index];
        const slot = interpolateSlot(slots[slotIndex], towerSlots[slotIndex], layout);
        const { x, y, z, size } = mapCubePose(slot, sign, amount, fraction);
        const center = centers.get(glacier.id);
        transform.position.set(center.x + x, y, center.z + z);
        transform.scale.setScalar(size);
        transform.updateMatrix();
        owners.get(mesh)[mesh.count] = glacier.id;
        tint.set(focused && selected !== glacier.id ? "#a6b6c2" : "#ffffff");
        mesh.setColorAt(mesh.count,tint);
        mesh.setMatrixAt(mesh.count++, transform.matrix);
        if (sign > 0) tops.set(glacier.id, Math.max(tops.get(glacier.id) ?? 0, y + size / 2));
      });
    }
    meshes.flat().forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.boundingSphere = null; });
    renderer.domElement.dataset.activeCubes = String(meshes.flat().reduce((sum, mesh) => sum + mesh.count, 0));
    canvas.dataset.azimuth = controls.getAzimuthalAngle().toFixed(4);
    canvas.dataset.elevation = (Math.PI / 2 - controls.getPolarAngle()).toFixed(4);
    canvas.dataset.zoom = camera.zoom.toFixed(4);
    canvas.dataset.cameraTarget = controls.target.toArray().map(value => value.toFixed(3)).join(',');
    canvas.dataset.comparisonProgress = progress.toFixed(4);
    canvas.dataset.formationProgress = layout.toFixed(4);
    canvas.dataset.handoff = handoff?.progress.toFixed(3) ?? '';
    renderer.localClippingEnabled = true;
    renderer.render(scene, camera);
    drawLabels(formations.map(({ id }) => {
      projected.copy(centers.get(id));
      const annualHeight = passage && id === handoff.id ? 3 * handoff.edge * handoff.unitScale * passage.annual : 0;
      projected.y = Math.max(tops.get(id) ?? 0, annualHeight);
      projected.project(camera);
      return { id, x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2 };
    }), width, height, progress, handoff);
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
      glacier.seasons.forEach((encoding, season) => {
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
    halfHeight = Math.max(boundaryRadius, rowHalfWidth) / Math.min(1, aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    if (!interacted && !handoff) framing = focused ? 'focus' : 'reset';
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
    rowSurface.dispose();
    rowMaterial.dispose();
    geometry.dispose();
    for (const mesh of meshes.flat()) {
      mesh.material.forEach(material => material.dispose());
      mesh.dispose();
    }
    materials.flat().forEach(material => material.dispose());
    annualPiles.forEach(mesh => mesh.dispose());
    annualMaterials.forEach(material => material.dispose());
  }
  function pick(event) {
    const rect = host.getBoundingClientRect();
    picker.setFromCamera(new Vector2((event.clientX-rect.left)/rect.width*2-1, 1-(event.clientY-rect.top)/rect.height*2),camera);
    const hit = picker.intersectObjects(meshes.flat(), false).find(({ object, point }) =>
      object.material[0].clippingPlanes[0].distanceToPoint(point) >= -0.000001);
    return hit && owners.get(hit.object)[hit.instanceId];
  }
  return {
    show, dispose, pick,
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
    enter(progress, source, active) {
      const wasGuided = Boolean(handoff);
      handoff = source && !active ? { ...source, progress, unitScale: mapCubeSize / source.edge } : undefined;
      controls.enabled = active;
      canvas.style.touchAction = active ? 'none' : 'pan-y';
      if ((wasGuided || source) && active) {
        for (const pile of piles.values()) pile.progress = Array(pile.target).fill(1);
        framing = 'reset';
        // Snap only the final subpixel difference before handing over to the controls.
        draw(1e6);
      } else if (handoff) {
        draw(0);
      } else {
        animate();
      }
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

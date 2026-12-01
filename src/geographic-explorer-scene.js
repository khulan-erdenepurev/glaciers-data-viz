import {
  Color, Raycaster, Vector2, BoxGeometry, BufferGeometry, DoubleSide, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial,
  Object3D, OrthographicCamera, Path, Plane, Scene, Shape, ShapeGeometry, Vector3, WebGLRenderer,
} from 'three';
import { framingEnvelope } from './camera-framing.js';
import { createPileSlots, pileIsSettled, retargetPile } from './cube-layout.js';
import { mapCubePose, mapCubeSize, mapSlotIndex } from './geographic-explorer-data.js';
import { orbitView } from './orbit.js';
import { createSeasonMaterials } from './season-materials.js';

const mapView = new Vector3(2.4, 6.5, 10).normalize();
const waterColors = ['#477c9b', '#356783', '#8bb4cb', '#264e68', '#558aa9', '#558aa9'];

function addBoundary(scene, polygons) {
  const outline = new LineBasicMaterial({ color: '#708a8f' });
  // The reference plane tints cubes beneath it, without writing to their depth buffer.
  const surface = new MeshBasicMaterial({
    color: '#8ba2a5', transparent: true, opacity: 0.38, depthWrite: false, side: DoubleSide,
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
      scene.add(new LineLoop(line, outline));
    }
    const fill = new ShapeGeometry(shape).rotateX(Math.PI / 2);
    geometries.push(fill);
    scene.add(new Mesh(fill, surface));
  }
  return () => {
    geometries.forEach(geometry => geometry.dispose());
    outline.dispose();
    surface.dispose();
  };
}

export function createGeographicExplorerScene(host, data, orbit, drawLabels) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.prepend(renderer.domElement);
  const scene = new Scene();
  const removeBoundary = addBoundary(scene, data.polygons);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const geometry = new BoxGeometry();
  const transform = new Object3D();
  const projected = new Vector3();
  const slots = createPileSlots(data.slotCapacity);
  const stackBounds = framingEnvelope(slots, slots.length, mapCubeSize);
  const boundaryRadius = Math.max(...data.polygons.flat(2).map(({ x, z }) => Math.hypot(x, z)));
  const planes = [new Plane(new Vector3(0, 1, 0), 0), new Plane(new Vector3(0, -1, 0), 0)];
  const materials = createSeasonMaterials(waterColors);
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
  const piles = new Map();
  let formations = [];
  let selected = null, zoom = 1, entrance = 1, entryId;
  const target = new Vector3(), desiredTarget = new Vector3();
  const tint = new Color(), picker = new Raycaster();
  const owners = new Map(meshes.flat().map(mesh => [mesh, []]));
  let width = 0, height = 0;
  let frame, previous;

  function draw(elapsed) {
    if (!width || !height) return false;
    const { direction, up } = orbitView(mapView, orbit.angle);
    const depthScale = Math.hypot(up.x, up.z);
    const glacierRadius = Math.max(0, ...formations.map(({ position }) => Math.hypot(position.x, position.z)));
    const pileRadius = glacierRadius + stackBounds.radius;
    const horizontal = Math.max(boundaryRadius, pileRadius);
    const vertical = Math.max(boundaryRadius * depthScale, pileRadius * depthScale + stackBounds.top * up.y);
    const aspect = width / height;
    const halfHeight = Math.max(horizontal / (aspect * 0.93), vertical / 0.92);
    const focused = formations.find(item => item.id === selected);
    const entryGlacier = formations.find(item => item.id === entryId);
    const goalZoom = (focused ? 3.1 : 1) + 1.6 * (1 - entrance);
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 160);
    desiredTarget.set(0,0,0);
    if (focused) desiredTarget.copy(focused.position);
    else if (entryGlacier) desiredTarget.copy(entryGlacier.position).multiplyScalar(1-entrance);
    target.lerp(desiredTarget, blend);
    zoom += (goalZoom - zoom) * blend;
    camera.zoom = zoom;
    camera.position.copy(direction).multiplyScalar(60).add(target);
    camera.lookAt(target);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    meshes.flat().forEach(mesh => { mesh.count = 0; });
    const tops = new Map();
    let moving = Math.abs(zoom-goalZoom) > .0003 || target.distanceTo(desiredTarget) > .001;
    for (const [key, pile] of piles) {
      const { glacier, season, sign, target } = pile;
      pile.progress = reducedMotion.matches ? Array(target).fill(1)
        : pileIsSettled(pile.progress, target) ? pile.progress : retargetPile(pile.progress, target, elapsed);
      if (!pile.progress.length) {
        piles.delete(key);
        continue;
      }
      moving ||= !pileIsSettled(pile.progress, target);
      const mesh = meshes[season][Number(sign < 0)];
      pile.progress.forEach((amount, index) => {
        if (amount <= 0) return;
        const { slot, fraction } = pile.cells[index];
        const { x, y, z, size } = mapCubePose(slot, sign, amount, fraction);
        transform.position.set(glacier.position.x + x, y, glacier.position.z + z);
        transform.scale.setScalar(size);
        transform.updateMatrix();
        owners.get(mesh)[mesh.count] = glacier.id;
        tint.setScalar(selected && selected !== glacier.id ? 1.55 : 1);
        mesh.setColorAt(mesh.count,tint);
        mesh.setMatrixAt(mesh.count++, transform.matrix);
        if (sign > 0) tops.set(glacier.id, Math.max(tops.get(glacier.id) ?? 0, y + size / 2));
      });
    }
    meshes.flat().forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.boundingSphere = null; });
    renderer.domElement.dataset.activeCubes = String(meshes.flat().reduce((sum, mesh) => sum + mesh.count, 0));
    renderer.domElement.dataset.orbitAngle = String(orbit.angle);
    renderer.render(scene, camera);
    drawLabels(formations.map(({ id, position }) => {
      projected.set(position.x, tops.get(id) ?? 0, position.z).project(camera);
      return { id, x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2 };
    }), width, height);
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
          pile.cells[index] = { slot: slots[mapSlotIndex(encoding, index)], fraction: index < count ? 1 : fraction };
        }
        piles.set(key, pile);
      });
    }
    animate();
  }

  const observer = new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    renderer.setSize(width, height, false);
    animate();
  });
  observer.observe(host);
  const unsubscribe = orbit.subscribe(animate);

  function dispose() {
    observer.disconnect();
    unsubscribe();
    cancelAnimationFrame(frame);
    removeBoundary();
    geometry.dispose();
    for (const mesh of meshes.flat()) {
      mesh.material.forEach(material => material.dispose());
      mesh.dispose();
    }
    materials.flat().forEach(material => material.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }
  function pick(event) {
    const rect = host.getBoundingClientRect();
    picker.setFromCamera(new Vector2((event.clientX-rect.left)/rect.width*2-1, 1-(event.clientY-rect.top)/rect.height*2),camera);
    const hit = picker.intersectObjects(meshes.flat(),false)[0];
    return hit && owners.get(hit.object)[hit.instanceId];
  }
  return { show, dispose, pick, enter(progress,id) {
    entrance = progress;
    entryId = id;
    animate();
  }, focus(id) { selected = id; animate(); } };
}

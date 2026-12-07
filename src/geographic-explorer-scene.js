import { addCellDatum, addCubeGrid, addPartialOutlines } from './grid-render.js';
import { gridCubePose, gridMultiple } from './cube-grid.js';
import { seasonalSlot, supportedCapSlots } from './glacier-formation.js';
import { projectAnchor } from './inspection-leader.js';
import { revealBetween } from './narrative-handoff.js';
import {
  Box3, Color, Raycaster, Matrix4, BoxGeometry, BufferGeometry, DoubleSide, Group, InstancedMesh, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial,
  Object3D, OrthographicCamera, Path, Plane, Quaternion, Scene, Shape, ShapeGeometry, Vector3,
} from 'three';
import { boundsZoom, framingEnvelope, residentCameraDistance, residentCameraHalfHeight, storyWaterRegion, viewDirection } from './camera-framing.js';
import { createPileSlots, createTowerSlots, interpolateSlot, advanceLayout, measureCubes, pileIsSettled, retargetPile } from './cube-layout.js';
import { defaultExplorerArrangement, mapCubePose, mapCubeSize, mapSlotIndex, mapVolumePerCube } from './geographic-explorer-data.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cubeFaceMaterials, createSeasonMaterials, stockFaces, waterFaces } from './season-materials.js';

const mapView = new Vector3(0.5, 7, 10).normalize();
const rowView = new Vector3(.08, 1.25, 10).normalize();
const cameraDistance = residentCameraDistance;

const revealGlaciers = progress => Math.min(1, progress * 2);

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

export function createGeographicExplorerScene(host, data, drawLabels, renderer, drawInspection, interaction) {
  const canvas = renderer.domElement;
  const scene = new Scene();
  const mapFactor = data.mapMagnification * 2.1;
  const polygons = data.polygons.map(polygon => polygon.map(ring => ring.map(({ x, z }) =>
    ({ x: x * mapFactor, y: 0, z: z * mapFactor }))));
  const boundary = addBoundary(scene, polygons);
  const seasonalHalfWidth = 16;
  const residentGrid = addCubeGrid(scene, 21, 19, true);
  const residentDatum = addCellDatum(scene, mapCubeSize, waterFaces[2]);
  const cityGrid = addCubeGrid(scene, 35, 31, true);
  const countryGrid = addCubeGrid(scene, 83, 73, true);
  const stockGrid = addCubeGrid(scene, 449, 79, true);
  const mapGrids = Array.from({ length: data.glacierCount }, () => addCubeGrid(scene, 67, 67, true));
  const outlines = addPartialOutlines(scene);
  // The orbit keeps a fixed distance and zooms through the projection.
  // Bracket the exhibit to retain depth precision between adjacent cube faces.
  const camera = new OrthographicCamera(-1, 1, 1, -1, cameraDistance / 4, cameraDistance * 2);
  const displayCamera = new OrthographicCamera();
  const perspective = new Matrix4();
  const sideDirection = new Vector3(0, 0, 1);
  const rayStart = new Vector3(), rayEnd = new Vector3();
  let side = 0, sideRequested = false;
  const sideActive = () => sideRequested && (!narrative || narrative.frame === 'comparison');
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
  const stockTower = createTowerSlots(data.stockCapacity);
  const stockMountainBounds = framingEnvelope(stockSlots, stockSlots.length, mapCubeSize);
  const stockTowerBounds = framingEnvelope(stockTower, stockTower.length, mapCubeSize);
  const mountainBounds = framingEnvelope(slots, slots.length, mapCubeSize);
  const towerBounds = framingEnvelope(towerSlots, towerSlots.length, mapCubeSize);
  let layout = 0, layoutTarget = 0;
  const stackBounds = { ...mountainBounds };
  const boundaryPoints = polygons.flat(2);
  const boundaryRadius = Math.max(...boundaryPoints.map(({ x, z }) => Math.hypot(x, z)));
  controls.maxTargetRadius = Math.max(42, boundaryRadius);
  const mapBounds = new Box3().setFromPoints(boundaryPoints);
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
  const waterGlow = { value: 0 };
  const waterMaterials = cubeFaceMaterials(waterFaces, waterGlow);
  const waterSlots = createPileSlots(data.waterCapacity);
  const waterTower = createTowerSlots(data.waterCapacity);
  const waterMesh = new InstancedMesh(geometry, waterMaterials, data.waterCapacity);
  waterMesh.count = 0;
  waterMesh.frustumCulled = false;
  scene.add(waterMesh);
  const zurichMesh = new InstancedMesh(geometry, cubeFaceMaterials(waterFaces), data.zurich.slots);
  zurichMesh.count = 0;
  zurichMesh.frustumCulled = false;
  scene.add(zurichMesh);
  const waterCenter = new Vector3(), zurichCenter = new Vector3();
  let narrative = null;
  const piles = new Map();
  let formations = [];
  let selected = null, storyAnchor = null;
  let mode = defaultExplorerArrangement, mixture = Number(defaultExplorerArrangement === 'comparison'), framing = 'reset';
  let inspection = null, spotlight = null, spacing = 1, storyFocusMix = 0;
  let showIceStock = true, support = 1;
  const rowWidth = () => spacing * data.glacierCount / 2 + stackBounds.radius + mapCubeSize;
  const waterCounts = [1, data.zurich.slots, data.swiss.slots];
  const waterBounds = waterCounts.map(count => framingEnvelope(waterSlots, count, mapCubeSize));
  const towerWaterBounds = waterCounts.map(count => framingEnvelope(waterTower, count, mapCubeSize));
  let halfHeight = 1;
  const centers = new Map();
  const envelopes = new Map();
  const fitBounds = new Box3(), placedBounds = new Box3();
  const centerScratch = new Vector3(), fitDirection = new Vector3();
  const pickAnchors = [];
  let waterX = 0;
  const direction = new Vector3(), desiredTarget = new Vector3(), oldTarget = new Vector3();
  const turn = new Quaternion(), easedTurn = new Quaternion();
  const tint = new Color(), picker = new Raycaster();
  const owners = new Map(renderMeshes.map(mesh => [mesh, []]));
  let width = 0, height = 0;
  let frame, previous, ambient;
  let visible = false, timelineHeight = 0, workspaceTop = 0;

  // Reserve space for the interface without reducing the canvas itself.
  function workspaceViewport() {
    const compact = width > 820 ? 100 : 128;
    const height = narrative ? compact : timelineHeight || compact;
    const top = narrative ? 0 : workspaceTop;
    return width > 820
      ? { right: 245, top: Math.max(105, top), bottom: height - 5 }
      : { right: 22, top: Math.max(150, top), bottom: height + 58 };
  }

  function overviewZoom(view, aspect, workspace = 1) {
    const { right, top, bottom } = workspaceViewport();
    const horizontal = 1 - workspace * right / width;
    const vertical = Math.max(.44, 1 - workspace * (top + bottom) / height);
    if (view === 'comparison') {
      const margin = width <= 820 ? .89 : .96;
      return halfHeight / Math.max((rowWidth() + (narrative ? 0 : spacing / 2)) / (aspect * horizontal * margin), (stackBounds.top * .61 + 1.05) / vertical);
    }
    return halfHeight / Math.max(mapHalfWidth / (aspect * horizontal * .78), (mapHalfDepth + stackBounds.top / 2) / vertical);
  }

  function projectViewport(workspace, storyOffset, offsetMix) {
    const { right, top, bottom } = workspaceViewport();
    const halfWidth = halfHeight * width / height;
    const x = workspace * halfWidth * right / (width * camera.zoom) -
      (storyOffset ? (2 * storyOffset.x + storyOffset.width - width) / width * halfWidth / camera.zoom * offsetMix : 0);
    const y = workspace * halfHeight * (top - bottom) / (height * camera.zoom) +
      (storyOffset ? (2 * storyOffset.y + storyOffset.height - height) / height * halfHeight / camera.zoom * offsetMix : 0);
    camera.left = -halfWidth + x;
    camera.right = halfWidth + x;
    camera.top = halfHeight + y;
    camera.bottom = -halfHeight + y;
    camera.updateProjectionMatrix();
  }

  function formationBounds(id) {
    const center = centers.get(id);
    const bounds = envelopes.get(id);
    if (bounds && !bounds.isEmpty()) return placedBounds.copy(bounds).translate(center);
    return placedBounds.setFromCenterAndSize(center, centerScratch.setScalar(mapCubeSize));
  }

  function cameraBounds(view, id) {
    if (id && centers.has(id)) return fitBounds.copy(formationBounds(id));
    fitBounds.makeEmpty();
    if (view === 'map') fitBounds.copy(mapBounds);
    for (const { id } of formations) fitBounds.union(formationBounds(id));
    if (view === 'comparison' || data.zurich.slots) {
      const reference = view === 'comparison' ? 2 : 1;
      const { radius, top } = layout < .5 ? waterBounds[reference] : towerWaterBounds[reference];
      const x = view === 'comparison' ? waterX : data.zurich.position.x * mapFactor;
      const z = view === 'comparison' ? 0 : data.zurich.position.z * mapFactor;
      placedBounds.min.set(x - radius, 0, z - radius);
      placedBounds.max.set(x + radius, top, z + radius);
      fitBounds.union(placedBounds);
    }
    return fitBounds;
  }

  function fittedZoom(bounds, target, orientation, storyFocus = false) {
    const { right, top, bottom } = workspaceViewport();
    fitDirection.copy(sideRequested ? sideDirection : orientation);
    const viewport = {
      width: Math.max(.36, 1 - (storyFocus ? Math.min(width * .32, 305) : right) / width) * .90,
      height: Math.max(.32, 1 - (storyFocus ? 160 : top + bottom) / height) * .88,
    };
    return Math.min(controls.maxZoom, boundsZoom(bounds, target, fitDirection, halfHeight,
      width / height, viewport, sideRequested ? Infinity : cameraDistance));
  }

  function frameCamera(blend) {
    if (!framing) return false;
    const focus = framing === 'focus' && centers.has(selected);
    const bounds = cameraBounds(mode, focus ? selected : null);
    bounds.getCenter(desiredTarget);
    const goalDirection = mode === 'comparison' ? rowView : mapView;
    direction.copy(camera.position).sub(controls.target).normalize();
    const turnCamera = framing === 'reset';
    const goalZoom = fittedZoom(bounds, desiredTarget, turnCamera ? goalDirection : direction);
    oldTarget.copy(controls.target);
    controls.target.lerp(desiredTarget, blend);
    camera.position.add(controls.target).sub(oldTarget);

    camera.zoom += (goalZoom - camera.zoom) * blend;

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

  function updateDisplayCamera() {
    displayCamera.copy(camera);
    direction.copy(camera.position).sub(controls.target);
    const distance = direction.length();
    direction.normalize();
    if (side > 0) {
      turn.setFromUnitVectors(direction, sideDirection);
      direction.applyQuaternion(easedTurn.identity().slerp(turn, side));
      displayCamera.position.copy(direction).multiplyScalar(distance).add(controls.target);
      displayCamera.lookAt(controls.target);
    }
    displayCamera.updateMatrixWorld();
    // Match the apparent scale at the orbit target. Blend clip-space projections
    // continuously, ending on a true orthographic projection in the side view.
    const ortho = camera.projectionMatrix.elements;
    const scale = camera.near / distance;
    const halfX = (camera.right - camera.left) / (2 * camera.zoom);
    const halfY = (camera.top - camera.bottom) / (2 * camera.zoom);
    const x = (camera.right + camera.left) / 2, y = (camera.top + camera.bottom) / 2;
    perspective.makePerspective((x - halfX) * scale, (x + halfX) * scale,
      (y + halfY) * scale, (y - halfY) * scale, camera.near, camera.far);
    const target = displayCamera.projectionMatrix.elements;
    for (let i = 0; i < target.length; i++) target[i] = ortho[i] * side + perspective.elements[i] / distance * (1 - side);
    displayCamera.projectionMatrixInverse.copy(displayCamera.projectionMatrix).invert();
  }

  function draw(elapsed) {
    if (!width || !height) return false;
    layout = advanceLayout(layout, layoutTarget, elapsed, reducedMotion.matches);
    support = advanceLayout(support, Number(showIceStock), elapsed, reducedMotion.matches);
    side = advanceLayout(side, Number(sideActive()), elapsed, reducedMotion.matches);
    stackBounds.radius = Math.max(mountainBounds.radius, stockMountainBounds.radius)
      + (Math.max(towerBounds.radius, stockTowerBounds.radius) - Math.max(mountainBounds.radius, stockMountainBounds.radius)) * layout;
    stackBounds.top = stockMountainBounds.top + mountainBounds.top
      + (stockTowerBounds.top + towerBounds.top - stockMountainBounds.top - mountainBounds.top) * layout;
    const clearance = Math.max(mapCubeSize * 2, stackBounds.top * .21 * layout);
    spacing = Math.ceil((stackBounds.radius * 2 + clearance) / (2 * mapCubeSize)) * 2 * mapCubeSize;
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 125);
    const goal = narrative ? 1 : Number(mode === 'comparison');
    mixture += (goal - mixture) * blend;
    if (Math.abs(goal - mixture) < .001 || narrative) mixture = goal;
    const progress = mixture ** 2 * (3 - 2 * mixture);
    const stockProgress = narrative?.stock ?? 1;
    const seasonalProgress = narrative?.seasonal ?? 1;
    const glaciersVisible = stockProgress > 0 || seasonalProgress > 0;
    boundary.fade(glaciersVisible ? 1 - progress : 0);
    const rowAlpha = narrative ? narrative.frame === 'comparison' ? revealGlaciers(narrative.fit) : 0 : 1;
    stockGrid.place(mapCubeSize, layout, glaciersVisible ? progress * rowAlpha * .27 : 0);
    const country = narrative?.frame === 'switzerland' ? narrative.fit : narrative?.frame === 'comparison' ? 1 : 0;
    const resident = narrative?.frame === 'individual' ? 1 : narrative?.frame === 'city' ? 1 - narrative.fit : 0;
    residentGrid.place(mapCubeSize, layout, resident);
    cityGrid.place(mapCubeSize, layout, narrative ? (1 - country) * (1 - resident) * .67 : 0);
    countryGrid.place(mapCubeSize, layout, narrative ? country * (1 - rowAlpha) * .56 : 0);
    outlines.reset();
    outlines.color(narrative?.frame === 'individual' ? waterFaces[2] : '#8cc9f1');

    const cityX = waterX = -spacing * data.glacierCount / 2;
    const rowShift = spacing / 2;
    formations.forEach(({ id, position }, index) => {
      const center = centers.get(id) ?? new Vector3();
      const rowX = (index - (data.glacierCount - 1) / 2) * spacing + rowShift;
      center.set(position.x * mapFactor * (1 - progress) + rowX * progress, 0, position.z * mapFactor * (1 - progress));
      centers.set(id, center);
      mapGrids[index].place(mapCubeSize, layout, glaciersVisible ? (1 - progress) * .38 : 0, center.x, center.z);
    });
    const storyRegion = narrative ? storyWaterRegion(width, height) : null;
    const storyFocus = narrative?.frame === 'comparison' && selected && narrative.fit > .65;
    storyFocusMix = advanceLayout(storyFocusMix, Number(Boolean(storyFocus)), elapsed, reducedMotion.matches);
    const frameMix = narrative?.frame === 'comparison' ? narrative.fit : 0;
    let moving = false;
    waterMesh.count = zurichMesh.count = 0;
    const waterVolume = narrative ? narrative.water : data.swiss.volume;
    const cityVisible = narrative ? 1 : Math.min(1, progress * 2);
    const residentFill = narrative?.frame === 'individual' ? revealBetween(narrative.fill, 0, .3) : 1;
    residentDatum.fade(1 - residentFill);
    if (narrative) {
      const { frame, fit } = narrative;
      const aspect = storyRegion.width / storyRegion.height;
      const bounds = waterBounds.map(({ radius, top }, index) => ({
        radius: radius + (towerWaterBounds[index].radius - radius) * layout,
        top: top + (towerWaterBounds[index].top - top) * layout,
      }));
      const waterFits = bounds.map(({ radius, top }) => Math.max((radius + .46) / aspect, top * .78 + .56));
      waterFits[0] = residentCameraHalfHeight(mapCubeSize, aspect);
      const comparisonFit = halfHeight / overviewZoom('comparison', width / height);
      const comparing = frame === 'comparison';
      const [from, to] = (frame === 'individual' || frame === 'city') ? [waterFits[0], waterFits[1]]
        : frame === 'switzerland' ? [waterFits[1], waterFits[2]] : [waterFits[2], comparisonFit];
      const frameY = bounds.map(({ top }) => top * .29);
      frameY[0] = mapCubeSize / 2;
      const [startY, endY] = (frame === 'individual' || frame === 'city') ? [frameY[0], frameY[1]] :
        frame === 'switzerland' ? [frameY[1], frameY[2]] : [frameY[2], stackBounds.top * .33 * support];
      controls.target.set(0, startY + (endY - startY) * fit, 0);
      direction.copy(viewDirection);
      if (comparing) direction.lerp(rowView, fit).normalize();
      camera.position.copy(direction).multiplyScalar(cameraDistance).add(controls.target);
      camera.lookAt(controls.target);
      const viewportScale = height / storyRegion.height;
      const half = from * viewportScale * (to / (from * viewportScale)) ** fit;
      let viewHalf = comparing ? half : from * (to / from) ** fit;
      camera.zoom = halfHeight / (comparing ? half : viewHalf * viewportScale);
      if (comparing && sideRequested && storyFocusMix === 0) {
        const bounds = cameraBounds('comparison', null);
        bounds.getCenter(desiredTarget);
        const sideFit = revealBetween(fit, .45, 1);
        const zoom = fittedZoom(bounds, desiredTarget, direction, true);
        controls.target.lerp(desiredTarget, sideFit);
        camera.zoom *= (zoom / camera.zoom) ** sideFit;
        camera.position.copy(direction).multiplyScalar(cameraDistance).add(controls.target);
        camera.lookAt(controls.target);
      }
      if (storyFocusMix > 0 && storyAnchor && centers.has(storyAnchor)) {
        const bounds = cameraBounds('comparison', storyAnchor);
        bounds.getCenter(desiredTarget);
        controls.target.lerp(desiredTarget, storyFocusMix);
        const focusZoom = fittedZoom(bounds, desiredTarget, direction, true);
        camera.zoom *= (focusZoom / camera.zoom) ** storyFocusMix;
        viewHalf = halfHeight / camera.zoom;
        camera.position.copy(direction).multiplyScalar(cameraDistance).add(controls.target);
        camera.lookAt(controls.target);
      }
      const logicalHeight = comparing ? height : storyRegion.height;
      const logicalWidth = comparing ? width : storyRegion.width;
      interaction?.apply(camera, direction, controls.target, cameraDistance, viewHalf, logicalWidth, logicalHeight);
      waterCenter.set(comparing ? cityX * fit : 0, 0, 0);
      moving = layout !== layoutTarget || storyFocusMix !== Number(Boolean(storyFocus));
    } else {
      moving = frameCamera(blend);
      moving = controls.update() || moving || mixture !== goal || layout !== layoutTarget;
      waterCenter.set(cityX, 0, 0);
      const { x, z } = data.zurich.position;
      zurichCenter.set(x * mapFactor, 0, z * mapFactor);
    }
    projectViewport(narrative ? frameMix : 1, storyRegion, 1 - frameMix);
    updateDisplayCamera();
    if (cityVisible > 0 && waterVolume !== null) {
      const cells = measureCubes(waterVolume, mapVolumePerCube, Infinity);
      if (narrative?.frame === 'individual' && !cells.slots) outlines.push(0, mapCubeSize / 2, 0, mapCubeSize);
      const opacity = cityVisible * residentFill;
      for (const material of waterMaterials) {
        material.opacity = opacity;
        material.transparent = opacity < 1;
        material.depthWrite = opacity === 1;
      }
      drawWater(waterMesh, cells, waterCenter, cityVisible > .9);
    }
    if (!narrative && mode === 'map') drawWater(zurichMesh, data.zurich, zurichCenter, true);
    moving ||= support !== Number(showIceStock);
    camera.updateMatrixWorld();

    renderMeshes.forEach(mesh => { mesh.count = 0; });
    const hitAnchor = inspection?.point && (inspection.component !== 'stock' || showIceStock)
      ? projectAnchor(inspection.point, displayCamera, width, height) : null;
    let anchor;
    const tops = new Map();
    for (const bounds of envelopes.values()) bounds.makeEmpty();
    for (const [key, pile] of piles) {
      const { glacier, season, sign, target } = pile;
      const stock = season === 2;
      const reveal = stock ? stockProgress : seasonalProgress;
      if (reveal === 0) continue;
      if (!narrative) pile.progress = reducedMotion.matches ? Array(target).fill(1)
        : pileIsSettled(pile.progress, target) ? pile.progress : retargetPile(pile.progress, target, elapsed);
      if (!narrative && !pile.progress.length) {
        piles.delete(key);
        continue;
      }
      moving ||= !narrative && !pileIsSettled(pile.progress, target);
      const mesh = stock ? stockMesh : meshes[season][Number(sign < 0)];
      const { mountain, tower } = pile;
      const activeInspection = showIceStock || inspection?.component !== 'stock' ? inspection : null;
      const emphasizing = activeInspection?.id === glacier.id && activeInspection.component === mesh.userData.component;
      const visibleCells = (pile.encoding.count + pile.encoding.fraction) * reveal;
      const limit = narrative ? Math.ceil(visibleCells) : pile.progress.length;
      for (let index = 0; index < limit; index++) {
        const amount = narrative ? 1 : pile.progress[index];
        if (amount <= 0) continue;
        const { slotIndex, fraction: full } = pile.cells[index];
        const fraction = narrative ? Math.min(full, visibleCells - index) : full;
        if (fraction <= 0) continue;
        const from = mountain[slotIndex], to = tower[slotIndex];
        if (!from || !to) continue;
        const capped = !stock && sign > 0;
        const placement = seasonalSlot(from, to, capped ? slots[slotIndex] : from,
          capped ? towerSlots[slotIndex] : to, layout, capped ? support : 1);
        const { slot } = placement;
        const mount = placement.base * mapCubeSize;
        // Grow within the assigned cell so animated faces do not pass through occupied layers.
        const { x, y, z, height: fill, cellY } = mapCubePose(slot, sign, 1, fraction * amount);
        const center = centers.get(glacier.id);
        transform.position.set(center.x + x, mount + y, center.z + z);
        transform.scale.set(mapCubeSize, fill, mapCubeSize);
        if (stock && (!showIceStock || support < .997)) continue;
        if (fraction < 1 && amount > .998) outlines.push(center.x + x, mount + cellY, center.z + z, mapCubeSize);
        if (emphasizing && index % (stock ? 83 : 7) === 0) {
          const point = projectAnchor(transform.position, displayCamera, width, height);
          if (point && (!anchor || point.x > anchor.x)) anchor = point;
        }
        let envelope = envelopes.get(glacier.id);
        if (!envelope) envelopes.set(glacier.id, envelope = new Box3());
        const edge = mapCubeSize / 2;
        envelope.expandByPoint(centerScratch.set(x - edge, mount + y - fill / 2, z - edge));
        envelope.expandByPoint(centerScratch.set(x + edge, mount + y + fill / 2, z + edge));
        transform.updateMatrix();
        owners.get(mesh)[mesh.count] = glacier.id;
        tint.set(spotlight && spotlight !== glacier.id ? "#a9bacb" : activeInspection && !emphasizing ? "#8f9eae" : focused && selected !== glacier.id ? "#a6b6c2" : "#ffffff");
        mesh.setColorAt(mesh.count,tint);
        mesh.setMatrixAt(mesh.count++, transform.matrix);
        if (sign > 0) tops.set(glacier.id, Math.max(tops.get(glacier.id) ?? 0, mount + y + fill / 2));
      }
    }
    outlines.finish();
    renderMeshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.boundingSphere = null; });
    renderer.domElement.dataset.activeCubes = String(renderMeshes.reduce((sum, mesh) => sum + mesh.count, 0));
    const orientation = direction.copy(camera.position).sub(controls.target);
    canvas.dataset.azimuth = Math.atan2(orientation.x, orientation.z).toFixed(4);
    canvas.dataset.elevation = Math.atan2(orientation.y, Math.hypot(orientation.x, orientation.z)).toFixed(4);
    canvas.dataset.zoom = camera.zoom.toFixed(4);
    canvas.dataset.cameraTarget = controls.target.toArray().map(value => value.toFixed(3)).join(',');
    canvas.dataset.comparisonProgress = progress.toFixed(4);
    canvas.dataset.formationProgress = layout.toFixed(4);
    canvas.dataset.waterCubes = String(waterMesh.count);
    canvas.dataset.zurichCubes = String(zurichMesh.count);
    canvas.dataset.waterVolume = String(cityVisible ? waterVolume : 0);
    canvas.toggleAttribute('data-water-filling', Boolean(narrative?.filling));
    delete canvas.dataset.openingBridge;
    canvas.dataset.iceCubes = String(stockMesh.count);
    renderer.localClippingEnabled = true;
    canvas.dataset.projection = side === 1 ? 'side' : side === 0 ? 'perspective' : 'transition';
    render();
    const waterLabel = (!narrative || narrative.frame === 'comparison' && narrative.fit === 1) && cityVisible > .75 && waterMesh.count
      ? projectAnchor(waterCenter, displayCamera, width, height) : null;
    const cityLabel = zurichMesh.count ? projectAnchor(zurichCenter, displayCamera, width, height) : null;
    pickAnchors.length = 0;
    drawLabels(formations.map(({ id }) => {
      projected.copy(centers.get(id));
      projected.y = tops.get(id) ?? 0;
      const envelope = envelopes.get(id);
      if (envelope && !envelope.isEmpty()) {
        envelope.getCenter(centerScratch).add(centers.get(id));
        const anchor = projectAnchor(centerScratch, displayCamera, width, height);
        if (anchor) pickAnchors.push({ id, ...anchor });
      }
      projected.project(displayCamera);
      return { id, x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2, depth: projected.z };
    }), width, height, glaciersVisible, waterLabel, cityLabel);
    drawInspection(hitAnchor || anchor);
    return moving || side !== Number(sideActive());
  }

  function drawWater(mesh, cells, center, showRemainder) {
    for (let index = 0; index < cells.slots; index++) {
      const slot = interpolateSlot(waterSlots[index], waterTower[index], layout);
      const fraction = index < cells.count ? 1 : cells.fraction;
      const pose = gridCubePose(slot, mapCubeSize, 1, fraction);
      transform.position.set(center.x + pose.x, pose.y, center.z + pose.z);
      transform.scale.set(mapCubeSize, pose.height, mapCubeSize);
      transform.updateMatrix();
      mesh.setMatrixAt(mesh.count++, transform.matrix);
      if (fraction < 1 && showRemainder) outlines.push(transform.position.x, pose.cellY, transform.position.z, mapCubeSize);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  const canGlow = () => visible && narrative && !narrative.filling &&
    narrative.frame !== 'comparison' && waterMesh.count > 0 && !reducedMotion.matches && !document.hidden;

  function render() {
    waterGlow.value = canGlow() ? (performance.now() % 12000) / 12000 : 0;
    renderer.render(scene, displayCamera);
  }

  function updateAmbient() {
    if (canGlow()) {
      ambient ??= setInterval(() => {
        if (frame === undefined && canGlow()) render();
      }, 85);
    } else {
      clearInterval(ambient);
      ambient = undefined;
    }
  }

  function tick(now) {
    const elapsed = Math.max(1, Math.min(64, now - previous));
    previous = now;
    frame = draw(elapsed) ? requestAnimationFrame(tick) : undefined;
    updateAmbient();
  }

  function animate() {
    if (!visible || frame !== undefined) return;
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }
  const unsubscribe = interaction?.subscribe(animate);
  reducedMotion.addEventListener('change', animate);
  document.addEventListener('visibilitychange', updateAmbient);

  function show(items) {
    formations = items;
    for (const pile of piles.values()) pile.target = 0;
    for (const glacier of formations) {
      const { seasons, stock } = glacier;
      const parts = [...seasons, stock];
      const capCount = Math.max(0, ...seasons.filter(part => part.sign > 0)
        .map(part => part.slots ? mapSlotIndex(part, part.slots - 1) + 1 : 0));
      const capMountain = supportedCapSlots(stockSlots, stock, slots, capCount);
      const capTower = supportedCapSlots(stockTower, stock, towerSlots, capCount);
      parts.forEach((encoding, season) => {
        if (!encoding) return;
        const { count, sign, slots: target, fraction } = encoding;
        if (!target) return;
        const key = `${glacier.id}/${season}/${sign}`;
        const pile = piles.get(key) ?? { glacier, season, sign, progress: [], cells: [] };
        pile.target = target;
        pile.encoding = encoding;
        pile.mountain = season === 2 ? stockSlots : sign > 0 ? capMountain : slots;
        pile.tower = season === 2 ? stockTower : sign > 0 ? capTower : towerSlots;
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
    if (!interacted && !narrative && !framing) framing = focused ? 'focus' : 'fit';
    animate();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  let interacted = false, focused = false;
  const inputLifetime = new AbortController();
  controls.addEventListener('change', animate);
  function interruptFraming() {
    interacted = true;
    framing = undefined;
  }
  controls.addEventListener('start', interruptFraming);
  canvas.addEventListener('keydown', event => {
    if (controls.enabled && event.key.startsWith('Arrow')) interruptFraming();
  }, { capture: true, signal: inputLifetime.signal });
  function reframe(next) {
    interacted = false;
    framing = next;
    animate();
  }

  function dispose() {
    inputLifetime.abort();
    unsubscribe?.();
    reducedMotion.removeEventListener('change', animate);
    document.removeEventListener('visibilitychange', updateAmbient);
    clearInterval(ambient);
    observer.disconnect();
    controls.dispose();
    cancelAnimationFrame(frame);
    boundary.dispose();
    residentGrid.dispose();
    residentDatum.dispose();
    cityGrid.dispose();
    countryGrid.dispose();
    stockGrid.dispose();
    mapGrids.forEach(grid => grid.dispose());
    outlines.dispose();
    geometry.dispose();
    for (const mesh of renderMeshes) {
      mesh.material.forEach(material => material.dispose());
      mesh.dispose();
    }
    materials.flat().forEach(material => material.dispose());
    waterMesh.dispose();
    zurichMesh.dispose();
    zurichMesh.material.forEach(material => material.dispose());
    waterMaterials.forEach(material => material.dispose());
  }
  function pick(event) {
    const rect = host.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 2 - 1;
    const y = 1 - (event.clientY - rect.top) / rect.height * 2;
    rayStart.set(x, y, -1).unproject(displayCamera);
    rayEnd.set(x, y, 1).unproject(displayCamera);
    picker.set(rayStart, rayEnd.sub(rayStart).normalize());
    const hit = picker.intersectObjects(renderMeshes, false).find(({ object, point }) =>
      !object.material[0].clippingPlanes || object.material[0].clippingPlanes[0].distanceToPoint(point) >= -0.000001);
    if (hit) return { id: owners.get(hit.object)[hit.instanceId], component: hit.object.userData.component, point: hit.point };
    let nearest, distance = 22;
    for (const anchor of pickAnchors) {
      const delta = Math.hypot(anchor.x - (event.clientX - rect.left), anchor.y - (event.clientY - rect.top));
      if (delta < distance) { distance = delta; nearest = anchor; }
    }
    return nearest && { id: nearest.id };

  }
  function labelCamera() {
    canvas.setAttribute('aria-label', sideRequested
      ? 'Glacier formations in locked 2D side elevation.'
      : 'Glacier formations in 3D. Drag to orbit, scroll to zoom, or use arrow keys to pan.');
  }

  return {
    show, dispose, pick,
    inspect(part) { inspection = part; animate(); },
    highlight(id) { spotlight = id; animate(); },
    resolveStoryFocus() { if (narrative?.frame === 'comparison' && selected) storyFocusMix = 1; },
    setSideView(value) {
      sideRequested = value;
      if (!narrative && !interacted) framing = focused ? 'focus' : 'fit';
      labelCamera();
      controls.enabled = visible && !narrative && !sideRequested;
      animate();
    },
    setIceStock(visible) { showIceStock = visible; animate(); },
    setFormation(mode, immediate = false) {
      layoutTarget = Number(mode === 'tower');
      if (immediate) layout = layoutTarget;
      if (!interacted) framing = focused ? 'focus' : 'fit';
      animate();
    },
    resize,
    setWorkspaceTop(value) {
      if (workspaceTop === value) return;
      workspaceTop = value;
      if (!interacted && !narrative) framing = focused ? 'focus' : 'fit';
      animate();
    },
    setTimelineHeight(value) {
      timelineHeight = value;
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
        labelCamera();
        resize();
      } else {
        controls.enabled = false;
        cancelAnimationFrame(frame);
        frame = undefined;
        updateAmbient();
      }
    },
    enter(pose, active) {
      const previousPose = narrative;
      if (pose && previousPose && Object.entries(pose).every(([key, value]) => value === previousPose[key])) return;
      narrative = pose;
      controls.enabled = active && !sideRequested;
      if (active) {
        canvas.style.touchAction = 'none';
        labelCamera();
        canvas.tabIndex = 0;
      }
      if (previousPose && active) {
        storyFocusMix = 0;
        for (const pile of piles.values()) pile.progress = Array(pile.target).fill(1);
        framing = focused ? 'focus' : 'reset';
      }
      if (narrative) draw(0);
      updateAmbient();
      animate();
    },
    setMode(value) {
      mode = value;
      focused = false;
      reframe('reset');
    },
    focus(id, zoom = true) {
      selected = id;
      if (id) storyAnchor = id;
      focused = Boolean(id) && zoom;
      reframe(focused ? 'focus' : 'reset');
    },
    reset() {
      focused = false;
      reframe('reset');
    },
  };
}

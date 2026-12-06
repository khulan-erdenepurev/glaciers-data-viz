import { projectAnchor } from './inspection-leader.js';
import { addCubeGrid, addPartialOutlines } from './grid-render.js';
import { gridCubePose } from './cube-grid.js';
import { seasonalSlot, supportedCapSlots } from './glacier-formation.js';
import { mapSlotIndex } from './geographic-explorer-data.js';
import { waterCubeEdge } from './measurement-scale.js';
import {
  Raycaster, Vector2, BoxGeometry, DoubleSide, EdgesGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, InstancedMesh, LineBasicMaterial, LineSegments,
  Plane,
  Object3D, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { createPileSlots, createTowerSlots, interpolateSlot, advanceLayout, maxCubesPerPile, measureCubes, advancePiles, pileIsSettled } from './cube-layout.js';
import { createSeasonMaterials, cubeFaceMaterials, addSeasonLights, stockFaces } from './season-materials.js';
import { orbitView } from './orbit.js';
import { seasonalFrame } from './seasonal-frame.js';
import { advanceTransitionCounts, scaleTransition } from './scale-transition.js';
import { chapterFrame, chapterCameraAt, framingEnvelope, mixFrame, viewDirection } from './camera-framing.js';

export function createCubeScene(container, { comparisonLimit = maxCubesPerPile } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new Scene();

  const camera = new OrthographicCamera(-5, 5, 3, -3, 0.1, 2000);
  const geometry = new BoxGeometry();
  const materials = cubeFaceMaterials();
  const mesh = new InstancedMesh(geometry, materials, 2 * comparisonLimit);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const seasonMeshes = createSeasonMaterials().map(material => {
    const clippingPlanes = [new Plane(new Vector3(0, 1, 0), 0)];
    material.forEach(face => { face.clippingPlanes = clippingPlanes; });
    const pile = new InstancedMesh(geometry, material, comparisonLimit);
    pile.frustumCulled = false;
    pile.visible = false;
    scene.add(pile);
    return pile;
  });
  const grid = addCubeGrid(scene);
  const residentGrid = addCubeGrid(scene, 11, 9);
  const partials = addPartialOutlines(scene);
  const datum = new Mesh(new PlaneGeometry().rotateX(-Math.PI / 2), new MeshBasicMaterial({
    color: '#91b7c1', transparent: true, opacity: 0.3, depthWrite: false, side: DoubleSide,
  }));
  datum.visible = false;
  scene.add(datum);
  addSeasonLights(scene);
  let seasonSigns = [1, -1];
  let seasonalFit;
  const outline = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: '#006b76', transparent: true }));
  outline.visible = false;
  scene.add(outline);

  const transform = new Object3D();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const slots = createPileSlots(comparisonLimit);
  const towerSlots = createTowerSlots(comparisonLimit);
  let layout = 0;
  let layoutTarget = 0;
  const seasonCells = [[], []];
  let annualFractions = [];
  function annualSlots(volumes, scale) {
    return volumes.map(volume => measureCubes(volume, scale.volumePerCube, scale.limit));
  }
  function setAnnualFractions(volumes, scale) {
    const measures = annualSlots(volumes, scale);
    annualFractions = measures.map(({ slots, count, fraction }) =>
      Array.from({ length: slots }, (_, index) => index < count ? 1 : fraction));
    return measures.map(({ slots }) => slots);
  }

  function seasonTargets(volumes, scale) {
    return volumes.map((volume, group) => {
      const { count, fraction, slots } = measureCubes(Math.abs(volume ?? 0), scale.volumePerCube, scale.limit);
      for (let index = 0; index < slots; index++) seasonCells[group][index] = index < count ? 1 : fraction;
      return slots;
    });
  }
  let stockDetail, stockMesh, stockSlots, stockTower, stockCount, seasonEncoding, capMountain, capTower;
  let inspection = null, drawInspection;
  let showIceStock = true, support = 1;
  const picker = new Raycaster();
  const edge = waterCubeEdge;
  let unit;
  let targets = [];
  let progress = [];
  let frame;
  let visible = true;
  let edgeRatio = 1;
  let scrubState;

  let activeScale;
  let scrollPose;
  let cameraFrame;
  let scrubTarget;
  let comparisonPose;
  let animatingPair = false;
  let seasonalPose;
  let individualPose;
  const view = orbitView(viewDirection, 0);
  let interaction, unsubscribe;
  const interactionTarget = new Vector3();
  const separation = scale => edge * scale.edgeRatio * (container.parentElement.clientWidth <= 540 ? 12 : 14);

  function settledFrame(scale, count, aspect) {
    if (!scale) return { center: new Vector3(), halfHeight: 2.6 };
    const n = scale.individual ? Math.ceil(scale.volume / scale.volumePerCube) : scale.frameCount ?? scale.annualCount ?? count;
    return chapterFrame(seasonSlots([n]), n, edge * scale.edgeRatio, aspect,
      scale.comparison ? separation(scale) : 0);
  }

  const ease = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };

  function seasonSlots(counts) {
    if (layout === 0) return slots;
    if (layout === 1) return towerSlots;
    return slots.slice(0, Math.max(...counts)).map((slot, index) => interpolateSlot(slot, towerSlots[index], layout));
  }

  function desiredFrame(aspect) {
    if (stockDetail) {
      const size = edge * edgeRatio;
      const alignedBody = layout < .5 ? stockSlots : stockTower;
      const body = framingEnvelope(alignedBody, stockCount, size);
      const cap = framingEnvelope(layout < .5 ? capMountain : capTower, capMountain.length, size);
      const below = framingEnvelope(layout < .5 ? slots : towerSlots,
        Math.max(0, ...seasonEncoding.filter(part => part.sign < 0).map(part =>
          part.slots ? mapSlotIndex(part, part.slots - 1) + 1 : 0)), size);
      const top = Math.max(body.top, cap.top);
      const radius = Math.max(body.radius, cap.radius, below.radius);
      return { center: new Vector3(0, (top - below.top) / 2, 0), halfHeight:
        1.16 * Math.max(radius / aspect, (top + below.top) / 2 + radius * Math.hypot(view.up.x, view.up.z)) + size };
    }
    if (seasonalPose) {
      const { t, counts, scale, seasonCounts, signs } = seasonalPose;
      const source = settledFrame(scale, Math.max(...counts), aspect);
      const destination = seasonalFrame(seasonSlots(seasonCounts), seasonCounts, signs, edge * scale.edgeRatio, aspect, view);
      seasonalFit = destination;
      return chapterCameraAt(source, destination, ease(t));
    }
    if (activeScale?.seasonal && !scrollPose && !comparisonPose) {
      if (!seasonalFit || seasonalFit.aspect !== aspect) {
        seasonalFit = { aspect, ...seasonalFrame(seasonSlots(targets), targets, seasonSigns, edge * edgeRatio, aspect, view) };
      }
      return seasonalFit;
    }
    if (comparisonPose) {
      const { t, from, scale, counts } = comparisonPose;
      const source = settledFrame(from, from.count, comparisonPose.sourceAspect);
      const destination = settledFrame(scale, Math.max(...counts), container.parentElement.clientWidth / container.clientHeight);
      return chapterCameraAt(source, destination, ease(t));
    }
    if (!scrollPose) return settledFrame(activeScale, Math.max(0, ...targets), aspect);
    const { t, from, to } = scrollPose;
    return chapterCameraAt(settledFrame(from, from.count, aspect), settledFrame(to, to.count, aspect), ease(t));
  }

  function draw(elapsed = 0, immediate = false) {
    if (!visible) return false;
    const height = container.clientHeight;
    const width = container.parentElement.clientWidth;
    const plotWidth = container.clientWidth;
    const aspect = plotWidth / height;
    if (!Number.isFinite(aspect) || !aspect) return;
    const nextLayout = advanceLayout(layout, layoutTarget, elapsed, reducedMotion.matches);
    if (nextLayout !== layout) seasonalFit = undefined;
    layout = nextLayout;
    support = advanceLayout(support, Number(showIceStock), elapsed, reducedMotion.matches);
    const desired = desiredFrame(aspect);
    cameraFrame = !cameraFrame || immediate || (scrollPose || comparisonPose || seasonalPose) || reducedMotion.matches
      ? desired : mixFrame(cameraFrame, desired, 1 - Math.exp(-elapsed / 180));
    const seasonal = activeScale?.seasonal && !scrollPose && !comparisonPose && !seasonalPose;
    if (seasonal && !stockDetail) cameraFrame.center.copy(desired.center);
    const { halfHeight, center } = cameraFrame;
    // Expand the canvas over the context while retaining the existing plot frustum.
    const contextWidth = width - plotWidth;
    const worldPerPixel = 2 * halfHeight / height;
    camera.left = -halfHeight * aspect - contextWidth * worldPerPixel;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    // Keep depth clipping independent of the dramatic orthographic close-up.
    const largestEdge = edge * Math.max(edgeRatio, scrollPose?.from.edgeRatio ?? 0, scrollPose?.to.edgeRatio ?? 0);
    const distance = Math.max(20, halfHeight * 4, largestEdge * 40);
    camera.far = distance * 4;
    const { direction, right, up } = view;
    camera.zoom = 1;
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    interaction?.apply(camera, direction, interactionTarget.copy(center), distance, halfHeight, width, height);
    camera.updateProjectionMatrix();

    datum.visible = Boolean(seasonal || seasonalPose || activeScale?.comparison);
    datum.material.opacity = activeScale?.comparison && !seasonalPose ? .085 * (comparisonPose?.t ?? 1) : .3 * (seasonalPose?.t ?? 1);
    datum.scale.set(halfHeight * aspect * 1.65, 1, halfHeight * 0.7);
    datum.rotation.y = Math.atan2(direction.x, direction.z);
    renderer.localClippingEnabled = Boolean(seasonal || seasonalPose);
    mesh.visible = !seasonal;
    for (const pile of seasonMeshes) pile.visible = Boolean(seasonal || seasonalPose);
    if (stockMesh) stockMesh.visible = Boolean(stockDetail) && showIceStock && support >= .997;
    let inspectedAnchor;
    camera.updateMatrixWorld();
    function trackAnchor() {
      const point = projectAnchor(transform.position, camera, width, height);
      if (point && (!inspectedAnchor || inspectedAnchor.x < point.x)) inspectedAnchor = point;
    }
    const axis = new Vector3().project(camera);
    container.parentElement.style.setProperty('--season-zero', `${(1 - axis.y) * 50}%`);
    const resident = Boolean(activeScale?.individual && !scrollPose);
    const gridEdge = edge * (scrollPose && scrollPose.t > .58 ? scrollPose.to.edgeRatio : edgeRatio);
    grid.place(gridEdge, layout, resident ? 0 : 1);
    residentGrid.place(gridEdge, layout, resident ? 1 : 0);
    partials.reset();
    let instance = 0;
    function place(index, amount, scale, offset = 0, fraction = 1) {
      if (amount <= 0) return;
      const slot = interpolateSlot(slots[index], towerSlots[index], layout);
      const size = edge * scale;
      const { x, y, z, height: fill, cellY } = gridCubePose(slot, size, 1, fraction);
      const liftScale = Math.min(scale, halfHeight * .22);
      const lift = (1 - amount) ** 2 * (.85 + (index % 7) * .12) * liftScale;
      transform.position.set(x + offset, y + lift, z);
      transform.scale.set(size, fill, size);
      if (fraction < 1) partials.push(x + offset, cellY + lift, z, size);
      transform.updateMatrix();
      mesh.setMatrixAt(instance++, transform.matrix);
    }

    function placeRegrouped(layout, from, to) {
      const remaining = ((from.volume ?? 0) / from.volumePerCube) * layout.sourceWeight;
      for (let i = 0; i < Math.ceil(remaining); i++) {
        place(i, 1, from.edgeRatio, 0, Math.min(1, remaining - i));
      }
      const growth = layout.growth * (to.count ? (to.volume / to.volumePerCube) / to.count : 0);
      for (let i = remaining > 0 ? 1 : 0; i < Math.ceil(growth); i++) {
        place(i, 1, to.edgeRatio, 0, Math.min(1, growth - i));
      }
      outline.visible = Boolean(layout.groupingOpacity);
      if (outline.visible) {
        outline.material.opacity = layout.groupingOpacity;
        outline.scale.setScalar(edge * to.edgeRatio);
        outline.position.set(0, 0, 0);
        outline.position.y = edge * to.edgeRatio / 2;
      }
    }

    outline.visible = false;
    function placeSeasons(piles, signs) {
      seasonMeshes.forEach((pile, group) => {
        const size = edge * edgeRatio;
        const sign = signs[group];
        pile.material[0].clippingPlanes[0].normal.y = sign;
        const component = group === 0 ? 'winter' : 'summer';
        for (const face of pile.material) {
          face.color.set(face.userData.baseColor ??= '#' + face.color.getHexString());
          if (inspection && inspection !== component && (showIceStock || inspection !== 'stock')) face.color.multiplyScalar(.55);
        }
        let count = 0;
        const values = piles[group];
        const length = typeof values === 'number' ? Math.ceil(values) : values.length;
        for (let index = 0; index < length; index++) {
          const amount = typeof values === 'number' ? Math.min(1, values - index) : values[index];
          if (amount <= 0) continue;
          const encoding = stockDetail && seasonEncoding[group];
          const slotIndex = encoding ? mapSlotIndex(encoding, index) : index;
          const capped = encoding && sign > 0;
          const from = (capped ? capMountain : slots)[slotIndex], to = (capped ? capTower : towerSlots)[slotIndex];
          if (!from || !to) continue;
          const placement = seasonalSlot(from, to, slots[slotIndex], towerSlots[slotIndex], layout, capped ? support : 1);
          const { slot } = placement;
          const mount = placement.base * size;
          const fraction = seasonCells[group][index] ?? 1;
          const { x, y, z, height: fill, cellY } = gridCubePose(slot, size, sign, fraction, amount);
          const offset = encoding ? 0 : Math.round(seasonalFit.offsets[group] / size) * size;
          transform.position.set(x + offset, mount + y, z);
          transform.scale.set(size, fill, size);
          if (fraction < 1 && amount > .998) partials.push(x + offset, mount + cellY, z, size);
          transform.updateMatrix();
          pile.setMatrixAt(count++, transform.matrix);
          if (inspection === component) trackAnchor();
        }
        pile.count = count;
        pile.instanceMatrix.needsUpdate = true;
      });
    }

    if (stockDetail) {
      const size = edge * edgeRatio;
      for (let index = 0; index < stockCount && stockMesh.visible; index++) {
        const slot = interpolateSlot(stockSlots[index], stockTower[index], layout);
        const fraction = index < stockDetail.count ? 1 : stockDetail.fraction;
        const { x, y, z, height: fill, cellY } = gridCubePose(slot, size, 1, fraction);
        transform.position.set(x, y, z);
        transform.scale.set(size, fill, size);
        transform.updateMatrix();
        stockMesh.setMatrixAt(index, transform.matrix);
        if (fraction < 1) partials.push(x, cellY, z, size);
        if (inspection === 'stock' && index % 61 === 0) trackAnchor();
      }
      stockMesh.count = stockMesh.visible ? stockCount : 0;
      stockMesh.instanceMatrix.needsUpdate = true;
      stockMesh.boundingSphere = null;
      for (const face of stockMesh.material) {
        face.color.set(face.userData.baseColor ??= '#' + face.color.getHexString());
        if (inspection && inspection !== 'stock') face.color.multiplyScalar(.55);
      }
      placeSeasons(progress, seasonSigns);
    } else if (individualPose !== undefined) {
      for (let index = 0; index < Math.ceil(individualPose); index++) {
        const fraction = Math.min(1, individualPose - index);
        place(index, 1, edgeRatio, 0, fraction);
      }
    } else if (seasonalPose) {
      const { t, counts, seasonCounts, signs, scale } = seasonalPose;
      const city = counts[0] * (1 - ease(Math.min(1, t / 0.6)));
      const shift = ease(t);
      const loss = counts[1] * (1 - ease((t - 0.24) / 0.53));
      for (let i = 0; i < Math.ceil(city); i++) place(i, Math.min(1, city - i), edgeRatio, -separation(scale));
      for (let i = 0; i < Math.ceil(loss); i++) place(i, Math.min(1, loss - i), edgeRatio, separation(scale) * (1 - shift));
      const rise = ease((t - 0.51) / 0.49);
      placeSeasons(seasonCounts.map(count => count * rise), signs);
    } else if (seasonal) {
      placeSeasons(progress, seasonSigns);
    } else if (comparisonPose) {
      const { t, from, scale, counts, glacierGrowth, glacierRadius } = comparisonPose;
      const offset = separation(scale);
      for (let index = 0; index < counts[0]; index++) place(index, 1, from.edgeRatio, -offset * ease(t), annualFractions[0][index]);
      const growing = counts[1] * glacierGrowth;
      // The right edge enters before the city context gives up the full frustum.
      // Move the glacier inward only as much as that moving viewport requires.
      const visibleRight = center.dot(right) + halfHeight * aspect;
      const glacierOffset = Math.min(offset, visibleRight - glacierRadius * 1.08);
      for (let i = 0; i < Math.ceil(growing); i++) {
        place(i, Math.min(1, growing - i), scale.edgeRatio, glacierOffset, annualFractions[1][i]);
      }
    } else if (scrubState) {
      const { destinationCount, from, to } = scrubState;
      if (from.volumePerCube === to.volumePerCube) {
        const start = from.volume / from.volumePerCube;
        const finish = to.volume / to.volumePerCube + destinationCount - to.count;
        const count = start + (finish - start) * ease(scrollPose.t);
        for (let index = 0; index < Math.ceil(count); index++) {
          place(index, 1, from.edgeRatio, 0, Math.min(1, count - index));
        }
      } else {
        placeRegrouped(scrubState, from, to);
      }
    } else {
      progress.forEach((pile, group) => {
        const offset = progress.length === 2 ? (group === 0 ? -1 : 1) * separation(activeScale) : 0;
        pile.forEach((amount, index) => place(index, amount, edgeRatio, offset, annualFractions[group]?.[index] ?? 1));
      });
    }

    mesh.count = seasonal ? 0 : instance;
    mesh.instanceMatrix.needsUpdate = true;
    renderer.domElement.dataset.activeCubes = String((stockDetail ? stockMesh.count : instance) + (seasonal || seasonalPose ? seasonMeshes.reduce((total, pile) => total + pile.count, 0) : 0));
    renderer.domElement.dataset.cameraHalfHeight = String(halfHeight);
    renderer.domElement.dataset.formationProgress = layout.toFixed(4);
    partials.finish();
    renderer.render(scene, camera);
    if (seasonal) drawInspection?.(inspectedAnchor);
    return (stockDetail && support !== Number(showIceStock)) || (layout !== layoutTarget) || Math.abs(Math.log(halfHeight / desired.halfHeight)) > 0.0001 || center.distanceTo(desired.center) > 0.001;

  }

  function resize() {
    if (!visible) return;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(container.parentElement.clientWidth, height);
    draw(0, true);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);

  function animate(advance) {
    if (!visible) return;
    cancelAnimationFrame(frame);
    let previous = performance.now();
    function tick(now) {
      const elapsed = Math.min(64, now - previous);
      previous = now;
      if (advance(elapsed)) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  function show(volumes, scale, composition) {
    stockDetail = composition?.stock;
    if (composition) {
      const { stock, seasons, capacity } = composition;
      if (!stockMesh) {
        stockMesh = new InstancedMesh(geometry, cubeFaceMaterials(stockFaces), capacity);
        stockMesh.frustumCulled = false;
        scene.add(stockMesh);
        stockSlots = createPileSlots(capacity);
        stockTower = createTowerSlots(capacity);
      }
      stockCount = stock.slots;
      seasonEncoding = seasons;
      const count = Math.max(0, ...seasons.filter(part => part.sign > 0 && part.slots)
        .map(part => mapSlotIndex(part, part.slots - 1) + 1));
      capMountain = supportedCapSlots(stockSlots, stock, slots, count).slice(0, count);
      capTower = supportedCapSlots(stockTower, stock, towerSlots, count).slice(0, count);
    }
    individualPose = undefined;
    const previousSeason = seasonalPose;
    seasonalPose = undefined;
    const nextTargets = scale.seasonal ? seasonTargets(volumes, scale) : setAnnualFractions(volumes, scale);
    const nextSigns = scale.seasonal ? volumes.map((v, i) => Math.sign(v) || (i === 0 ? 1 : -1)) : [];
    seasonalFit = undefined;
    const paired = Boolean(scale.comparison || scale.seasonal);
    const keepLoop = paired && animatingPair && !reducedMotion.matches;
    if (!keepLoop) cancelAnimationFrame(frame);
    if (Boolean(scale.seasonal) !== Boolean(activeScale?.seasonal) || scrubState || unit !== scale.volumePerCube || targets.length !== nextTargets.length) {
      progress = nextTargets.map(() => []);
    }
    if (scale.seasonal) {
      if (!activeScale?.seasonal && !previousSeason) layout = layoutTarget;
      nextSigns.forEach((sign, i) => { if (seasonSigns[i] !== sign) progress[i] = []; });
      seasonSigns = nextSigns;
    }
    if (previousSeason && scale.seasonal && previousSeason.t === 1) progress = nextTargets.map(count => Array(count).fill(1));
    scrubState = undefined;
    comparisonPose = undefined;
    scrollPose = undefined;
    scrubTarget = undefined;
    activeScale = scale;
    unit = scale.volumePerCube;
    edgeRatio = scale.edgeRatio;
    targets = nextTargets;
    if (reducedMotion.matches) {
      progress = targets.map(count => Array(count).fill(1));
      animatingPair = false;
      draw();
      return;
    }

    if (keepLoop) return;
    animatingPair = paired;
    animatePiles();
  }

  function animatePiles() {
    animate(elapsed => {
      progress = advancePiles(progress, targets, elapsed);
      const movingCamera = draw(elapsed);
      const movingPiles = progress.some((pile, index) => !pileIsSettled(pile, targets[index]));
      if (!movingCamera && !movingPiles) animatingPair = false;
      return movingCamera || movingPiles;
    });
  }

  function scrubScale(fraction, from, to, { animateValues = false } = {}) {
    stockDetail = undefined;
    individualPose = undefined;
    seasonalPose = undefined;
    comparisonPose = undefined;
    animatingPair = false;
    cancelAnimationFrame(frame);
    const t = reducedMotion.matches ? Number(fraction >= 1) : fraction;
    const layout = scaleTransition(t, to.count, from.zoom, to.zoom);
    const previousScrub = scrubState;
    const continuingValues = Boolean(scrubTarget);
    scrubTarget = undefined;
    scrollPose = { t, from, to };
    if (t === 0 || t === 1) {
      scrubState = undefined;
      const endpoint = t === 0 ? from : to;
      targets = setAnnualFractions([endpoint.volume ?? endpoint.count * endpoint.volumePerCube], endpoint);
      progress = targets.map(count => Array(count).fill(1));
      edgeRatio = endpoint.edgeRatio;
      unit = endpoint.volumePerCube;
      activeScale = endpoint;
    } else {
      const next = { ...layout, sourceCount: from.count, destinationCount: to.count, from, to };
      if ((animateValues || continuingValues) && previousScrub && !reducedMotion.matches &&
          previousScrub.from.volumePerCube === from.volumePerCube && previousScrub.to.volumePerCube === to.volumePerCube) {
        scrubState = { ...next, sourceCount: previousScrub.sourceCount, destinationCount: previousScrub.destinationCount,
          growth: scaleTransition(t, previousScrub.destinationCount, from.zoom, to.zoom).growth };
        scrubTarget = next;
      } else {
        scrubState = next;
      }
    }
    draw();
    if (!scrubTarget && layout !== layoutTarget) animate(elapsed => draw(elapsed));
    if (scrubTarget) {
      animate(elapsed => {
        Object.assign(scrubState, advanceTransitionCounts(scrubState, scrubTarget, elapsed));
        scrubState.growth = scaleTransition(t, scrubState.destinationCount, from.zoom, to.zoom).growth;
        const done = scrubState.sourceCount === scrubTarget.sourceCount &&
          scrubState.destinationCount === scrubTarget.destinationCount;
        if (done) scrubState = { ...scrubTarget };
        const movingCamera = draw(elapsed);
        if (done && !movingCamera) scrubTarget = undefined;
        return !done || movingCamera;
      });
    }
  }

  function scrubComparison(fraction, from, scale, volumes, sourceAspect) {
    stockDetail = undefined;
    individualPose = undefined;
    seasonalPose = undefined;
    const t = reducedMotion.matches ? Number(fraction >= 1) : fraction;
    if (t === 0) { scrubScale(0, from, from); return; }
    const counts = setAnnualFractions(volumes, scale);
    cancelAnimationFrame(frame);
    animatingPair = false;
    scrubState = undefined;
    scrubTarget = undefined;
    scrollPose = undefined;
    activeScale = scale;
    unit = scale.volumePerCube;
    edgeRatio = scale.edgeRatio;
    const glacierGrowth = ease((t - 0.48) / 0.52);
    const { radius: glacierRadius } = framingEnvelope(slots, counts[1], edge * scale.edgeRatio);
    comparisonPose = { t, from, scale, counts, sourceAspect, glacierGrowth, glacierRadius };
    if (t === 1) {
      targets = counts;
      progress = counts.map(count => Array(count).fill(1));
    }
    draw();
    if (layout !== layoutTarget) animate(elapsed => draw(elapsed));
  }

  function scrubSeasons(fraction, scale, comparison, seasons) {
    stockDetail = undefined;
    individualPose = undefined;
    cancelAnimationFrame(frame);
    animatingPair = false;
    comparisonPose = scrollPose = scrubState = scrubTarget = undefined;
    activeScale = scale;
    edgeRatio = scale.edgeRatio;
    unit = scale.volumePerCube;
    const t = reducedMotion.matches ? Number(fraction >= 1) : fraction;
    const counts = setAnnualFractions(comparison, scale);
    const seasonCounts = seasonTargets(seasons, scale);
    const signs = seasons.map((value, i) => Math.sign(value) || (i === 0 ? 1 : -1));
    seasonalPose = { t, counts, scale, seasonCounts, signs };
    // The endpoints remain ready for the corresponding chapter's existing controls.
    targets = counts;
    progress = counts.map(count => Array(count).fill(1));
    draw();
  }

  function dispose() {
    observer.disconnect();
    unsubscribe?.();
    cancelAnimationFrame(frame);
    mesh.dispose();
    seasonMeshes.forEach(pile => {
      pile.dispose();
      pile.material.forEach(material => material.dispose());
    });
    geometry.dispose();
    grid.dispose();
    residentGrid.dispose();
    partials.dispose();
    datum.geometry.dispose();
    datum.material.dispose();
    outline.geometry.dispose();
    outline.material.dispose();
    materials.forEach(material => material.dispose());
    stockMesh?.material.forEach(material => material.dispose());
    stockMesh?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  resize();
  return {
    setIceStock(visible) { showIceStock = visible; if (stockDetail) animatePiles(); },
    setInteraction(value) {
      interaction = value;
      unsubscribe = value?.subscribe(() => draw());
    },
    renderer, show, scrubScale, scrubComparison, scrubSeasons, dispose,
    setInspection(component, onDraw) {
      inspection = component;
      drawInspection = onDraw;
      draw();
    },
    pickSeason(event) {
      if (!activeScale?.seasonal || seasonalPose) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      picker.setFromCamera(new Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
        1 - (event.clientY - rect.top) / rect.height * 2), camera);
      const hit = picker.intersectObjects(stockDetail && showIceStock ? [stockMesh, ...seasonMeshes] : seasonMeshes).find(({ object, point }) =>
        !object.material[0].clippingPlanes || object.material[0].clippingPlanes[0].distanceToPoint(point) >= -1e-6);
      return hit ? hit.object === stockMesh ? 'stock' : hit.object === seasonMeshes[0] ? 'winter' : 'summer' : null;
    },
    setFormation(mode) {
      layoutTarget = Number(mode === 'tower');
      if (activeScale && visible) {
        if (individualPose !== undefined || scrubState || comparisonPose || seasonalPose) animate(elapsed => draw(elapsed));
        else { animatingPair = Boolean(activeScale.comparison || activeScale.seasonal); animatePiles(); }
      }
    },
    setVisible(value) {
      if (visible === value) return;
      visible = value;
      if (!value) {
        cancelAnimationFrame(frame);
        animatingPair = false;
        return;
      }
      container.append(renderer.domElement);
      delete renderer.domElement.dataset.handoff;
      renderer.domElement.removeAttribute('tabindex');
      renderer.domElement.removeAttribute('aria-label');
      renderer.domElement.setAttribute('aria-hidden', 'true');
      renderer.domElement.style.touchAction = 'pan-y';
      resize();
    },
    captureComparison() {
      if (!activeScale?.comparison || !cameraFrame) return null;
      return {
        halfHeight: cameraFrame.halfHeight,
        center: cameraFrame.center.clone(),
        direction: view.direction.clone(),
        right: new Vector3(1, 0, 0),
        fractions: annualFractions,
        separation: separation(activeScale),
        edge: edge * edgeRatio, layout,
        unit: activeScale.volumePerCube,
        piles: progress.map(pile => [...pile]),
      };
    },
    scrubIndividual(volume, scale) {
      if (individualPose === volume / scale.volumePerCube) return;
      if (individualPose === undefined) {
        scrubScale(0, scale, scale);
        scrollPose = undefined;
        progress = [Array(scale.count).fill(1)];
      }
      individualPose = volume / scale.volumePerCube;
      draw(0, true);
      if (layout !== layoutTarget) animate(elapsed => draw(elapsed));
    },
  };
}

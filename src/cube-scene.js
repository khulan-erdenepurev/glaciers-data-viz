import {
  BoxGeometry, DoubleSide, EdgesGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, InstancedMesh, LineBasicMaterial, LineSegments,
  Plane,
  Object3D, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { createPileSlots, createTowerSlots, interpolateSlot, advanceLayout, maxCubesPerPile, quantifyVolume, measureCubes, advancePiles, pileIsSettled } from './cube-layout.js';
import { createSeasonMaterials, cubeFaceMaterials, addSeasonLights } from './season-materials.js';
import { orbitView } from './orbit.js';
import { createStoryContext } from './story-context.js';
import { seasonalCubeY, seasonalFrame } from './seasonal-frame.js';
import { advanceTransitionCounts, scaleTransition } from './scale-transition.js';
import { chapterFrame, chapterCameraAt, framingEnvelope, mixFrame, viewDirection } from './camera-framing.js';

export function createCubeScene(container, { comparisonLimit = maxCubesPerPile, orbit } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new Scene();

  const surroundings = createStoryContext(scene);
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

  function seasonTargets(volumes, scale) {
    return volumes.map((volume, group) => {
      const { count, fraction, slots } = measureCubes(Math.abs(volume ?? 0), scale.volumePerCube, scale.limit);
      for (let index = 0; index < slots; index++) seasonCells[group][index] = index < count ? 1 : fraction;
      return slots;
    });
  }
  const edge = 0.26;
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
  let journey = 0;
  let population = 40;
  let displayedPopulation = 40;
  let seasonalPose;
  let view = orbitView(viewDirection, orbit.angle);
  const anchor = new Vector3();
  const deckDepth = new Vector3();
  const separation = scale => edge * scale.edgeRatio * (container.parentElement.clientWidth <= 540 ? 13.5 : 17);
  function countsFor(volumes, scale) {
    return volumes.map(volume => quantifyVolume(volume, scale.volumePerCube, scale.limit).count);
  }

  function settledFrame(scale, count, aspect) {
    if (!scale) return { center: new Vector3(), halfHeight: 2.6 };
    const n = scale.frameCount ?? scale.annualCount ?? count;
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
    const desired = desiredFrame(aspect);
    cameraFrame = !cameraFrame || immediate || (scrollPose || comparisonPose || seasonalPose) || reducedMotion.matches
      ? desired : mixFrame(cameraFrame, desired, 1 - Math.exp(-elapsed / 180));
    const seasonal = activeScale?.seasonal && !scrollPose && !comparisonPose && !seasonalPose;
    if (seasonal) cameraFrame.center.copy(desired.center);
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
    const contextVisibility = seasonal || (activeScale?.comparison && !comparisonPose) ? 0 : 1 - (comparisonPose?.t ?? 0);
    const { direction, right, up } = view;
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.updateProjectionMatrix();

    deckDepth.set(direction.x, 0, direction.z).normalize();
    const contextSpan = comparisonPose ? width - comparisonPose.sourceAspect * height : contextWidth;
    const visualSize = Math.min(halfHeight * 0.39, contextSpan * worldPerPixel * 0.31);
    const cityProgress = Math.max(0, journey - 1);
    // Maintain the projected scale of the apartment as its neighbourhood grows.
    const sceneSize = journey === 0 ? visualSize : Math.min(visualSize, contextSpan * worldPerPixel * (0.31 - 0.17 * Math.min(1, journey)));
    const cityShift = cityProgress * contextSpan * 0.055;
    const exit = comparisonPose ? ease(comparisonPose.t) * contextSpan : 0;
    const contextX = contextSpan / 2 + cityShift - exit;
    anchor.copy(center).addScaledVector(right, (contextX - (width + contextWidth) / 2) * worldPerPixel);
    anchor.y = 0;
    const groundProjection = center.dot(up) - halfHeight * (0.25 + cityProgress * 0.05);
    const depthProjection = deckDepth.dot(up);
    if (Math.abs(depthProjection) > 0.05) {
      anchor.addScaledVector(deckDepth, (groundProjection - anchor.dot(up)) / depthProjection);
    }
    const populationGap = population - displayedPopulation;
    displayedPopulation += reducedMotion.matches || Math.abs(populationGap) < 0.04
      ? populationGap : populationGap * (1 - Math.exp(-elapsed / 85));
    surroundings.render(anchor, sceneSize, journey, displayedPopulation, contextVisibility && contextWidth > 0 ? contextVisibility : 0);

    datum.visible = Boolean(seasonal || seasonalPose);
    datum.material.opacity = 0.3 * (seasonalPose?.t ?? 1);
    datum.scale.set(halfHeight * aspect * 1.65, 1, halfHeight * 0.7);
    datum.rotation.y = Math.atan2(direction.x, direction.z);
    renderer.localClippingEnabled = Boolean(seasonal || seasonalPose);
    mesh.visible = !seasonal;
    for (const pile of seasonMeshes) pile.visible = Boolean(seasonal || seasonalPose);
    container.parentElement.style.setProperty('--season-zero', `${50 + center.dot(up) / (2 * halfHeight) * 100}%`);
    let instance = 0;
    function place(index, amount, scale, offset = 0) {
      if (amount <= 0) return;
      const { x, y, z } = interpolateSlot(slots[index], towerSlots[index], layout);
      const size = edge * scale;
      const spacing = size * 1.045;
      const liftScale = Math.min(scale, halfHeight * 0.22);
      const lift = (1 - amount) ** 2 * (0.85 + (index % 7) * 0.12) * liftScale;
      transform.position.set(x * spacing, y * spacing + size / 2 + lift, z * spacing).addScaledVector(view.right, offset);
      transform.scale.setScalar(size);
      transform.updateMatrix();
      mesh.setMatrixAt(instance++, transform.matrix);
    }

    function placeRegrouped(layout, sourceCount, from, to) {
      const remaining = sourceCount * layout.sourceWeight;
      for (let i = 0; i < Math.ceil(remaining); i++) {
        place(i, Math.min(1, remaining - i), from.edgeRatio);
      }
      for (let i = remaining > 0 ? 1 : 0; i < Math.ceil(layout.growth); i++) {
        place(i, Math.min(1, layout.growth - i), to.edgeRatio);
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
        let count = 0;
        const values = piles[group];
        const length = typeof values === 'number' ? Math.ceil(values) : values.length;
        for (let index = 0; index < length; index++) {
          const amount = typeof values === 'number' ? Math.min(1, values - index) : values[index];
          if (amount <= 0) continue;
          const slot = interpolateSlot(slots[index], towerSlots[index], layout);
          const cellSize = size * Math.cbrt(seasonCells[group][index] ?? 1);
          transform.position.set(slot.x * size * 1.045, seasonalCubeY(slot, cellSize, sign, amount, size), slot.z * size * 1.045)
            .addScaledVector(right, seasonalFit.offsets[group]);
          transform.scale.setScalar(cellSize);
          transform.updateMatrix();
          pile.setMatrixAt(count++, transform.matrix);
        }
        pile.count = count;
        pile.instanceMatrix.needsUpdate = true;
      });
    }

    if (seasonalPose) {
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
      for (let index = 0; index < counts[0]; index++) place(index, 1, from.edgeRatio, -offset * ease(t));
      const growing = counts[1] * glacierGrowth;
      // The right edge enters before the city context gives up the full frustum.
      // Move the glacier inward only as much as that moving viewport requires.
      const visibleRight = center.dot(right) + halfHeight * aspect;
      const glacierOffset = Math.min(offset, visibleRight - glacierRadius * 1.08);
      for (let i = 0; i < Math.ceil(growing); i++) {
        place(i, Math.min(1, growing - i), scale.edgeRatio, glacierOffset);
      }
    } else if (scrubState) {
      const { sourceCount, destinationCount, from, to } = scrubState;
      if (from.volumePerCube === to.volumePerCube) {
        const count = sourceCount + (destinationCount - sourceCount) * ease(scrollPose.t);
        for (let index = 0; index < Math.ceil(count); index++) place(index, Math.min(1, count - index), from.edgeRatio);
      } else {
        placeRegrouped(scrubState, sourceCount, from, to);
      }
    } else {
      progress.forEach((pile, group) => {
        const offset = progress.length === 2 ? (group === 0 ? -1 : 1) * separation(activeScale) : 0;
        pile.forEach((amount, index) => place(index, amount, edgeRatio, offset));
      });
    }

    mesh.count = seasonal ? 0 : instance;
    mesh.instanceMatrix.needsUpdate = true;
    renderer.domElement.dataset.activeCubes = String(instance + (seasonal || seasonalPose ? seasonMeshes.reduce((total, pile) => total + pile.count, 0) : 0));
    renderer.domElement.dataset.cameraHalfHeight = String(halfHeight);
    renderer.domElement.dataset.formationProgress = layout.toFixed(4);
    renderer.render(scene, camera);
    return (layout !== layoutTarget) || (contextVisibility > 0 && displayedPopulation !== population) || Math.abs(Math.log(halfHeight / desired.halfHeight)) > 0.0001 || center.distanceTo(desired.center) > 0.001;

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

  function show(volumes, scale) {
    const previousSeason = seasonalPose;
    seasonalPose = undefined;
    const nextTargets = scale.seasonal ? seasonTargets(volumes, scale) : countsFor(volumes, scale);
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
      targets = [endpoint.count];
      progress = [Array(endpoint.count).fill(1)];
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
    seasonalPose = undefined;
    const t = reducedMotion.matches ? Number(fraction >= 1) : fraction;
    if (t === 0) { scrubScale(0, from, from); return; }
    const counts = countsFor(volumes, scale);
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
  }

  function scrubSeasons(fraction, scale, comparison, seasons) {
    cancelAnimationFrame(frame);
    animatingPair = false;
    comparisonPose = scrollPose = scrubState = scrubTarget = undefined;
    activeScale = scale;
    edgeRatio = scale.edgeRatio;
    unit = scale.volumePerCube;
    const t = reducedMotion.matches ? Number(fraction >= 1) : fraction;
    const counts = countsFor(comparison, scale);
    const seasonCounts = seasonTargets(seasons, scale);
    const signs = seasons.map((value, i) => Math.sign(value) || (i === 0 ? 1 : -1));
    seasonalPose = { t, counts, scale, seasonCounts, signs };
    // The endpoints remain ready for the corresponding chapter's existing controls.
    targets = counts;
    progress = counts.map(count => Array(count).fill(1));
    draw();
  }

  const unsubscribe = orbit.subscribe(() => {
    view = orbitView(viewDirection, orbit.angle);
    seasonalFit = undefined;
    draw();
  });

  function dispose() {
    observer.disconnect();
    unsubscribe();
    cancelAnimationFrame(frame);
    surroundings.dispose();
    mesh.dispose();
    seasonMeshes.forEach(pile => {
      pile.dispose();
      pile.material.forEach(material => material.dispose());
    });
    geometry.dispose();
    datum.geometry.dispose();
    datum.material.dispose();
    outline.geometry.dispose();
    outline.material.dispose();
    materials.forEach(material => material.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }

  resize();
  return {
    renderer, show, scrubScale, scrubComparison, scrubSeasons, dispose,
    setFormation(mode) {
      layoutTarget = Number(mode === 'tower');
      if (activeScale && visible) {
        if (scrubState || comparisonPose || seasonalPose) animate(elapsed => draw(elapsed));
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
        right: view.right.clone(),
        separation: separation(activeScale),
        edge: edge * edgeRatio, layout,
        unit: activeScale.volumePerCube,
        piles: progress.map(pile => [...pile]),
      };
    },
    setContext(progress, residents) {
      journey = reducedMotion.matches ? Math.floor(progress) : progress;
      population = residents;
    },
  };
}

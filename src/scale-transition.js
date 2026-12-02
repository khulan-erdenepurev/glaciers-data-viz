import { householdCubeUnit, waterEquivalentCubeUnit } from './measurement-scale.js';

export function cubeScale(volumePerCube, zoom = 1) {
  return { volumePerCube, edgeRatio: Math.cbrt(volumePerCube / householdCubeUnit), zoom };
}

export const individualScale = cubeScale(householdCubeUnit);
export const apartmentScale = cubeScale(householdCubeUnit, 2.05);

export function cityCubeScale(annualVolume) {
  const scale = cubeScale(waterEquivalentCubeUnit);
  return { ...scale, fitCity: true, annualCount: Math.floor(annualVolume / scale.volumePerCube) };
}

export function scaleTransition(progress, destinationCount, fromZoom, toZoom) {
  const t = Math.max(0, Math.min(1, progress));
  const ease = t * t * (3 - 2 * t);
  const rise = (start, end) => Math.max(0, Math.min(1, (t - start) / (end - start)));
  return {
    zoom: fromZoom * (toZoom / fromZoom) ** ease,
    sourceWeight: 1 - rise(0.49, 0.83),
    groupingOpacity: rise(0.22, 0.37) * (1 - rise(0.70, 0.85)),
    growth: destinationCount * rise(0.32, 1),
  };
}

// Data changes can continue while scroll independently changes the LOD reveal.
export function advanceTransitionCounts(current, target, elapsed) {
  const amount = 1 - Math.exp(-Math.max(0, elapsed) / 140);
  const approach = (value, destination) => Math.abs(destination - value) < 0.001
    ? destination : value + (destination - value) * amount;
  return {
    sourceCount: approach(current.sourceCount, target.sourceCount),
    destinationCount: approach(current.destinationCount, target.destinationCount),
  };
}

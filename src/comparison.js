import { waterEquivalentVolume } from './data.js';
import { maxCubesPerPile } from './cube-layout.js';
import { waterEquivalentCubeUnit } from './measurement-scale.js';
import { cubeScale } from './scale-transition.js';

export function glacierLoss(record) {
  if (!record || !Number.isFinite(record.annual) || !Number.isFinite(record.area)) return null;
  return Math.max(0, -waterEquivalentVolume(record.annual, record.area));
}

export const comparisonVolumePerCube = waterEquivalentCubeUnit;

export function comparisonScale(annualCityVolumes, records) {
  const losses = records.map(glacierLoss).filter(value => value !== null);
  const scale = cubeScale(comparisonVolumePerCube);
  const largest = Math.max(...annualCityVolumes, ...losses);
  const limit = Math.max(maxCubesPerPile, Math.ceil(largest / scale.volumePerCube));
  return { ...scale, limit, comparison: true };
}

export function lossRatio(loss, cityVolume) {
  return !Number.isFinite(loss) || loss <= 0 || !Number.isFinite(cityVolume) || cityVolume <= 0 ? null : loss / cityVolume;
}

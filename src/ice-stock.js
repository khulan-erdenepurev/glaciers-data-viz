import { measureCubes } from './cube-layout.js';
import { waterEquivalentCubeUnit } from './measurement-scale.js';

export const stockModel = Object.freeze({
  coefficient: .034,
  exponent: 1.375,
  iceDensity: 900,
  waterDensity: 1000,
  source: 'https://doi.org/10.1002/2014RG000470',
});

// Area is in km². The worldwide mean coefficient applies to km³ of ice.
// This area-only model describes a stock separately from observed annual flows.
export function estimateIceStock(record) {
  const area = record?.area;
  if (!Number.isFinite(area) || area <= 0) return null;
  const iceKm3 = stockModel.coefficient * area ** stockModel.exponent;
  return {
    area, year: record.year, iceKm3,
    volume: iceKm3 * 1e9 * stockModel.iceDensity / stockModel.waterDensity,
  };
}

export function encodeIceStock(record) {
  const estimate = estimateIceStock(record);
  const volume = estimate?.volume ?? null;
  return { ...estimate, volume, season: 'stock', sign: 1, offset: 0,
    ...measureCubes(volume ?? 0, waterEquivalentCubeUnit, Infinity) };
}

import { litresToCubicMetres, waterUseLitres } from './data.js';
import { cityConsumption } from './swiss-water.js';

const zurichId = '0261';
export const zurichIndicatorSource = 'https://opendata.swiss/en/dataset/wasserverbrauch-pro-tag-und-kopf-liter/resource/e405521e-d9eb-415b-aa42-f9f4c3510c3e';
export const zurichEstimateBasis = '2023 municipal rate × 2025 permanent population × 365 days';

export function findZurich(cities) {
  const municipality = cities.find(city => city.municipalityId === zurichId);
  if (!municipality) throw new Error('Missing Zürich municipality record');
  return municipality;
}

export function annualZurichWater(zurich) {
  return cityConsumption(zurich, 'annual');
}

export function zurichResidentIndicator(zurich) {
  return zurich.observations.find(observation =>
    observation.period === 'daily' && observation.litresPerResidentDay !== null);
}

export function annualResidentWater(zurich, residents) {
  return litresToCubicMetres(waterUseLitres(residents, zurichResidentIndicator(zurich)?.litresPerResidentDay, 365));
}

import { litresToCubicMetres, waterUseLitres } from './data.js';
import { cityConsumption } from './swiss-water.js';

const zurichId = '0261';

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

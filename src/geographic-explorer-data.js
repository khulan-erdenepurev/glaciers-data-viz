import { gridCubePose } from './cube-grid.js';
import { encodeIceStock } from './ice-stock.js';
import { glaciers, waterEquivalentVolume } from './data.js';
import { waterCubeEdge, waterEquivalentCubeUnit } from './measurement-scale.js';
import { createPileSlots, createTowerSlots, measureCubes } from './cube-layout.js';

export const defaultMapYear = 2025;
export const defaultExplorerArrangement = 'map';
export const mapVolumePerCube = waterEquivalentCubeUnit;
export const mapCubeSize = waterCubeEdge;
// A mapped reference point in the municipality, independent of the accounting area.
export const zurichReference = Object.freeze({
  point: Object.freeze([2_682_932, 1_245_751]),
  source: 'https://www.stadt-zuerich.ch/de/stadtleben/sport-und-erholung/gewaesser/wetterstationen.html',
});

// Translate and uniformly scale LV95 metres. East is +X and north is −Z.
export function lv95ToScene([easting, northing]) {
  return { x: (easting - 2_660_000) / 10_000, y: 0, z: (1_185_000 - northing) / 10_000 };
}

function encodeSeason(record, season, offset) {
  const volume = waterEquivalentVolume(record?.[season] ?? null, record?.area);
  return { season, volume, sign: Math.sign(volume ?? 0), ...measureCubes(Math.abs(volume ?? 0), mapVolumePerCube), offset };
}

export function mapSeasons(record) {
  const winter = encodeSeason(record, 'winter', 0);
  const summer = encodeSeason(record, 'summer', 0);
  // If seasons have the same sign, put both in the same anchored pile with
  // distinct slots and materials. Put both remainders after the full cubes.
  if (winter.sign && winter.sign === summer.sign) {
    winter.remainderSlot = winter.count + summer.count;
    summer.offset = winter.count;
    summer.remainderSlot = winter.remainderSlot + Number(winter.fraction > 0);
  }
  return [winter, summer];
}

export function mapSlotIndex(season, index) {
  return index === season.count && season.remainderSlot !== undefined ? season.remainderSlot : season.offset + index;
}

export function mapCubePose(slot, sign, progress, fraction = 1) {
  return gridCubePose(slot, mapCubeSize, sign, fraction, progress);
}

export function createGeographicExplorerData(geography, observations) {
  if (geography.epsg !== 2056) throw new Error('Glacier map requires EPSG:2056');
  const locations = glaciers.map(glacier => {
    const point = geography.locations[glacier.id];
    if (point?.length !== 2 || !point.every(Number.isFinite)) throw new Error(`Missing LV95 location for ${glacier.id}`);
    return { ...glacier, point, position: lv95ToScene(point) };
  });
  const records = new Map(observations.map(record => [`${record.year}/${record.glacierId}`, record]));
  const slotCapacity = Math.max(1, ...observations.map(record => {
    const [winter, summer] = mapSeasons(record);
    return winter.sign && winter.sign === summer.sign ? winter.slots + summer.slots : Math.max(winter.slots, summer.slots);
  }));
  // A single, fixed map magnification leaves clearance where nearby glaciers
  // have wide cube footprints. The same transform applies to every LV95 point.
  const mountain = createPileSlots(slotCapacity), tower = createTowerSlots(slotCapacity);
  const radii = new Map();
  for (const row of observations) {
    const occupied = mapSeasons(row).flatMap(part => Array.from({ length: part.slots }, (_, i) => mapSlotIndex(part, i)));
    radii.set(`${row.year}/${row.glacierId}`, occupied.reduce((radius, index) => Math.max(radius,
      ...[mountain[index], tower[index]].map(({ x, z }) => Math.hypot(Math.abs(x) + .5, Math.abs(z) + .5) * mapCubeSize)), 0));
  }
  let mapMagnification = 1;
  for (const year of new Set(observations.map(record => record.year))) {
    for (const [i, a] of locations.entries()) for (const b of locations.slice(i + 1)) {
      const radiusA = radii.get(`${year}/${a.id}`) ?? 0;
      const radiusB = radii.get(`${year}/${b.id}`) ?? 0;
      if (!radiusA || !radiusB) continue;
      const distance = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
      mapMagnification = Math.max(mapMagnification, (radiusA + radiusB + mapCubeSize) / distance);
    }
  }
  const polygons = geography.polygons.map(polygon => polygon.map(ring => ring.map(lv95ToScene)));

  function formationsFor(year) {
    return locations.map(glacier => {
      const record = records.get(`${year}/${glacier.id}`);
      return { ...glacier, seasons: mapSeasons(record), stock: encodeIceStock(record), area: record?.area ?? null,
        annual: waterEquivalentVolume(record?.annual ?? null, record?.area) };
    });
  }

  const stockCapacity = Math.max(1, ...observations.map(record => encodeIceStock(record).slots));
  return { mapMagnification, stockCapacity, polygons, glacierCount: locations.length, slotCapacity, formationsFor };
}

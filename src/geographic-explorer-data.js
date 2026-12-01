import { glaciers, waterEquivalentVolume } from './data.js';
import { quantifyVolume } from './cube-layout.js';

export const defaultMapYear = 2025;
export const mapVolumePerCube = 2_000_000;
export const mapCubeSize = 0.23;
export const mapCubeSpacing = 1.045;

// Translate and uniformly scale LV95 metres. East is +X and north is −Z.
export function lv95ToScene([easting, northing]) {
  return { x: (easting - 2_660_000) / 10_000, y: 0, z: (1_185_000 - northing) / 10_000 };
}

function encodeSeason(record, season, offset) {
  const volume = waterEquivalentVolume(record?.[season] ?? null, record?.area);
  const { count, remainder } = quantifyVolume(Math.abs(volume ?? 0), mapVolumePerCube);
  const fraction = remainder / mapVolumePerCube;
  return { season, volume, sign: Math.sign(volume ?? 0), count, fraction, slots: count + Number(fraction > 0), offset };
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
  const size = mapCubeSize * Math.cbrt(fraction);
  const radius = size / 2;
  const base = slot.y * mapCubeSize * mapCubeSpacing;
  // At rest the face nearest the plane is exactly at zero for the base layer.
  // The shader clips the part still on the other side of the plane as it grows.
  return {
    x: slot.x * mapCubeSize * mapCubeSpacing,
    y: sign * ((base + size) * progress - radius),
    z: slot.z * mapCubeSize * mapCubeSpacing,
    size,
  };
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
  const polygons = geography.polygons.map(polygon => polygon.map(ring => ring.map(lv95ToScene)));

  function formationsFor(year) {
    return locations.map(glacier => {
      const record = records.get(`${year}/${glacier.id}`);
      return { ...glacier, seasons: mapSeasons(record), area: record?.area ?? null,
        annual: waterEquivalentVolume(record?.annual ?? null, record?.area) };
    });
  }

  return { polygons, glacierCount: locations.length, slotCapacity, formationsFor };
}

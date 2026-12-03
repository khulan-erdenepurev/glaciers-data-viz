import { waterEquivalentVolume } from './data.js';
import { measureCubes } from './cube-layout.js';
import { waterEquivalentCubeUnit } from './measurement-scale.js';

export const arenaGlaciers = [
  { id: 'B36-26', name: 'Grosser Aletschgletscher' },
  { id: 'B43-03', name: 'Rhônegletscher' },
  { id: 'B56-03', name: 'Findelengletscher' },
  { id: 'A10g-05', name: 'Silvrettagletscher' },
  { id: 'B45-04', name: 'Griesgletscher' },
];

export const arenaModes = {
  volume: { label: 'm³ w.e.' },
  specific: { label: 'mm w.e.' },
};

export const hydrologicalYear = year => `${year - 1}/${String(year).slice(-2)}`;

export function arenaHistory(records) {
  const byYear = new Map();
  for (const record of records) {
    if (!byYear.has(record.year)) byYear.set(record.year, new Map());
    byYear.get(record.year).set(record.glacierId, record);
  }
  return byYear;
}

export function encodeGlacier(record, mode) {
  function valueFor(key) {
    const balance = record?.[key] ?? null;
    return mode === 'volume' ? waterEquivalentVolume(balance, record?.area) : balance;
  }
  function encode(key) {
    const value = valueFor(key);
    const volume = waterEquivalentVolume(record?.[key] ?? null, record?.area);
    return { value, sign: Math.sign(volume ?? 0), ...measureCubes(Math.abs(volume ?? 0), waterEquivalentCubeUnit) };
  }
  return { winter: encode('winter'), summer: encode('summer'), annual: valueFor('annual') };
}

export function arenaCubeCapacity(records) {
  let capacity = 1;
  for (const row of records) {
    const { winter, summer } = encodeGlacier(row, 'volume');
    capacity = Math.max(capacity, winter.sign && winter.sign === summer.sign
      ? winter.slots + summer.slots : Math.max(winter.slots, summer.slots));
  }
  return capacity;
}

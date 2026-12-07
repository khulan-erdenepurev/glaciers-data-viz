import assert from 'node:assert/strict';
import { test } from 'node:test';
import { volumeUnits } from '../src/volume-format.js';

const normalizeGrouping = parts => parts.map(part => part.replaceAll("’", "'"));

test('dual units keep exact converted litres, negative signs and missing observations', () => {
  assert.deepEqual(normalizeGrouping(volumeUnits(95.63, { exact: true })), ['95.63 m³', "95'630 litres"]);
  assert.deepEqual(normalizeGrouping(volumeUnits(-166614.05, { exact: true, signed: true })), ["-166'614.05 m³", "-166'614'050 litres"]);
  assert.deepEqual(volumeUnits(null), ['Unavailable', '']);
});

test('editorial readings use readable magnitudes and signed dual units', () => {
  assert.deepEqual(volumeUnits(-115_050_000, { signed: true, words: true }),
    ['−115.05 million m³', '−115.05 billion litres']);
});

test('GLAMOS arithmetic readings suppress floating-point noise consistently in both units', () => {
  assert.deepEqual(normalizeGrouping(volumeUnits(-4_449_823_165.540001, { exact: true, signed: true })),
    ["-4'449'823'165.54 m³", "-4'449'823'165'540 litres"]);
});

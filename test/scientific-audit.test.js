import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { csvParse, csvParseRows } from 'd3';
import { annualResidentWater, annualZurichWater, findZurich } from '../src/annual-water.js';
import { cumulativeNetBalance, netHistory, swissDrinkingWater } from '../src/atlas-story-data.js';
import { parseGlacierBalances, waterEquivalentVolume } from '../src/data.js';
import { estimateIceStock, stockModel } from '../src/ice-stock.js';
import { cumulativeHistory } from '../src/history-timeline.js';
import { measureCubes } from '../src/cube-layout.js';
import { gridCubePose } from '../src/cube-grid.js';
import { mapSeasons } from '../src/geographic-explorer-data.js';
import { waterEquivalentCubeUnit } from '../src/measurement-scale.js';
import { municipalContext } from '../src/seasonal-balance.js';
import { parseSwissWater } from '../src/swiss-water.js';
import { volumeUnits } from '../src/volume-format.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('data/massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv');
const records = parseGlacierBalances(source);
const coverage = { 'B36-26': 1915, 'B52-29': 1956, 'B52-24': 1956, 'B82-14': 1967, 'B45-04': 1962 };
const keys = ['winter', 'summer', 'annual'];

function referenceRows(sourceText, firstColumn, unitsOffset) {
  const rows = csvParseRows(sourceText.replace(/^\uFEFF/, ''));
  const header = rows.findIndex(row => row[0] === firstColumn);
  const unitsIndex = header + unitsOffset;
  return { units: rows[unitsIndex], rows: rows.slice(unitsIndex + 1) };
}

// Raw areas have five decimal places at most. In units of 0.00001 km²
// the area is an integer; each of those units × 1 mm w.e. is 1/100 m³.
function areaUnits(area) {
  assert.match(area, /^\d+(\.\d{1,5})?$/);
  const [whole, decimal = ''] = area.split('.');
  return BigInt(whole + decimal.padEnd(5, '0'));
}

const within = (actual, expected, tolerance = 0.00001) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);

test('all 374 fixed-date records preserve raw IDs, dates, area and signed water-equivalent values', () => {
  const { units, rows } = referenceRows(source, 'glacier name', 2);
  assert.deepEqual([units[5], units[6], units[7], units[10]], ['mm w.e.', 'mm w.e.', 'mm w.e.', 'km2']);
  const selected = rows.filter(([, id]) => Object.hasOwn(coverage, id));
  assert.equal(selected.length, 374);
  assert.equal(records.length, 374);
  for (const [id, first] of Object.entries(coverage)) {
    assert.deepEqual(records.filter(row => row.glacierId === id).map(row => row.year),
      Array.from({ length: 2026 - first }, (_, offset) => first + offset));
  }

  const byKey = new Map(records.map(row => [`${row.glacierId}/${row.year}`, row]));
  for (const [, id, start, winterEnd, end, winter, summer, annual, , , area] of selected) {
    const year = Number(end.slice(0, 4));
    assert.deepEqual([start, winterEnd, end], [`${year - 1}-10-01`, `${year}-04-30`, `${year}-09-30`]);
    assert.ok(areaUnits(area) > 0n);
    assert.ok(BigInt(winter) > 0n && BigInt(summer) < 0n);
    assert.equal(BigInt(winter) + BigInt(summer), BigInt(annual));
    const record = byKey.get(`${id}/${year}`);
    assert.equal(record.area, Number(area));
    [winter, summer, annual].forEach((balance, index) => {
      const key = keys[index];
      assert.equal(record[key], Number(balance));
      const expectedCents = BigInt(balance) * areaUnits(area);
      assert.equal(BigInt(Math.round(waterEquivalentVolume(record[key], record.area) * 100)), expectedCents);
    });
  }
});

// Reference values derived with decimal arithmetic from the five 2025 CSV rows.
// Stock is a model result in m³ w.e., rounded here to the nearest m³.
const balances2025 = [
  ['B36-26', 82_104_937.50, -204_466_312.50, -122_361_375, 11_758_855_446, 2.9018544115],
  ['B52-29', 8_639_055, -16_063_785, -7_424_730, 596_699_831, .1760807731],
  ['B52-24', 7_726_777.50, -13_642_443.75, -5_915_666.25, 259_118_048, .1402926553],
  ['B82-14', 4_610_119.11, -10_481_083.89, -5_870_964.78, 269_677_309, .1392325401],
  ['B45-04', 5_325_335, -13_255_057.50, -7_929_722.50, 180_986_350, .1880568947],
];

const clean = path => read('data/processed/swiss_water_cleaned/' + path + '.csv');
const zurich = findZurich(parseSwissWater(clean('swiss_water_observations'),
  clean('swiss_city_comparison_candidates'), clean('swiss_city_population')));

test('public-water calculations keep the original periods, scope and cube equivalents', () => {
  const indicator = csvParse(read('data/KANTON_ZUERICH_469.csv').replace(/^\uFEFF/, ''))
    .find(row => row.BFS_NR === '261' && row.INDIKATOR_JAHR === '2023');
  assert.equal(indicator.INDIKATOR_VALUE, '262');
  assert.equal(zurich.population, 440_935); // STATPOP workbook, row 349
  assert.equal(zurich.populationYear, 2025);
  const resident = annualResidentWater(zurich, 1);
  assert.equal(resident, 95.63);
  const city = annualZurichWater(zurich);
  assert.equal(city.kind, 'estimated');
  assert.equal(city.year, 2025);
  assert.equal(city.scope, 'municipality of Zürich');
  assert.equal(city.volumeM3, 42_166_614.05);
  assert.equal(swissDrinkingWater.year, 2024);
  assert.equal(swissDrinkingWater.volumeM3, 916_000_000); // BFS environmental statistics
  assert.equal(waterEquivalentCubeUnit, 500_000);
  const valuesWithUnits = volume => volumeUnits(volume, { exact: true }).map(value => value.replace(/[’']/g, ''));
  assert.deepEqual(valuesWithUnits(resident), ['95.63 m³', '95630 litres']);
  assert.deepEqual(valuesWithUnits(waterEquivalentCubeUnit), ['500000 m³', '500000000 litres']);
  for (const [volume, whole, remainder] of [
    [resident, 0, 95.63], [city.volumeM3, 84, 166_614.05], [swissDrinkingWater.volumeM3, 1832, 0],
  ]) {
    const fill = measureCubes(volume, waterEquivalentCubeUnit, Infinity);
    assert.equal(fill.count, whole);
    within(fill.remainder, remainder);
    within(fill.fraction, remainder / 500_000);
  }
  assert.equal((100 * resident / 500_000).toFixed(6), '0.019126');
});

test('2025 balances, signed partial cells, stock estimates and volume-only comparisons reconcile', () => {
  for (const [id, winter, summer, annual, stock, ratio] of balances2025) {
    const row = records.find(row => row.glacierId === id && row.year === 2025);
    const seasons = mapSeasons(row);
    seasons.forEach((season, index) => {
      const target = [winter, summer][index];
      assert.equal(season.sign, Math.sign(target));
      within(season.volume, target);
      const slot = { x: 0, y: season.count, z: 0 };
      const pose = gridCubePose(slot, 1, season.sign, season.fraction);
      within(season.sign * (season.count + pose.height) * 500_000, target);
      within(season.sign * pose.y - pose.height / 2, season.count);
    });
    within(waterEquivalentVolume(row.annual, row.area), annual);
    within(municipalContext(zurich, annual).ratio, ratio);
    assert.equal(Math.round(estimateIceStock(row).volume), stock);
  }
  assert.equal(stockModel.iceDensity / stockModel.waterDensity, .9);
  assert.equal(11.7 * 1e9 * .9, 10_530_000_000); // Grab et al., Table 2, separate 2016 stock
  const aletsch2016 = records.find(row => row.glacierId === 'B36-26' && row.year === 2016);
  assert.equal(Math.round(estimateIceStock(aletsch2016).volume), 12_342_819_645);
  const total = netHistory(records, null, 2025, 2025)[0];
  assert.equal(total.count, 5);
  within(total.value, -149_502_458.53);
  assert.equal((100 * Math.abs(total.value) / swissDrinkingWater.volumeM3).toFixed(1), '16.3');
  assert.equal(municipalContext(zurich, 1).ratio, null);
  assert.equal(municipalContext(zurich, null).ratio, null);
});

test('historical accumulation sums signed volumetric changes and excludes partial groups', () => {
  const all = netHistory(records, null, 1915, 2025);
  const report = cumulativeNetBalance(all, 1915, 2025, 5);
  assert.equal(report.complete, 59);
  assert.equal(report.observations, 374);
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.incomplete, Array.from({ length: 52 }, (_, i) => 1915 + i));
  within(report.total, -4_449_823_165.54);
  within(cumulativeNetBalance(all, 2000, 2025, 5).total, -3_196_956_183.64);
  within(cumulativeNetBalance(all, 2024, 2025, 5).total, -258_530_381.83);
  assert.equal(cumulativeNetBalance(all, 1915, 1966, 5).total, null);
  const running = cumulativeHistory(all, 5);
  assert.ok(running.slice(0, 52).every(point => point.value === null));
  assert.equal(running.at(-1).skipped, 52);
  within(running.at(-1).value, -4_449_823_165.54);

  const gietro = netHistory(records, 'B82-14', 1966, 1967);
  assert.deepEqual(cumulativeNetBalance(gietro, 1966, 1967, 1).missing, [1966]);
  assert.equal(cumulativeHistory(gietro, 1)[0].value, null);
});

test('Swisswide model and the 2025/26 release have distinct source records', () => {
  const nationalSource = read('data/massbalance_swisswide_2025_r2025.csv');
  const { rows, units } = referenceRows(nationalSource, 'catchment', 1);
  assert.match(nationalSource, /massbalance\.swisswide\.2025\.r2025/);
  assert.deepEqual(units.slice(2), ['km2', 'm w.e. a-1', 'km3', '%']);
  const national = rows.filter(([name]) => name === 'Switzerland');
  assert.equal(national.length, 111);
  assert.deepEqual(national[0].slice(1), ['1915', '1427.44', 'None', '106.687', 'None']);
  assert.deepEqual(national.at(-1).slice(1), ['2025', '754.49', '-1.569', '45.094', '-3.00']);
  const nextRelease = read('data/massbalance_fixdate.csv');
  assert.match(nextRelease, /massbalance\.2026\.r2026/);
  assert.equal(parseGlacierBalances(nextRelease).filter(row => row.year === 2026).length, 5);
  assert.equal(records.filter(row => row.year === 2026).length, 0);
});

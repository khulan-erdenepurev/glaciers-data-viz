import { towerSide, waterEquivalentCubeUnit } from './measurement-scale.js';

const number = new Intl.NumberFormat('en-CH');

export function mountSeasonLegend(container) {
  container.innerHTML = `
    <ul class="geographic-key" aria-label="Seasonal legend">
      <li>Winter · pale cubes</li>
      <li>Summer · blue cubes</li>
      <li>Zero plane</li>
    </ul>
    <p>Positive accumulation above zero · negative ablation below</p>
    <p class="map-unit"><span class="unit-cube" aria-hidden="true"></span>
      1 cube = <strong>${number.format(waterEquivalentCubeUnit)} m³ w.e.</strong> in both modes
    </p>
    <p>Tower layers · up to ${towerSide * towerSide} cubes on a ${towerSide} × ${towerSide} base</p>`;
}

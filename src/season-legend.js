import { towerSide, waterEquivalentCubeUnit } from './measurement-scale.js';
import { dualVolume, volumeUnits } from './volume-format.js';

const number = new Intl.NumberFormat('en-CH');

export function cubeLegend(unit, context) {
  const [cubicMetres, litres] = volumeUnits(unit, { exact: true });
  return `<div class="cube-key">
    <span class="key-cube" aria-hidden="true"><i></i><i></i><i></i></span>
    <div><span class="key-context">${context} / one full cube</span>
    <strong>${cubicMetres}</strong><span class="key-litres">${litres}</span></div>
  </div>`;
}

export function mountSeasonLegend(container, { showWater = false } = {}) {
  container.classList.add('cube-legend');
  container.innerHTML = cubeLegend(waterEquivalentCubeUnit, 'Water equivalent') + `
    <p class="season-colours">Deep blue · ice stock / Pale ice · winter / Cyan · summer</p>
    <p>Symbolic zero plane · positive change above, negative below.</p>
    <p>Annual net sums both seasonal changes. Ice stock is a separate estimate.</p>
    ${showWater ? '<p class="water-colour-key">Public drinking-water supply</p>' : ''}
    <p class="tower-note seasonal-layer-note">Tower · ${towerSide} × ${towerSide} footprint, up to ${towerSide ** 2} cubes per layer</p>`;
}

export const componentLabels = {
  stock: 'Estimated ice stock',
  winter: 'Winter balance',
  summer: 'Summer balance',
};

export function bindComponentLegend(container, onPick, signal) {
  const section = document.createElement('section');
  section.className = 'component-legend';
  section.innerHTML = Object.entries(componentLabels).map(([id, name]) =>
    `<button type="button" data-component="${id}" aria-pressed="false"><i aria-hidden="true"></i>${name}</button>`).join('') + `
    <div class="component-reading" aria-live="polite"></div>
    <details><summary>About the ice-stock estimate</summary>
    <p>Area-only model using the selected year’s GLAMOS area. Ice volume in km³ = 0.034 × area in km² raised to 1.375. A density of 900 kg/m³ converts ice volume to 90% as much water equivalent. The global model is uncertain for individual glaciers. The stacked layers compare volumes visually. They do not reconstruct opening or closing stock, runoff or water available for supply.</p>
    <p><a href="https://doi.org/10.1002/2014RG000470">Bahr et al. · volume–area scaling</a> · <a href="https://wgms.ch/downloads/Cogley_etal_2011.pdf">Density convention</a></p></details>`;
  container.append(section);
  const buttons = [...section.querySelectorAll('button')];
  for (const button of buttons) button.addEventListener('click', () => onPick(button.dataset.component), { signal });
  return (component, name, encoding) => {
    const active = buttons.find(button => button.dataset.component === component);
    for (const button of buttons) button.setAttribute('aria-pressed', String(button === active));
    const reading = section.querySelector('.component-reading');
    const summary = encoding?.volume == null ? 'Volume unavailable'
      : `${number.format(encoding.count)} full cubes${encoding.remainder ? ' + partial cell' : ''}`;
    const details = encoding?.volume == null ? '' : dualVolume(encoding.volume, { exact: component !== 'stock', signed: component !== 'stock', words: component === 'stock' });
    const remainder = encoding?.remainder ? ' · Partial fill ' + dualVolume(encoding.remainder, { exact: true }) : '';
    const text = component ? `${name} · ${details || summary}` : '';
    const cubes = details ? `${summary}${remainder}` : '';
    if (reading.dataset.value !== text || reading.dataset.cubes !== cubes) {
      reading.dataset.value = text;
      reading.dataset.cubes = cubes;
      reading.replaceChildren();
      if (text) {
        const value = document.createElement('span');
        value.className = 'component-value';
        value.textContent = text;
        reading.append(value);
      }
      if (cubes) {
        const note = document.createElement('span');
        note.className = 'component-cubes';
        note.textContent = cubes;
        reading.append(note);
      }
    }
    return active;
  };
}

const formats = [false, true].map(signed => new Intl.NumberFormat('en-CH', {
  maximumFractionDigits: 6, signDisplay: signed ? 'exceptZero' : 'auto',
}));
const compactFormats = [false, true].map(signed => new Intl.NumberFormat('en', {
  notation: 'compact', maximumFractionDigits: 2, signDisplay: signed ? 'exceptZero' : 'auto',
}));

export function volumeUnits(volume, { signed = false, exact = false, words = false } = {}) {
  if (!Number.isFinite(volume)) return ['Unavailable', ''];
  // Fixed-date balance × area resolves to 0.01 m³. Round only the display
  // value, before converting to litres, so both labels use the same basis.
  const cubicMetres = Number(volume.toFixed(2));
  const primary = !exact && Math.abs(cubicMetres) >= 1e6 ? compactFormats[+signed] : formats[+signed];
  const litres = Math.round(cubicMetres * 1000);
  const secondary = !exact && Math.abs(litres) >= 1e6 ? compactFormats[+signed] : formats[+signed];
  function format(formatter, amount) {
    const result = formatter.format(amount);
    if (!words) return result;
    return result.replace(/([KMBT])$/, unit => ({ K: ' thousand', M: ' million', B: ' billion', T: ' trillion' })[unit])
      .replace(/^-/, '−');
  }
  return [format(primary, cubicMetres) + ' m³', format(secondary, litres) + ' litres'];
}

export function dualVolume(volume, options) {
  return volumeUnits(volume, options).filter(Boolean).join(' · ');
}

export function renderVolume(element, volume, options) {
  const [primary, secondary] = volumeUnits(volume, options);
  element.textContent = primary;
  if (secondary) {
    const litres = document.createElement('small');
    litres.className = 'litre-reading';
    litres.textContent = secondary;
    element.append(litres);
  }
}

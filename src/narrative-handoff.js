const clamp = value => Math.max(0, Math.min(1, value));
export function revealBetween(value, start, end) {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

export function residentHandoff(progress) {
  return {
    wire: 1 - revealBetween(progress, 3.08, 4),
    grid: revealBetween(progress, 3.05, 4),
    outline: revealBetween(progress, 3.18, 4),
  };
}

// One scroll pose controls both scene owners and their editorial overlays.
export function handoffProgress(progress) {
  return {
    travel: revealBetween(progress, 0, 0.81),
    zoom: revealBetween(progress, 0, 0.59),
    city: 1 - revealBetween(progress, 0.06, 0.46),
    annual: 1 - revealBetween(progress, 0.39, 0.72),
    boundary: revealBetween(progress, 0.28, 0.77),
    seasonal: revealBetween(progress, 0.36, 0.83),
    neighbours: revealBetween(progress, 0.5, 1),
    story: 1 - revealBetween(progress, 0.08, 0.42),
    workspace: revealBetween(progress, 0.48, 0.95),
  };
}

// Every mesh and its grid use this same cell convention. Positive and negative
// cells fill away from the face nearest the signed zero plane.
export function gridCubePose(slot, edge, sign = 1, fraction = 1, progress = 1) {
  const height = edge * fraction;
  return {
    x: slot.x * edge,
    y: sign * ((slot.y * edge + height) * progress - height / 2),
    z: slot.z * edge,
    height,
    cellY: sign * ((slot.y * edge + edge) * progress - edge / 2),
  };
}

export const gridMultiple = (value, edge) => Math.round(value / edge) * edge;

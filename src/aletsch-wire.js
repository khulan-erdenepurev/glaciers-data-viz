// Section lines are cut through the actual triangulated relief. A shallow
// offset copy and short connections give the schematic a readable depth.
export function reliefSections(vertices, faces) {
  const lines = [];
  const thickness = 0.85;
  for (const axis of [0, 2]) {
    const spacing = axis === 0 ? 1.28 : 1.6;
    for (let at = -9.37; at < 10; at += spacing) {
      for (let i = 0; i < faces.length; i += 3) {
        const triangle = faces.slice(i, i + 3).map(index => vertices[index]);
        const crossings = [];
        for (let edge = 0; edge < 3; edge++) {
          const a = triangle[edge], b = triangle[(edge + 1) % 3];
          if ((a[axis] < at) === (b[axis] < at)) continue;
          const t = (at - a[axis]) / (b[axis] - a[axis]);
          crossings.push(a.map((component, j) => component + (b[j] - component) * t));
        }
        if (crossings.length !== 2) continue;
        lines.push(...crossings.flat());
        if (axis === 2) {
          lines.push(...crossings.flatMap(([x, y, z]) => [x, y - thickness, z]));
        }
      }
    }
  }

  const edges = new Map();
  for (let i = 0; i < faces.length; i += 3) {
    const face = faces.slice(i, i + 3);
    for (let j = 0; j < 3; j++) {
      const pair = [face[j], face[(j + 1) % 3]].sort((a, b) => a - b);
      const key = pair.join(',');
      edges.set(key, edges.has(key) ? null : pair);
    }
  }
  const ties = new Set();
  for (const edge of edges.values()) {
    if (!edge) continue;
    const perimeter = edge.map(index => vertices[index]);
    lines.push(...perimeter.flat());
    lines.push(...perimeter.flatMap(([x, y, z]) => [x, y - thickness, z]));
    for (const [x, y, z] of perimeter) {
      const cell = [Math.floor(x / 0.95), Math.floor(z / 0.95)].join(',');
      if (ties.has(cell)) continue;
      ties.add(cell);
      lines.push(x, y, z, x, y - thickness, z);
    }
  }
  return lines;
}

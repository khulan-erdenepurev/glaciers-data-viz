import { Vector3 } from 'three';

export function projectAnchor(point, camera, width, height) {
  const projection = new Vector3(point.x, point.y, point.z).project(camera);
  if (!projection.toArray().every(value => Number.isFinite(value) && Math.abs(value) <= 1)) return null;
  return { x: (projection.x + 1) * width / 2, y: (1 - projection.y) * height / 2 };
}

export function connectInspection(stage, legend, container = stage.parentElement) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const line = document.createElementNS(ns, 'polyline');
  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('r', '2');
  svg.classList.add('component-leader');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('hidden', '');
  svg.append(line, dot);
  container.append(svg);
  return (anchor, button) => {
    svg.toggleAttribute('hidden', !anchor || !button || legend.hidden);
    if (svg.hasAttribute('hidden')) return;
    const bounds = svg.getBoundingClientRect();
    const scene = stage.getBoundingClientRect(), target = button.getBoundingClientRect();
    const x = anchor.x + scene.left - bounds.left, y = anchor.y + scene.top - bounds.top;
    const mobile = target.top >= scene.bottom - 3;
    const endX = (mobile ? target.right : target.left) - bounds.left;
    const endY = target.top + target.height / 2 - bounds.top;
    const edge = bounds.width - 1;
    const bend = mobile ? `${edge},${scene.bottom - bounds.top - 4} ${edge},${endY}` : `${endX - 15},${y}`;
    line.setAttribute('points', `${x},${y} ${bend} ${endX},${endY}`);
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
  };
}

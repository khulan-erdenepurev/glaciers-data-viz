import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute,
  LineBasicMaterial, LineSegments } from 'three';

export function addCubeGrid(scene, columns = 41, rows = 17) {
  const vertices = [];
  for (let x = -columns / 2; x <= columns / 2; x++) {
    vertices.push(x, 0, -rows / 2, x, 0, rows / 2);
  }
  for (let z = -rows / 2; z <= rows / 2; z++) {
    vertices.push(-columns / 2, 0, z, columns / 2, 0, z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  const material = new LineBasicMaterial({ color: '#5688a9', transparent: true, depthWrite: false });
  const helper = new LineSegments(geometry, material);
  helper.renderOrder = 1;
  scene.add(helper);
  return {
    place(edge, layout, opacity = 1, x = 0, z = 0) {
      helper.visible = opacity > 0;
      helper.position.set(x, -edge * .0001, z);
      helper.scale.setScalar(edge);
      material.opacity = (.19 + layout * .16) * opacity;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

export function addPartialOutlines(scene, capacity = 24) {
  const box = new BoxGeometry();
  const edges = new EdgesGeometry(box);
  const vertices = edges.getAttribute('position');
  const positions = new Float32BufferAttribute(new Float32Array(capacity * vertices.count * 3), 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  const material = new LineBasicMaterial({ color: '#8cc9f1', transparent: true, opacity: .63, depthWrite: false });
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  scene.add(lines);
  let count = 0;
  return {
    reset() { count = 0; },
    push(x, y, z, edge) {
      if (count + vertices.count > positions.count) return;
      for (let i = 0; i < vertices.count; i++) {
        positions.setXYZ(count++, x + vertices.getX(i) * edge, y + vertices.getY(i) * edge, z + vertices.getZ(i) * edge);
      }
    },
    finish() {
      positions.needsUpdate = true;
      geometry.setDrawRange(0, count);
    },
    dispose() { box.dispose(); edges.dispose(); geometry.dispose(); material.dispose(); },
  };
}

import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';

// A tinted zero-plane marker carries the cell through the scene handoff.
// The marker has no height and never encodes a water volume.
export function addCellDatum(scene, edge, color) {
  const geometry = new PlaneGeometry(edge, edge);
  const material = new MeshBasicMaterial({ color, transparent: true, depthWrite: false });
  const plane = new Mesh(geometry, material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -edge * .00005;
  scene.add(plane);
  return {
    fade(amount) {
      plane.visible = amount > 0;
      material.opacity = .72 * amount;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

export function addCubeGrid(scene, columns = 41, rows = 17, fade = false) {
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
  if (fade) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 gridPosition;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\ngridPosition = position.xz;');
      shader.fragmentShader = 'varying vec2 gridPosition;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        vec2 extent = abs(gridPosition) / vec2(${(columns / 2).toFixed(2)}, ${(rows / 2).toFixed(2)});
        diffuseColor.a *= (1. - smoothstep(.25, 1., extent.x)) * (1. - smoothstep(.25, 1., extent.y));`);
    };
    material.customProgramCacheKey = () => `feathered-grid-${columns}-${rows}`;
  }
  const helper = new LineSegments(geometry, material);
  helper.renderOrder = 1;
  scene.add(helper);
  return {
    place(edge, layout, opacity = 1, x = 0, z = 0) {
      helper.visible = opacity > 0;
      helper.position.set(x, -edge * .0001, z);
      helper.scale.setScalar(edge);
      material.opacity = (.36 + layout * .16) * opacity;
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
    opacity(fraction) { material.opacity = .63 * fraction; },
    color(value) { material.color.set(value); },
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

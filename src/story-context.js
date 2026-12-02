import { BoxGeometry, CylinderGeometry, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D } from 'three';
import { iceFaces } from './season-materials.js';

const clamp = value => Math.min(1, Math.max(0, value));
const ease = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function createStoryContext(scene) {
  const group = new Object3D();
  scene.add(group);
  const transform = new Object3D();

  function instances(geometry, colors, capacity, Material = MeshBasicMaterial) {
    const pile = new InstancedMesh(geometry, colors.length === 1 ? new Material({ color: colors[0] })
      : colors.map(color => new Material({ color })), capacity);
    pile.frustumCulled = false;
    group.add(pile);
    return pile;
  }

  const deck = instances(new BoxGeometry(), iceFaces, 48);
  const roofGeometry = new CylinderGeometry(0.5, 0.5, 1, 3).rotateX(-Math.PI / 2);
  const roofs = instances(roofGeometry, [iceFaces[4]], 12, MeshLambertMaterial);
  const meshes = [deck, roofs];
  const neighbors = [
    [-2, -1.55, 1.15], [-0.7, -1.73, 1.8], [0.65, -1.7, 1.37], [2, -1.57, 1.2],
    [1.95, -0.23, 1.65], [2, 1.29, 0.92], [-2, -0.2, 0.82], [-1.95, 1.04, 1.34],
    [-0.6, 1.66, 0.68], [0.72, 1.64, 0.96],
  ];

  function place(mesh, x, y, z, width, height = width, depth = width) {
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    mesh.setMatrixAt(mesh.count++, transform.matrix);
  }

  function render(position, size, journey, residents, visibility) {
    const city = ease(journey - 1);
    meshes.forEach(mesh => { mesh.count = 0; });
    group.visible = visibility > 0 && city > 0;
    if (!group.visible) return;
    group.position.copy(position);
    group.scale.setScalar(size);
    place(deck, 0, -0.055, 0, 5.8 * city, 0.11 * city, 5.1 * city);
    neighbors.forEach(([x, z, height], index) => {
      const build = ease(city * 1.65 - index * 0.065);
      if (!build) return;
      place(deck, x, height * build / 2, z, 0.88, height * build, 0.8);
      place(roofs, x, (height + 0.1) * build, z, 1.04, 0.45 * build, 0.88);
    });
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    scene.remove(group);
    for (const mesh of meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
      for (const material of [mesh.material].flat()) material.dispose();
    }
  }

  return { render, dispose };
}

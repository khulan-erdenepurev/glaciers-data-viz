import { AmbientLight, DirectionalLight, MeshBasicMaterial } from 'three';

export const waterFaces = ['#236c98', '#236c98', '#89c3e7', '#15476c', '#3f8fbf', '#3f8fbf'];
export const iceFaces = ['#b6c8d2', '#b6c8d2', '#f0f7fb', '#95aab8', '#d7e6ef', '#d7e6ef'];

export function cubeFaceMaterials(colors = waterFaces) {
  return colors.map(color => new MeshBasicMaterial({ color }));
}

export function createSeasonMaterials() {
  return [cubeFaceMaterials(iceFaces), cubeFaceMaterials()];
}

export function addSeasonLights(scene) {
  const light = new DirectionalLight(0xffffff, 2.2);
  light.position.set(-5, 9, 6);
  scene.add(light, new AmbientLight(0xffffff, 1.15));
}

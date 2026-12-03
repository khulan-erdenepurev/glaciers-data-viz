import { AmbientLight, DirectionalLight, MeshBasicMaterial } from 'three';

export const waterFaces = ['#236c98', '#236c98', '#89c3e7', '#15476c', '#3f8fbf', '#3f8fbf'];
export const stockFaces = ['#174683', '#174683', '#3b73bc', '#092449', '#2b5f9f', '#2b5f9f'];
export const ablationFaces = ['#197796', '#197796', '#6eddf2', '#10485e', '#35b8d6', '#35b8d6'];
export const iceFaces = ['#b6c8d2', '#b6c8d2', '#f0f7fb', '#95aab8', '#d7e6ef', '#d7e6ef'];

export function cubeFaceMaterials(colors = waterFaces) {
  return colors.map(color => {
    const material = new MeshBasicMaterial({ color });
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 cellUv;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ncellUv = uv;');
      shader.fragmentShader = 'varying vec2 cellUv;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 cellEdge = min(cellUv, 1. - cellUv);
        float seam = min(cellEdge.x, cellEdge.y);
        diffuseColor.rgb *= mix(.63, 1., smoothstep(.006, .026, seam));`);
    };
    return material;
  });
}

export function createSeasonMaterials() {
  return [cubeFaceMaterials(iceFaces), cubeFaceMaterials(ablationFaces)];
}

export function addSeasonLights(scene) {
  const light = new DirectionalLight(0xffffff, 2.2);
  light.position.set(-5, 9, 6);
  scene.add(light, new AmbientLight(0xffffff, 1.15));
}

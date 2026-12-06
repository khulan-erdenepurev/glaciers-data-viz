import { AmbientLight, DirectionalLight, MeshBasicMaterial } from 'three';

export const waterFaces = ['#4d53c4', '#4d53c4', '#a5abff', '#30378b', '#7883f4', '#7883f4'];
export const stockFaces = ['#174683', '#174683', '#3b73bc', '#092449', '#2b5f9f', '#2b5f9f'];
export const ablationFaces = ['#197796', '#197796', '#6eddf2', '#10485e', '#35b8d6', '#35b8d6'];
export const iceFaces = ['#b6c8d2', '#b6c8d2', '#f0f7fb', '#95aab8', '#d7e6ef', '#d7e6ef'];

export function cubeFaceMaterials(colors = waterFaces, waterGlow) {
  return colors.map(color => {
    const material = new MeshBasicMaterial({ color });
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 cellUv;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ncellUv = uv;');
      if (waterGlow) shader.uniforms.waterGlow = waterGlow;
      shader.fragmentShader = 'varying vec2 cellUv;\n' + (waterGlow ? 'uniform float waterGlow;\n' : '') + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 cellEdge = min(cellUv, 1. - cellUv);
        float seam = min(cellEdge.x, cellEdge.y);
        float pixel = max(fwidth(cellUv.x), fwidth(cellUv.y));
        float edge = 1. - smoothstep(0., max(.02, pixel), seam);
        diffuseColor.rgb *= 1. - .25 * edge * (1. - smoothstep(.05, .24, pixel));
        ${waterGlow ? 'diffuseColor.rgb *= 1. + .012 * sin(6.2831853 * waterGlow - cellUv.y * 2.);' : ''}`);
    };
    if (waterGlow) material.customProgramCacheKey = () => 'quiet-water-glow';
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

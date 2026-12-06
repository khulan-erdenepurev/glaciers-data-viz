import { addCubeGrid, addPartialOutlines } from './grid-render.js';
import { residentCameraDistance, residentCameraHalfHeight, storyWaterRegion, viewDirection } from './camera-framing.js';
import { waterCubeEdge } from './measurement-scale.js';
import { reliefSections } from './aletsch-wire.js';
import { Scene, Group, PerspectiveCamera, BufferGeometry, Float32BufferAttribute, ShaderMaterial, DoubleSide,
  Mesh, LineSegments, LineBasicMaterial, Vector2, Vector3 } from 'three';
import relief from './assets/aletsch-relief.json' with { type: 'json' };
import { revealBetween as ease } from './narrative-handoff.js';

export const openingStops = ['opening','aletsch','storage','human-scale'];

export function mountPrologue(root, renderer, interaction, residentStage, formationMode) {
  const stage = root.querySelector('.relief-stage');
  const text = [...root.querySelectorAll('.opening-copy')];
  const scene = new Scene(), group = new Group();
  scene.add(group);
  const camera = new PerspectiveCamera(33, 1, .02, 150);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(relief.vertices.flat().map(v => v / 1000), 3));
  geometry.setIndex(relief.faces);
  const ice = new ShaderMaterial({
    side: DoubleSide, transparent: true, uniforms: { opacity: { value: 0 } },
    vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p; uniform float opacity;
      void main(){vec3 n=normalize(cross(dFdx(p),dFdy(p))); float l=abs(dot(n,normalize(vec3(-.65,.55,.32))));
      float h=p.y*16.; float contour=1.-smoothstep(0.,max(fwidth(h)*1.4,.025),abs(fract(h+.5)-.5));
      vec3 c=mix(vec3(.055,.19,.30),vec3(.62,.83,.92),l);
      gl_FragColor=vec4(mix(c,vec3(.83,.96,1.),contour*.56),opacity);}`,
  });
  const surface = new Mesh(geometry, ice);
  group.add(surface);
  const sectionGeometry = new BufferGeometry();
  const vertices = relief.vertices.map(vertex => vertex.map(metres => metres / 1000));
  sectionGeometry.setAttribute('position', new Float32BufferAttribute(reliefSections(vertices, relief.faces), 3));
  const wire = new LineBasicMaterial({ color: 0x79b2d6, transparent: true, depthWrite: false });
  const sections = new LineSegments(sectionGeometry, wire);
  group.add(sections);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const target = new Vector3(), direction = new Vector3(), anchor = new Vector3();
  const size = new Vector2();
  const bridgeScene = new Scene();
  const bridgeCamera = new PerspectiveCamera(33, 1, residentCameraDistance / 4, residentCameraDistance * 2);
  const bridgeTarget = new Vector3();
  const grid = addCubeGrid(bridgeScene, 21, 19, true);
  const outline = addPartialOutlines(bridgeScene, 1);
  outline.push(0, waterCubeEdge / 2, 0, waterCubeEdge);
  outline.finish();
  let current = null;
  const unsubscribe = interaction?.subscribe(() => { if (current !== null) render(current); });
  if (import.meta.hot) import.meta.hot.dispose(() => {
    unsubscribe?.();
    grid.dispose();
    outline.dispose();
    geometry.dispose();
    sectionGeometry.dispose();
    ice.dispose();
    wire.dispose();
  });
  return function update(progress) {
    current = progress;
    render(progress);
  };

  function render(progress) {
    root.hidden = progress === null;
    if(root.hidden) return;
    const t = reduced.matches ? Math.min(3, Math.round(progress)) : progress;
    text.forEach((el,i)=>{
      const alpha = i === 3
        ? ease(t, 2.42, 2.91) * (1 - ease(t, 3.32, 3.94))
        : ease(t,i-.65,i-.12)*(1-ease(t,i+.28,i+.83));
      el.style.opacity=alpha;
      el.inert=alpha<.5;
      el.style.visibility=alpha ? 'visible':'hidden';
      el.style.translate='0 '+(reduced.matches?0:(1-alpha)*9)+'px';
    });
    if (!renderer) return;
    const width=stage.clientWidth,height=stage.clientHeight;
    if(!width||!height)return;
    if(renderer.domElement.parentElement!==stage)stage.append(renderer.domElement);
    const canvas = renderer.domElement;
    canvas.style.width = canvas.style.height = '100%';
    renderer.getSize(size);
    if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
    renderer.setViewport(0, 0, width, height);
    camera.aspect=width/height;
    const enter=ease(t,1.1,2.15), depart=ease(t,2.15,3.8);
    const distance = (width < 650 ? 47 : 32) * (1 - enter) + 12 * enter - depart * 7;
    camera.position.set(distance * .22 + 2.2 * enter, distance * .76 - 5.8 * enter, distance);
    target.set(-2.4 * enter, -.6 * enter, -1.2 * enter);
    direction.copy(camera.position).sub(target);
    const radius = direction.length();
    camera.zoom = 1;
    camera.lookAt(target);
    interaction?.apply(camera, direction.normalize(), target, radius, radius * .31, width, height);
    camera.updateProjectionMatrix();
    group.rotation.y=-.48+.55*ease(t,.15,1.85);
    const bridge = reduced.matches ? 0 : ease(progress, 3.03, 4);
    const contraction = .06 ** bridge;
    group.scale.set(contraction, 1.6 * contraction, contraction);
    group.position.set(0, 0, 0);
    let region;
    if (bridge > 0) {
      const host = stage.getBoundingClientRect();
      const resident = residentStage.getBoundingClientRect();
      const view = storyWaterRegion(resident.width, resident.height);
      region = { x: resident.left + view.x - host.left,
        y: host.bottom - (resident.top + view.y + view.height),
        width: view.width, height: view.height };
      camera.updateMatrixWorld();
      // Follow the resident cell's screen position as the relief wire contracts.
      const depth = anchor.copy(target).project(camera).z;
      anchor.set(2 * (region.x + region.width / 2) / width - 1,
        2 * (region.y + region.height / 2) / height - 1, depth).unproject(camera);
      group.position.copy(anchor).multiplyScalar(bridge);
    }
    ice.uniforms.opacity.value=ease(t,.12,.9)*(1-ease(t,1.38,1.96));
    surface.visible = ice.uniforms.opacity.value > .001;
    wire.opacity = .43 * ease(t, 1.27, 1.98) * (1 - ease(t, 3.26, 3.94));
    sections.visible = wire.opacity > .001;
    canvas.dataset.openingBridge = bridge.toFixed(4);
    delete canvas.dataset.waterVolume;
    canvas.removeAttribute('data-water-filling');
    renderer.render(scene,camera);
    const gridOpacity = ease(bridge, .12, 1);
    if (gridOpacity && region.width && region.height) {
      const aspect = region.width / region.height;
      const half = residentCameraHalfHeight(waterCubeEdge, aspect);
      bridgeCamera.aspect = aspect;
      bridgeCamera.fov = 2 * Math.atan(half / residentCameraDistance) * 180 / Math.PI;
      bridgeCamera.zoom = 1;
      bridgeTarget.set(0, waterCubeEdge / 2, 0);
      bridgeCamera.position.copy(viewDirection).multiplyScalar(residentCameraDistance).add(bridgeTarget);
      bridgeCamera.lookAt(bridgeTarget);
      interaction?.apply(bridgeCamera, viewDirection, bridgeTarget, residentCameraDistance, half, region.width, region.height);
      bridgeCamera.updateProjectionMatrix();
      grid.place(waterCubeEdge, Number(formationMode.current === 'tower'), gridOpacity);
      outline.opacity(ease(bridge, .42, 1));
      // Both scenes use the same canvas. Draw the destination in the exact
      // viewport and camera it will inherit when the resident chapter activates.
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.setViewport(region.x, region.y, region.width, region.height);
      renderer.render(bridgeScene, bridgeCamera);
      renderer.setViewport(0, 0, width, height);
      renderer.autoClear = clear;
    }
  };
}

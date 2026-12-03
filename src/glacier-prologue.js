import { reliefSections } from './aletsch-wire.js';
import { Scene, Group, PerspectiveCamera, BufferGeometry, Float32BufferAttribute, ShaderMaterial, DoubleSide,
  Mesh, LineSegments, LineBasicMaterial, Vector3 } from 'three';
import relief from './assets/aletsch-relief.json' with { type: 'json' };
import { revealBetween as ease } from './narrative-handoff.js';

export const openingStops = ['opening','aletsch','storage','human-scale'];

export function mountPrologue(root, renderer, interaction) {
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
  const target = new Vector3(), direction = new Vector3();
  let current = null;
  const unsubscribe = interaction?.subscribe(() => { if (current !== null) render(current); });
  if (import.meta.hot) import.meta.hot.dispose(() => unsubscribe?.());
  return function update(progress) {
    current = progress;
    render(progress);
  };

  function render(progress) {
    root.hidden = progress === null;
    if(root.hidden) return;
    const t = reduced.matches ? Math.round(progress) : progress;
    text.forEach((el,i)=>{
      const alpha = ease(t,i-.65,i-.12)*(1-ease(t,i+.28,i+.83));
      el.style.opacity=alpha;
      el.inert=alpha<.5;
      el.style.visibility=alpha ? 'visible':'hidden';
      el.style.translate='0 '+(reduced.matches?0:(1-alpha)*9)+'px';
    });
    root.style.opacity=1-ease(progress,3.38,4);
    if(!renderer || progress>=3.55) return;
    const width=stage.clientWidth,height=stage.clientHeight;
    if(!width||!height)return;
    if(renderer.domElement.parentElement!==stage)stage.append(renderer.domElement);
    if(renderer.domElement.style.width !== width+'px' || renderer.domElement.style.height !== height+'px') renderer.setSize(width,height);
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
    group.scale.y=1.6;
    ice.uniforms.opacity.value=ease(t,.12,.9)*(1-ease(t,1.38,1.96));
    surface.visible = ice.uniforms.opacity.value > .001;
    wire.opacity = .43 * ease(t, 1.27, 1.98) * (1 - ease(t, 2.82, 3.57));
    sections.visible = wire.opacity > .001;
    renderer.render(scene,camera);
  };
}

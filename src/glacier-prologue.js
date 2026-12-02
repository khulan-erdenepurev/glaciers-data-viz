import { Scene, Group, PerspectiveCamera, BufferGeometry, Float32BufferAttribute, ShaderMaterial, DoubleSide,
  Mesh, BoxGeometry, EdgesGeometry, LineSegments, LineBasicMaterial } from 'three';
import relief from './assets/aletsch-relief.json' with { type: 'json' };
import { revealBetween as ease } from './narrative-handoff.js';

export const openingStops = ['opening','aletsch','storage','human-scale'];

export function mountPrologue(root, renderer) {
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
  group.add(new Mesh(geometry, ice));
  const box = new BoxGeometry(1,1,1), edges = new EdgesGeometry(box);
  const wire = new LineBasicMaterial({color:0x65bdf4, transparent:true});
  const lattice = new Group();
  for(const [x,y,z,s] of [[-5,2,-6,3.4],[4,-1,-3,2.7],[-2,-2,1,1.6],[6,3,3,2.5],[-6,0,5,2],[0,0,-9,2.1]]) {
    const cell = new LineSegments(edges,wire);
    cell.position.set(x,y,z); cell.scale.setScalar(s); lattice.add(cell);
  }
  scene.add(lattice);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  return function render(progress) {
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
    const distance=(width<650?47:32)*(1-enter)+4.7*enter-depart*2;
    camera.position.set(distance*.22,distance*.76-4.6*enter,distance);
    camera.lookAt(0,-enter,-1.2*enter); camera.updateProjectionMatrix();
    group.rotation.y=-.48+.55*ease(t,.15,1.85);
    group.scale.y=1.6;
    ice.uniforms.opacity.value=ease(t,.12,.9)*(1-ease(t,1.38,1.96));
    group.visible=ice.uniforms.opacity.value>.001;
    wire.opacity=.69*ease(t,1.35,1.99)*(1-ease(t,3.04,3.55));
    lattice.rotation.set(.07+.12*enter,.24+.17*depart,-.09);
    lattice.visible=wire.opacity>.001;
    renderer.render(scene,camera);
  };
}

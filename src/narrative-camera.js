import { MathUtils, OrthographicCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const homeAzimuth = new Vector3(0, 0, 1);
const up = new Vector3(0, 1, 0);

export function mountNarrativeCamera(canvas) {
  if (!canvas) return null;
  // The controls modify a normalized camera. The scroll scene retains ownership
  // of its camera framing and applies these offsets after computing each pose.
  const rig = new OrthographicCamera(-1, 1, 1, -1, .01, 10);
  rig.position.copy(homeAzimuth);
  const controls = new OrbitControls(rig);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.dampingFactor = .1;
  controls.minZoom = .4;
  controls.maxZoom = 8;
  controls.minPolarAngle = .025;
  controls.maxPolarAngle = Math.PI - .025;
  controls.maxTargetRadius = 3;
  controls.update();
  controls.saveState();

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const listeners = new Set();
  const buttons = [...document.querySelectorAll('[data-narrative-camera]')];
  let frame, active = false, engaged = false, viewportWidth = 0, viewportHeight = 0;
  const spherical = new Spherical();
  const offset = new Vector3();

  function render() {
    frame = undefined;
    if (!active) return;
    const changed = controls.update();
    if (changed) animate();
    for (const listener of listeners) listener();
  }
  function animate() {
    if (active && frame === undefined) frame = requestAnimationFrame(render);
  }
  controls.addEventListener('change', animate);

  function setEngaged(value) {
    engaged = value;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(value));
      button.textContent = value ? 'Exit camera mode' : 'Camera mode';
    }
    if (active) canvas.style.touchAction = value ? 'none' : 'pan-y';
  }
  for (const button of buttons) button.addEventListener('click', () => setEngaged(!engaged), { signal });

  // Leave the normal wheel event to the page. The mode also lets touch users
  // choose orbit/pinch explicitly without consuming their usual vertical swipe.
  canvas.addEventListener('wheel', event => {
    if (active && !engaged && !event.ctrlKey && !event.metaKey) event.stopImmediatePropagation();
  }, { capture: true, passive: true, signal });
  canvas.addEventListener('pointerdown', event => {
    if (active && event.pointerType === 'touch' && !engaged) event.stopImmediatePropagation();
  }, { capture: true, signal });
  document.addEventListener('keydown', event => {
    if (!active || event.key !== 'Escape') return;
    setEngaged(false);
  }, { signal });
  canvas.addEventListener('keydown', event => {
    if (!active) return;
    const pan = { ArrowLeft: [22, 0], ArrowRight: [-22, 0], ArrowUp: [0, 22], ArrowDown: [0, -22] }[event.key];
    if (event.shiftKey && pan) {
      event.preventDefault();
      controls.pan(...pan);
      animate();
      return;
    }
    const move = {
      ArrowLeft: () => controls.rotateLeft(.09),
      ArrowRight: () => controls.rotateLeft(-.09),
      ArrowUp: () => controls.rotateUp(.09),
      ArrowDown: () => controls.rotateUp(-.09),
      '+': () => controls.dollyIn(1.2),
      '=': () => controls.dollyIn(1.2),
      '-': () => controls.dollyOut(1.2),
    }[event.key];
    if (!move) return;
    event.preventDefault();
    move();
    animate();
  }, { signal });

  const resetButton = [...document.querySelectorAll('[data-narrative-reset]')];
  for (const button of resetButton) button.addEventListener('click', () => {
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.reset();
    controls.enableDamping = damping;
    animate();
  }, { signal });

  return {
    activate(value) {
      if (active !== value) {
        active = controls.enabled = value;
        if (value) controls.connect(canvas);
        else {
          controls.disconnect();
          delete canvas.dataset.narrativeCameraActive;
        }
        setEngaged(false);
      }
      if (!active) return;
      canvas.style.touchAction = engaged ? 'none' : 'pan-y';
      canvas.tabIndex = 0;
      canvas.removeAttribute('aria-hidden');
      canvas.dataset.narrativeCameraActive = '';
      canvas.setAttribute('aria-label', '3D view. Drag or use arrow keys to orbit. Shift to pan. Plus and minus zoom. Camera mode enables wheel and touch zoom.');
    },
    apply(camera, direction, target, distance, scale, width, height) {
      if (width !== viewportWidth || height !== viewportHeight) {
        viewportWidth = width;
        viewportHeight = height;
        rig.left = -width / height;
        rig.right = -rig.left;
        rig.updateProjectionMatrix();
      }
      spherical.setFromVector3(direction);
      const azimuth = spherical.theta;
      spherical.theta += controls.getAzimuthalAngle();
      // A full vertical gesture reaches either pole at any scroll pose.
      const polar = controls.getPolarAngle();
      const pitch = polar < Math.PI / 2
        ? spherical.phi * polar / (Math.PI / 2)
        : spherical.phi + (Math.PI - spherical.phi) * (polar / (Math.PI / 2) - 1);
      spherical.phi = MathUtils.clamp(pitch, .025, Math.PI - .025);
      spherical.radius = distance;
      target.add(offset.copy(controls.target).applyAxisAngle(up, azimuth).multiplyScalar(scale));
      camera.position.setFromSpherical(spherical).add(target);
      camera.lookAt(target);
      camera.zoom *= rig.zoom;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      lifetime.abort();
      cancelAnimationFrame(frame);
      if (active) controls.dispose();
    },
  };
}

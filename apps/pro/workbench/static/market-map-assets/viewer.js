import * as THREE from './vendor/build/three.module.js';
import { OrbitControls } from './vendor/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/examples/jsm/loaders/GLTFLoader.js';

let active = null;

function dispose() {
  if (!active) return;
  cancelAnimationFrame(active.frame);
  active.resize?.disconnect();
  active.controls.dispose();
  active.renderer.dispose();
  active.renderer.domElement.remove();
  active = null;
}

function mount() {
  dispose();
  const host = document.querySelector('#model-viewer');
  const preview = document.querySelector('.model-preview');
  if (!host) return;
  try {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(10, -13, 11);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.45;
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0.65);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.enablePan = false;
    controls.minDistance = 9;
    controls.maxDistance = 30;
    controls.minPolarAngle = 0.45;
    controls.maxPolarAngle = 1.35;
    controls.update();
    scene.add(new THREE.AmbientLight(0xffffff, 2.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.5);
    key.position.set(5, -7, 12);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xd9e4e5, 1.2);
    fill.position.set(-6, 5, 8);
    scene.add(fill);

    const resize = new ResizeObserver(() => {
      if (!host.isConnected) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resize.observe(host);
    active = { scene, camera, renderer, controls, resize, frame: 0, host };
    const loop = () => {
      if (!active || active.host !== host) return;
      controls.update();
      renderer.render(scene, camera);
      active.frame = requestAnimationFrame(loop);
    };
    loop();
    new GLTFLoader().load('/market-map-assets/clinic-street-concept.glb', gltf => {
      if (!active || active.host !== host) return;
      scene.add(gltf.scene);
      if (preview) preview.hidden = true;
      host.dataset.loaded = 'true';
    }, undefined, err => {
      host.dataset.error = '模型文件读取失败，显示 Blender 预览图';
      console.error('Blender model load failed', err);
    });
  } catch (err) {
    host.dataset.error = '当前浏览器无法启用 WebGL，显示 Blender 预览图';
    console.error('3D viewer unavailable', err);
  }
}

window.mountStoreModel = mount;
window.disposeStoreModel = dispose;
window.turnStoreModel = radians => {
  if (!active) return;
  const { camera, controls } = active;
  const offset = camera.position.clone().sub(controls.target);
  offset.applyAxisAngle(new THREE.Vector3(0, 0, 1), radians);
  camera.position.copy(controls.target).add(offset);
  controls.update();
};
window.resetStoreModel = () => {
  if (!active) return;
  active.camera.position.set(10, -13, 11);
  active.controls.target.set(0, 0, 0.65);
  active.controls.update();
};

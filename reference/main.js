import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Same order as the variants inside the .glb. Classic is the default.
const FLAVORS = [
  { name: 'Classic',     bg: '#14160a', pop: '#d8ff2e' },
  { name: 'Blue Razz',   bg: '#003f8a', pop: '#ff4fa3' },
  { name: 'Fruit Punch', bg: '#8a004a', pop: '#4dffa8' },
  { name: 'Grape',       bg: '#1b062b', pop: '#ffd83d' },
];

const stage = document.querySelector('.stage');
const title = document.getElementById('name');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // light enough for integrated graphics
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
camera.position.z = 0.78;

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const spinner = new THREE.Group(); // spins around the can's own centre
const mover = new THREE.Group();   // slides left and right
mover.add(spinner);
scene.add(mover);

const gltf = await new GLTFLoader().loadAsync('neon-bolt-can.glb');
const model = gltf.scene;
model.position.sub(new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()));
spinner.add(model);

let label;
model.traverse((o) => { if (o.isMesh && o.material.name.startsWith('Label')) label = o; });

// Material 0 is the metal, materials 1-4 are the four wrappers.
const wraps = await Promise.all(FLAVORS.map((_, i) => gltf.parser.getDependency('material', i + 1)));
for (const m of wraps) {
  m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  renderer.initTexture(m.map); // upload now, so the first swap does not stutter
}

function apply(i) {
  label.material = wraps[i];
  title.textContent = FLAVORS[i].name;
  title.style.color = FLAVORS[i].pop;
  document.body.style.backgroundColor = FLAVORS[i].bg;
}

const wanted = () => Math.max(0, Math.min(FLAVORS.length - 1, Math.round(scrollY / innerHeight)));
let current = wanted();
apply(current);
let move = null; // the swap in progress

// Drag sideways to turn the can and read the back.
let drag = 0, lastX = null;
addEventListener('pointerdown', (e) => { lastX = e.clientX; });
addEventListener('pointermove', (e) => {
  if (lastX === null) return;
  drag += (e.clientX - lastX) * 0.01;
  lastX = e.clientX;
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { lastX = null; });

const ease = (t) => t * t * (3 - 2 * t);

renderer.setAnimationLoop((now) => {
  const next = wanted();
  if (!move && next !== current) {
    move = { to: next, dir: Math.sign(next - current), start: now, swapped: false };
    drag = 0;
  }

  let x = 0, spin = 0;
  if (move) {
    const t = reduced ? 1 : Math.min((now - move.start) / 800, 1);
    const off = camera.position.z * Math.tan(THREE.MathUtils.degToRad(15)) * camera.aspect + 0.12;
    if (t >= 0.5 && !move.swapped) { apply(move.to); current = move.to; move.swapped = true; }
    if (t < 0.5) {               // old can leaves
      const k = ease(t * 2);
      x = -move.dir * off * k;
      spin = -move.dir * Math.PI * k;
    } else {                     // new can arrives
      const k = ease((t - 0.5) * 2);
      x = move.dir * off * (1 - k);
      spin = move.dir * Math.PI * (1 - k);
    }
    if (t === 1) move = null;
  }

  mover.position.x = x;
  spinner.rotation.y = spin + drag + (reduced ? 0 : Math.sin(now / 1400) * 0.12);
  renderer.render(scene, camera);
});

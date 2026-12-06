/*
 * On the body, in three dimensions.
 *
 * A real muscle mesh (203 superficial muscles, pruned from the open
 * BodyParts3D / Z-Anatomy atlas, CC BY-SA 4.0) lit on a small stage inside the
 * card. The caller passes the verdicts; this module only draws them.
 *
 * window.FAST3D.mount(host, { regions, side, onFail }) -> handle
 *   regions: [{ slug, status }] with status in green | amber | red | grey
 *   side:    'front' | 'back'
 *   onFail:  called if the model cannot load, so the caller can fall back
 */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/jsm/libs/meshopt_decoder.module.js';

const MODEL = '/static/models/muscles.glb';

const COLOUR = { green: 0x3fe0a8, amber: 0xf6b73c, red: 0xf2505f, grey: 0x7a7885 };
// A neutral, slightly cool stone. It used to be warm beige, which put the body
// and the amber of a medium-fatigue muscle within a few degrees of hue: the two
// read as one colour at card size. Cool grey leaves the three signal colours as
// the only warm or saturated notes on the figure.
const STONE = 0x9aa0aa;

/* The atlas models the face muscle by muscle, which reads as a skull at card
 * size, so the face is dropped and one smooth form is fitted to its extent. */
const FACE = /(frontalis|temporalis|masseter|orbicularis|zygomaticus|risorius|mentalis|nasalis|procerus|depressor anguli|depressor labii|levator labii)/i;

let modelPromise = null;
let active = null;   // one live scene at a time: contexts are expensive
function loadModel() {
  if (!modelPromise) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    modelPromise = new Promise((resolve, reject) => {
      loader.load(MODEL, resolve, undefined, reject);
    });
  }
  return modelPromise;
}

function smoothHead(box, material) {
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const geo = new THREE.SphereGeometry(1, 36, 26);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i); let y = pos.getY(i); let z = pos.getZ(i);
    if (y < 0) { const k = 1 + y * 0.42; x *= k; z *= k * 0.94; }
    y = Math.max(y, -0.82);
    z = z * 0.94 - 0.04;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  const head = new THREE.Mesh(geo, material);
  head.scale.set(size.x * 0.52, size.y * 0.6, size.z * 0.56);
  head.position.set(centre.x, centre.y + size.y * 0.06, centre.z + size.z * 0.04);
  return head;
}

export function mount(host, opts = {}) {
  const regions = new Map((opts.regions || []).map((r) => [r.slug, r.status]));
  let side = opts.side === 'back' ? 'back' : 'front';
  let target = side === 'back' ? Math.PI : 0;
  let current = target;
  let destroyed = false;
  let running = true;
  const onVisibility = () => { running = !document.hidden; };
  let ready = false;
  let visibility = null;

  if (active && active.destroy) { try { active.destroy(); } catch (e) { /* ignore */ } }
  active = null;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  const describe = () => {
    const named = [...regions.entries()].map(([slug, status]) => `${slug} ${status}`).join(', ');
    canvas.setAttribute('aria-label', `Body, ${side} view. ${named}.`);
  };
  describe();
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  host.append(canvas);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    canvas.remove();
    if (opts.onFail) opts.onFail(e);
    return { setSide() {}, focus() { return false; }, destroy() {}, ready: false };
  }
  const ratio = () => {
    const r = host.getBoundingClientRect();
    const css = Math.max(1, r.width * r.height);
    // keep the drawing buffer under ~1.2 megapixels whatever the window is
    return Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1_200_000 / css));
  };
  renderer.setPixelRatio(ratio());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 2 / 3, 0.1, 40);
  camera.position.set(0, 0.88, 4.62);

  const key = new THREE.DirectionalLight(0xffead2, 2.9);
  key.target.position.set(0, 0.85, 0);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9cc2ff, 1.5);
  rim.target.position.set(0, 0.85, 0);
  scene.add(rim, rim.target);
  scene.add(new THREE.HemisphereLight(0x41474f, 0x0e1013, 0.3));

  const figure = new THREE.Group();
  scene.add(figure);

  // Standard rather than Physical: a matte stone gains nothing from clearcoat
  // and sheen, and the physical shader was heavy enough to lose the tab on a
  // software renderer.
  const stone = new THREE.MeshStandardMaterial({
    color: STONE, roughness: 0.86, metalness: 0.02,
  });
  const statusMat = {};
  for (const [k, hex] of Object.entries(COLOUR)) {
    statusMat[k] = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex).multiplyScalar(0.95), roughness: 0.5, metalness: 0,
      emissive: new THREE.Color(hex), emissiveIntensity: 0.22,
    });
  }

  const slugMat = new Map();
  let focus = null;
  const applyFocus = () => {
    for (const [slug, m] of slugMat) {
      m.emissiveIntensity = slug === focus ? 0.65 : m.userData.base;
    }
    if (reduce && ready) draw();
  };

  const setSize = () => {
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(ratio());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  loadModel().then((gltf) => {
    if (destroyed) return;
    const root = gltf.scene;
    figure.add(root);

    // fit the body to the frame, feet on the floor
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const s = 1.70 / size.y;
    root.scale.setScalar(s);
    root.position.set(-centre.x * s, -box.min.y * s, -centre.z * s);

    const head = new THREE.Box3();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const label = (/^mesh_/i.test(o.name) && o.parent && o.parent.name ? o.parent.name : o.name) || '';
      const name = label.replace(/_/g, ' ');
      if (FACE.test(name)) { head.expandByObject(o); o.visible = false; return; }
      o.userData.slug = null;
      o.material = stone;
      const match = [...regions.entries()].find(([slug]) => {
        const info = REGION_TEST[slug];
        return info && info.test(name);
      });
      if (match) {
        // one material per region, so a single muscle can be emphasised
        const [slug, status] = match;
        if (!slugMat.has(slug)) {
          const m = (statusMat[status] || stone).clone();
          m.userData.base = m.emissiveIntensity;
          slugMat.set(slug, m);
        }
        o.material = slugMat.get(slug);
      }
    });
    if (!head.isEmpty()) figure.add(smoothHead(head, stone));

    setSize();
    ready = true;
    // Reduced motion is a still picture: one frame, drawn after the mesh lands.
    if (reduce) { figure.rotation.y = current; draw(); }
    if (opts.onReady) opts.onReady();
  }).catch((error) => {
    if (destroyed) return;
    window.__3dError = String((error && error.message) || error);
    if (opts.onFail) opts.onFail(error);
  });

  // The model carries 203 meshes; at this size the card can afford 30 fps.
  const FRAME = 1000 / 30;
  let last = 0;
  const t0 = performance.now();
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw() {
    key.position.set(camera.position.x - 2.8, 2.30, camera.position.z - 0.6);
    rim.position.set(camera.position.x + 2.4, 1.70, -2.0);
    renderer.render(scene, camera);
  }

  if (!reduce) {
    if ('IntersectionObserver' in window) {
      visibility = new IntersectionObserver(([e]) => { running = e.isIntersecting; }, { threshold: 0.05 });
      visibility.observe(host);
    }
    document.addEventListener('visibilitychange', onVisibility);
    requestAnimationFrame(function frame(now) {
      if (destroyed) return;
      requestAnimationFrame(frame);
      if (!running) return;
      now = now || performance.now();
      if (now - last < FRAME) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000;
      current += (target - current) * Math.min(1, dt * 6);
      if (Math.abs(target - current) < 0.002) current = target;
      figure.rotation.y = current + Math.sin(t * 0.18) * 0.015;
      draw();
    });
  }

  // Follow the container, not the window: the card changes width on its own.
  const resize = () => { setSize(); if (ready) draw(); };
  const watcher = new MutationObserver(() => {
    if (!host.isConnected) { try { api.destroy(); } catch (e) { /* ignore */ } }
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  const ro = 'ResizeObserver' in window ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(host); else window.addEventListener('resize', resize);

  const api = {
    get ready() { return ready; },
    setSide(next) {
      side = next === 'back' ? 'back' : 'front';
      target = side === 'back' ? Math.PI : 0;
      describe();
      if (reduce) { current = target; figure.rotation.y = target; draw(); }
    },
    // Emphasise one region (or none). Returns false if the scene has no such muscle.
    focus(slug) {
      if (slug && !slugMat.has(slug)) return false;
      focus = slug || null;
      applyFocus();
      return true;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      watcher.disconnect();
      if (visibility) visibility.disconnect();
      if (active === api) active = null;
      document.removeEventListener('visibilitychange', onVisibility);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
      scene.clear();
      for (const m of Object.values(statusMat)) m.dispose();
      stone.dispose();
      for (const m of slugMat.values()) m.dispose();
      renderer.dispose();
      // Without this the context lives until garbage collection, and a page that
      // remounts the map often reaches the browser's limit of about sixteen.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  active = api;
  return api;
}

/* Which mesh belongs to which region slug. The names come from the atlas. */
const REGION_TEST = {
  'outer-quad': /vastus lateralis/i,
  'inner-quad': /vastus medialis/i,
  quadriceps: /rectus femoris/i,
  tibialis: /tibialis anterior/i,
  hamstring: /(biceps femoris|semitendinosus)/i,
  calves: /(gastrocnemius|soleus)/i,
  gluteal: /gluteus maximus/i,
  deltoids: /deltoid/i,
  biceps: /biceps brachii/i,
  triceps: /triceps brachii/i,
  forearm: /(brachioradialis|flexor carpi|extensor carpi)/i,
  hands: /(palmaris brevis|abductor pollicis brevis)/i,
};

window.FAST3D = { mount, preload: loadModel };

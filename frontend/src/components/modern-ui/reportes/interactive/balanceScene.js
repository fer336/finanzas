// three.js renderer for the interactive monthly report. Loaded on demand (dynamic
// import) so the main bundle never carries three.js. The React view owns the data
// and the HTML; this module only draws bars and reports pointer picks.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const GROW_MS = 900;
const STAGGER_MS = 60;
const easeOutQuart = (t) => 1 - (1 - t) ** 4;

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}

/** Theme colours from the CSS tokens, so the scene follows light and dark mode. */
function readColors() {
  const css = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => {
    const value = css.getPropertyValue(name).trim();
    try {
      return new THREE.Color(value || fallback);
    } catch {
      return new THREE.Color(fallback);
    }
  };
  return {
    income: pick('--success', '#4e913f'),
    expense: pick('--destructive', '#d33e48'),
    result: pick('--primary', '#c7f57a'),
    platform: pick('--card', '#151814'),
    grid: pick('--border', '#2d332c'),
    label: pick('--muted-foreground', '#8d9689'),
    text: pick('--foreground', '#eef1e8'),
  };
}

/** Name tag floating over a bar; always faces the camera. */
function barLabel(text, color) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '600 44px system-ui, sans-serif';
  ctx.font = font;
  const label = text.length > 18 ? `${text.slice(0, 17)}…` : text;
  canvas.width = Math.ceil(ctx.measureText(label).width) + 24;
  canvas.height = 64;
  ctx.font = font;
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 12, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  const h = 0.32;
  sprite.scale.set((canvas.width / canvas.height) * h, h, 1);
  return sprite;
}

function floorLabel(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.font = '600 52px system-ui, sans-serif';
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 8, 48);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.45),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/**
 * @param {HTMLElement} container element the canvas is appended to
 * @param {{ model, reducedMotion?: boolean, onSelect?: (id) => void, onHover?: (pick|null) => void }} options
 */
export function createBalanceScene(container, { model, reducedMotion = false, onSelect, onHover }) {
  const colors = readColors();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reducedMotion;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI / 2.15;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(6, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const world = new THREE.Group();
  scene.add(world);
  const disposables = [];
  const track = (...items) => { disposables.push(...items); return items[0]; };

  let bars = []; // { id, mesh, tag, target, delay }
  let hovered = null;
  let selected = null;
  let startedAt = performance.now();

  function paint(entry) {
    const mat = entry.mesh.material;
    const active = entry.id === selected;
    const hot = entry.id === hovered;
    mat.emissive.copy(mat.color).multiplyScalar(active ? 0.45 : hot ? 0.25 : 0);
    entry.mesh.position.y = entry.mesh.scale.y / 2 + (active ? 0.08 : 0);
    entry.tag.position.y = entry.mesh.scale.y + 0.32 + (active ? 0.08 : 0);
  }

  let current = null;
  function build(next, { keepGrowth = false } = {}) {
    current = next;
    world.clear();
    disposables.splice(0).forEach((d) => d.dispose());
    bars = [];

    const depth = 4.6;
    const width = next.width + 3.4;
    const platform = new THREE.Mesh(
      track(new THREE.BoxGeometry(width, 0.16, depth)),
      track(new THREE.MeshStandardMaterial({ color: colors.platform, roughness: 0.9 })),
    );
    platform.position.set(next.result.x / 2 - 0.2, -0.08, 0);
    platform.receiveShadow = true;
    world.add(platform);

    const grid = new THREE.GridHelper(Math.max(width, depth), 12, colors.grid, colors.grid);
    grid.position.set(platform.position.x, 0.002, 0);
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    track(grid.geometry, grid.material);
    world.add(grid);

    const leftEdge = platform.position.x - width / 2 + 0.3;
    for (const [text, z] of [['Ingresos', -2.05], ['Gastos', 2.05]]) {
      const label = floorLabel(text, colors.label);
      label.position.set(leftEdge + 1.2, 0.01, z);
      track(label.geometry, label.material, label.material.map);
      world.add(label);
    }

    const geometry = track(new THREE.BoxGeometry(0.72, 1, 0.72));
    const all = [...next.bars, next.result.total !== 0 ? next.result : null].filter(Boolean);
    all.forEach((bar, index) => {
      const color = bar.kind === 'ingreso' ? colors.income
        : bar.kind === 'gasto' ? colors.expense
          : bar.negative ? colors.expense : colors.result;
      const material = track(new THREE.MeshStandardMaterial({
        color, roughness: 0.45, metalness: 0.05, emissive: new THREE.Color(0x000000),
      }));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.position.set(bar.x, 0, bar.z);
      mesh.scale.y = reducedMotion ? bar.height : 0.001;
      mesh.userData.id = bar.id;
      world.add(mesh);
      const tag = barLabel(bar.nombre, colors.text);
      tag.position.set(bar.x, 0.3, bar.z);
      track(tag.material, tag.material.map);
      world.add(tag);
      bars.push({ id: bar.id, mesh, tag, target: bar.height, delay: index * STAGGER_MS });
    });
    bars.forEach(paint);

    // Frame the whole month, tallest bar included.
    const tallest = Math.max(1, ...all.map((b) => b.height)) + 0.6;
    const radius = Math.hypot(width / 2, depth / 2, tallest / 2);
    // Fit the bounding sphere in the narrower of the vertical and horizontal fields of view.
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const fitDistance = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 0.92;
    const direction = new THREE.Vector3(0.45, 0.55, 1).normalize();
    controls.target.set(platform.position.x, tallest * 0.38, 0);
    camera.position.copy(controls.target).addScaledVector(direction, fitDistance);
    controls.minDistance = radius * 0.8;
    controls.maxDistance = fitDistance * 2.2;
    controls.update();
    if (!keepGrowth) startedAt = performance.now();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    const ratioChanged = Math.abs(camera.aspect - w / h) > 0.01;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (ratioChanged && current) build(current, { keepGrowth: true });
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(bars.map((b) => b.mesh), false)[0];
    return hit ? hit.object.userData.id : null;
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return;
    const id = pick(event);
    if (id !== hovered) {
      hovered = id;
      bars.forEach(paint);
      renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
    }
    const rect = container.getBoundingClientRect();
    onHover?.(id ? { id, x: event.clientX - rect.left, y: event.clientY - rect.top } : null);
  }
  function onPointerLeave() {
    hovered = null;
    bars.forEach(paint);
    onHover?.(null);
  }
  let down = null;
  function onPointerDown(event) { down = { x: event.clientX, y: event.clientY }; }
  function onPointerUp(event) {
    if (!down) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (moved > 6) return; // that was a drag to rotate
    const id = pick(event);
    if (id) onSelect?.(id);
  }
  const canvas = renderer.domElement;
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);

  renderer.setAnimationLoop(() => {
    const elapsed = performance.now() - startedAt;
    for (const bar of bars) {
      if (reducedMotion) continue;
      const t = Math.min(1, Math.max(0, (elapsed - bar.delay) / GROW_MS));
      bar.mesh.scale.y = Math.max(0.001, bar.target * easeOutQuart(t));
      paint(bar);
    }
    controls.update();
    renderer.render(scene, camera);
  });

  try {
    resize();
    build(model);
  } catch (error) {
    // Do not leave a half-built canvas and a live WebGL context behind.
    renderer.setAnimationLoop(null);
    observer.disconnect();
    controls.dispose();
    disposables.splice(0).forEach((d) => d.dispose());
    renderer.dispose();
    renderer.domElement.remove();
    throw error;
  }

  return {
    setModel(next) {
      selected = null;
      hovered = null;
      build(next);
    },
    select(id) {
      selected = id;
      bars.forEach(paint);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposables.splice(0).forEach((d) => d.dispose());
      renderer.dispose();
      canvas.remove();
    },
  };
}

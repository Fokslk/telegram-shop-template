import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lightweight Three.js hero background: floating particles and wireframe shapes.
 * - pixel ratio capped at 2
 * - pauses when the canvas leaves the viewport or the tab is hidden
 * - safe no-op if WebGL is unavailable
 */
export function initHeroScene(canvas) {
  const noop = { destroy() {} };
  if (!canvas) return noop;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return noop;

  const container = canvas.parentElement;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
  } catch {
    return noop;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
  camera.position.set(0, 0, 9);

  const isSmall = window.innerWidth < 720;
  const count = isSmall ? 42 : 84;
  const rand = mulberry32(20261218);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#c6f94d'),
    new THREE.Color('#9a8cff'),
    new THREE.Color('#f5f6f0'),
  ];
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (rand() - 0.5) * 19;
    positions[i * 3 + 1] = (rand() - 0.5) * 9;
    positions[i * 3 + 2] = -2 - rand() * 6;
    const color = palette[i % palette.length];
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  const pointsGeo = new THREE.BufferGeometry();
  pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pointsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const pointsMat = new THREE.PointsMaterial({
    size: isSmall ? 0.085 : 0.075,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(pointsGeo, pointsMat);
  scene.add(points);

  const shellGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0x9a8cff,
    wireframe: true,
    transparent: true,
    opacity: 0.16,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.set(3.1, 0.2, -1.5);
  scene.add(shell);

  const ringGeo = new THREE.TorusGeometry(1.5, 0.014, 8, 96);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xc6f94d,
    transparent: true,
    opacity: 0.4,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(-3.4, -0.5, -1);
  ring.rotation.x = 1.05;
  scene.add(ring);

  function resize() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function renderAt(time) {
    const t = time || 0;
    points.rotation.y = t * 0.02;
    points.rotation.x = Math.sin(t * 0.16) * 0.06;
    shell.rotation.y = t * 0.1;
    shell.rotation.x = 0.2 + t * 0.04;
    ring.rotation.z = t * 0.16;
    camera.position.x = Math.sin(t * 0.08) * 0.35;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }

  let destroyed = false;
  let inViewport = true;
  let running = false;
  let raf = 0;
  const start = performance.now();

  function frame(now) {
    if (destroyed || !running) {
      raf = 0;
      return;
    }
    renderAt((now - start) / 1000);
    raf = requestAnimationFrame(frame);
  }

  function sync() {
    const shouldRun = !destroyed && inViewport && !document.hidden;
    if (shouldRun && !running) {
      running = true;
      if (!raf) raf = requestAnimationFrame(frame);
    } else if (!shouldRun && running) {
      running = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }
  }

  resize();
  renderAt(0);

  const resizeObserver = new ResizeObserver(() => {
    resize();
    if (!running) renderAt((performance.now() - start) / 1000);
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      inViewport = entries.some((entry) => entry.isIntersecting);
      sync();
    },
    { threshold: 0.01 }
  );
  intersectionObserver.observe(container);

  const onVisibility = () => sync();
  document.addEventListener('visibilitychange', onVisibility);
  sync();

  return {
    destroy() {
      destroyed = true;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      pointsGeo.dispose();
      pointsMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
    },
  };
}

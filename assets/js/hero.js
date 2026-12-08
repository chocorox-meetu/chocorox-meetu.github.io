// Chocorox hero: Meetu's logo as glossy 3D letters.
// The colour split of the logo (magenta over chocolate) is a live liquid line in the shader.
// Scrolling "dips" the letters, then chocolate floods the screen and pours into the next section.
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const hex = (h) => new THREE.Color(h); // THREE converts sRGB hex to linear for lit materials
const raw = (h) => { const c = parseInt(h.slice(1), 16); return new THREE.Vector3(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255); };

export async function createHero({ canvas, logoUrl, isMobile = false, reducedMotion = false }) {
  const data = await fetch(logoUrl).then((r) => { if (!r.ok) throw new Error('logo data'); return r.json(); });

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 1.85));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.03).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 120);
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(-6, 8, 10); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffe6f1, 0.9); rim.position.set(8, -3, -6); scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));

  // ---------- Shared uniforms ----------
  const U = {
    uTime: { value: 0 },
    uDip: { value: 0 },          // 0 = logo as printed, 1 = fully dipped in chocolate
    uTop: { value: data.height / 2 },
    uBottom: { value: -data.height / 2 },
    uMag: { value: hex('#cc5a92') },
    uPlum: { value: hex('#55343f') },
    uLime: { value: hex('#c9bf45') },
  };

  const makeMaterial = (piece) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.42, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.22, envMapIntensity: 0.42,
    });
    const own = { uRest: { value: new THREE.Vector3() }, uSplit: { value: data.split[String(piece.line)] }, uIsLime: { value: piece.kind === 'lime' ? 1 : 0 } };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRest;\nvarying vec3 vLogo;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLogo = position + uRest;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uTime, uDip, uTop, uBottom, uSplit, uIsLime;
uniform vec3 uMag, uPlum, uLime;
varying vec3 vLogo;
float choc = 0.0;`)
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
float wave = sin(vLogo.x * 2.1 + uTime * 1.5) * 0.03 + sin(vLogo.x * 5.7 - uTime * 1.05) * 0.014;
float dipLevel = mix(uBottom - 0.5, uTop + 0.7, uDip) + wave * 2.2;
float level = uIsLime > 0.5 ? dipLevel : max(uSplit + wave, dipLevel);
float aa = fwidth(vLogo.y) * 1.2 + 0.002;
choc = 1.0 - smoothstep(level - aa, level + aa, vLogo.y);
vec3 base = mix(uMag, uLime, uIsLime);
// a thin glossy lip where the chocolate meets the colour
float lip = (1.0 - smoothstep(0.0, 0.05, abs(vLogo.y - level))) * 0.18;
vec3 col = mix(base, uPlum, choc) + lip * vec3(1.0, 0.86, 0.92);
vec4 diffuseColor = vec4(col, opacity);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, choc);');
    };
    m.customProgramCacheKey = () => 'chocorox-dip';
    return { material: m, own };
  };

  // ---------- Letters ----------
  const logo = new THREE.Group();
  scene.add(logo);
  const pieces = [];
  const depth = 0.62;
  const extrude = { depth, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: isMobile ? 3 : 5, curveSegments: 1, steps: 1 };
  data.pieces.forEach((p, i) => {
    const shape = new THREE.Shape(p.outer.map(([x, y]) => new THREE.Vector2(x, y)));
    p.holes.forEach((h) => shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
    const geo = new THREE.ExtrudeGeometry(shape, extrude);
    geo.computeBoundingBox();
    const c = new THREE.Vector3(); geo.boundingBox.getCenter(c);
    geo.translate(-c.x, -c.y, -depth / 2);
    const { material, own } = makeMaterial(p);
    own.uRest.value.set(c.x, c.y, 0);
    const mesh = new THREE.Mesh(geo, material);
    const pivot = new THREE.Group();
    pivot.position.set(c.x, c.y, 0);
    pivot.add(mesh);
    logo.add(pivot);
    mesh.userData.index = i;
    pieces.push({ pivot, mesh, rest: pivot.position.clone(), rx: 0, ry: 0, z: 0, vrx: 0, vry: 0, vz: 0, phase: Math.random() * Math.PI * 2 });
  });

  // ---------- Crumbs ----------
  const crumbCount = reducedMotion ? 0 : (isMobile ? 55 : 120);
  const crumbGeo = new THREE.IcosahedronGeometry(1, 0);
  {
    const pos = crumbGeo.attributes.position;
    const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = 0.72 + hash(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100)) * 0.5;
      pos.setXYZ(i, x * k, y * k, z * k);
    }
    crumbGeo.computeVertexNormals();
  }
  const crumbMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: true, envMapIntensity: 0.6 });
  const crumbs = new THREE.InstancedMesh(crumbGeo, crumbMat, Math.max(crumbCount, 1));
  crumbs.count = crumbCount;
  crumbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const palette = ['#d9a86c', '#c88a45', '#e7c48f', '#8a5a36', '#5b3a29', '#f0dcb4'].map(hex);
  const C = [];
  for (let i = 0; i < crumbCount; i++) {
    const s = 0.035 + Math.pow(Math.random(), 2.6) * 0.13;
    C.push({
      x: 0, y: 0, z: -10 + Math.pow(Math.random(), 0.7) * 11.5,
      vx: 0, vy: -(0.18 + Math.random() * 0.45), sx: s * (0.8 + Math.random() * 0.5), sy: s * (0.6 + Math.random() * 0.5), sz: s,
      rx: Math.random() * 6, ry: Math.random() * 6, wr: (Math.random() - 0.5) * 1.6, seed: Math.random() * 10,
    });
    crumbs.setColorAt(i, palette[Math.floor(Math.random() * palette.length)]);
  }
  if (crumbCount) { crumbs.instanceColor.needsUpdate = true; scene.add(crumbs); }

  // ---------- Chocolate flood (screen-space) ----------
  const floodScene = new THREE.Scene();
  const floodCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const floodMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uLevel: { value: -0.2 }, uTime: U.uTime, uAspect: { value: 1 },
      uChoc: { value: raw('#33202a') }, uSurface: { value: raw('#55343f') }, uHi: { value: raw('#cc5a92') },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      precision highp float;
      uniform float uLevel, uTime, uAspect; uniform vec3 uChoc, uSurface, uHi; varying vec2 vUv;
      void main(){
        float x = vUv.x * uAspect;
        float amp = 0.018 + 0.03 * smoothstep(0.0, 0.5, uLevel) * (1.0 - smoothstep(0.8, 1.1, uLevel));
        float w = sin(x * 2.6 + uTime * 1.3) * amp + sin(x * 6.9 - uTime * 2.0) * amp * 0.38 + sin(x * 1.1 + uTime * 0.6) * amp * 0.9;
        float d = (uLevel + w) - vUv.y;
        float aa = fwidth(vUv.y) * 1.5;
        float a = smoothstep(-aa, aa, d);
        if (a <= 0.0) discard;
        vec3 col = mix(uSurface, uChoc, smoothstep(0.0, 0.22, d));
        col += uHi * (1.0 - smoothstep(0.0, 0.01, abs(d - 0.012))) * 0.22;
        gl_FragColor = vec4(col, a);
      }`,
  });
  floodScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), floodMat));

  // ---------- Layout ----------
  let W = 1, H = 1, baseDist = 30, viewW = 10, viewH = 6;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    const portrait = W / H < 0.9;
    const frac = portrait ? 0.8 : 0.5;
    const dW = data.width / (frac * 2 * tanHalf * camera.aspect);
    const dH = data.height / ((portrait ? 0.42 : 0.6) * 2 * tanHalf);
    baseDist = Math.max(dW, dH);
    camera.position.set(0, 0, baseDist);
    camera.updateProjectionMatrix();
    viewH = 2 * baseDist * tanHalf; viewW = viewH * camera.aspect;
    floodMat.uniforms.uAspect.value = W / H;
    logo.position.y = portrait ? viewH * 0.07 : viewH * 0.06;
    C.forEach((c) => { if (c.x === 0 && c.y === 0) { c.x = (Math.random() - 0.5) * viewW * 1.3; c.y = (Math.random() - 0.5) * viewH * 1.3; } });
  }
  resize();

  // ---------- Interaction ----------
  const pointer = new THREE.Vector2(0, 0), target = new THREE.Vector2(0, 0), smooth = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  let hovered = -1, pointerInside = false;
  const meshes = pieces.map((p) => p.mesh);
  const kick = (i, strength = 1) => {
    const p = pieces[i]; if (!p) return;
    p.vry += (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 5) * strength;
    p.vrx += (Math.random() - 0.5) * 6 * strength;
    p.vz += 5 * strength;
  };
  function onMove(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    target.copy(pointer);
    pointerInside = e.clientY >= r.top && e.clientY <= r.bottom;
  }
  function onDown(e) {
    onMove(e);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) kick(hit.object.userData.index, 1.8);
  }
  window.addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('pointerdown', onDown);

  // ---------- Intro (letters fall into place) ----------
  let introT = reducedMotion ? 10 : -0.15; // seconds since intro start
  const introStart = pieces.map((p, i) => ({
    y: p.rest.y + 9 + i * 0.45, x: p.rest.x + (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 4,
    rx: (Math.random() - 0.5) * 5, ry: (Math.random() - 0.5) * 6, rz: (Math.random() - 0.5) * 2, delay: i * 0.075,
  }));
  const easeOutElastic = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 9 - 0.75) * ((2 * Math.PI) / 3.2)) + 1);
  const easeOutCubic = (t) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
  let introPlaying = false;

  // ---------- State driven from scroll ----------
  const state = { dip: 0, flood: -0.2, lift: 0 };

  // ---------- Render loop ----------
  const clock = new THREE.Clock();
  const dir = new THREE.Vector3();
  const tmp = new THREE.Object3D();
  let running = false, raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 30);
    U.uTime.value += dt;
    if (introPlaying) introT += dt;

    // pointer smoothing + tilt
    smooth.lerp(target, 1 - Math.pow(0.0015, dt));
    logo.rotation.y = smooth.x * 0.32 + Math.sin(U.uTime.value * 0.35) * 0.05;
    logo.rotation.x = -smooth.y * 0.18 + state.lift * 0.35;
    const s = 1 + state.lift * 0.12;
    logo.scale.setScalar(s);

    // hover kicks
    if (!isMobile && pointerInside && state.flood < 0.3) {
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(meshes, false)[0];
      const idx = hit ? hit.object.userData.index : -1;
      if (idx !== hovered) { if (idx >= 0) kick(idx, 0.7); hovered = idx; canvas.style.cursor = idx >= 0 ? 'pointer' : ''; }
    }

    // pieces: intro + springs + idle float
    const k = 70, damp = 9;
    pieces.forEach((p, i) => {
      p.vrx += (-k * p.rx - damp * p.vrx) * dt; p.rx += p.vrx * dt;
      p.vry += (-k * p.ry - damp * p.vry) * dt; p.ry += p.vry * dt;
      p.vz += (-k * 0.6 * p.z - damp * p.vz) * dt; p.z += p.vz * dt;
      p.mesh.rotation.set(p.rx, p.ry, 0);
      const st = introStart[i];
      const t = (introT - st.delay) / 1.7;
      const e = easeOutElastic(Math.min(Math.max(t, 0), 1));
      const er = easeOutCubic(t);
      const bob = Math.sin(U.uTime.value * 1.1 + p.phase) * 0.06;
      p.pivot.position.set(
        st.x + (p.rest.x - st.x) * er,
        st.y + (p.rest.y - st.y) * e + bob,
        st.z + (0 - st.z) * er + p.z,
      );
      p.pivot.rotation.set(st.rx * (1 - er), st.ry * (1 - er), st.rz * (1 - er));
      p.pivot.visible = t > -0.05;
    });

    // crumbs
    if (crumbCount) {
      ray.setFromCamera(smooth, camera);
      dir.copy(ray.ray.direction);
      const camZ = camera.position.z;
      const speed = 1 + state.dip * 2.2;
      for (let i = 0; i < crumbCount; i++) {
        const c = C[i];
        const tz = (c.z - camZ) / dir.z;
        const px = camera.position.x + dir.x * tz, py = camera.position.y + dir.y * tz;
        const dx = c.x - px, dy = c.y - py, d2 = dx * dx + dy * dy, R = 1.5;
        if (d2 < R * R && pointerInside) { const f = (1 - Math.sqrt(d2) / R) * 9 * dt; c.vx += dx * f; c.vy += dy * f; }
        c.vx *= 1 - 1.6 * dt;
        c.vy += ((-(0.25 + c.seed * 0.03) * speed) - c.vy) * 1.2 * dt;
        c.x += (c.vx + Math.sin(U.uTime.value * 0.6 + c.seed) * 0.08) * dt;
        c.y += c.vy * dt;
        c.rx += c.wr * dt; c.ry += c.wr * 0.7 * dt;
        const spanY = viewH * 0.75 + 2, spanX = viewW * 0.75 + 2;
        if (c.y < -spanY) { c.y = spanY; c.x = (Math.random() - 0.5) * spanX * 2; c.vx = 0; }
        if (c.x > spanX) c.x = -spanX; else if (c.x < -spanX) c.x = spanX;
        tmp.position.set(c.x, c.y, c.z);
        tmp.rotation.set(c.rx, c.ry, 0);
        tmp.scale.set(c.sx, c.sy, c.sz);
        tmp.updateMatrix();
        crumbs.setMatrixAt(i, tmp.matrix);
      }
      crumbs.instanceMatrix.needsUpdate = true;
    }

    U.uDip.value = state.dip;
    floodMat.uniforms.uLevel.value = state.flood;

    renderer.clear();
    renderer.render(scene, camera);
    if (state.flood > -0.15) renderer.render(floodScene, floodCam);
  }

  function start() { if (running) return; running = true; clock.getDelta(); frame(); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  const ro = new ResizeObserver(() => { resize(); if (!running) { renderer.clear(); renderer.render(scene, camera); } });
  ro.observe(canvas);

  // first frame so something is on screen even before the intro starts
  renderer.compile(scene, camera);
  renderer.render(scene, camera);

  return {
    state,
    start, stop,
    playIntro() { introPlaying = true; if (reducedMotion) introT = 10; },
    renderOnce() { frame(); cancelAnimationFrame(raf); },
    kickAll() { pieces.forEach((_, i) => setTimeout(() => kick(i, 1.2), i * 60)); },
  };
}

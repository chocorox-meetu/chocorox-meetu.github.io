// "Out of the oven": a flight down a chocolate tunnel lined with Meetu's photos.
// One stop per category. Scroll moves the camera; hover ripples a photo; tap opens it.
import * as THREE from 'three';
import { addLoop, governRenderer } from './loop.js';

export function createJourney({ canvas, stage, stops, isMobile = false, reducedMotion = false, onHover, onOpen }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
  governRenderer(renderer, Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const BG = new THREE.Color('#33202a');
  renderer.setClearColor(BG, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(isMobile ? 62 : 52, 1, 0.1, 120);

  const GAP = 16;                  // distance between stops along the tunnel
  const R = isMobile ? 2.35 : 3.6; // tunnel radius
  const loader = new THREE.TextureLoader();
  // decode photos off the main thread where the browser allows it, so loading never stalls scrolling
  let bitmapLoader = null;
  if (typeof createImageBitmap === 'function' && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) {
    bitmapLoader = new THREE.ImageBitmapLoader();
    bitmapLoader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  }
  const uploads = [];
  const panels = [];
  const fogNear = 6, fogFar = 34;

  const vert = `
    uniform float uVel, uTime, uHover;
    uniform vec2 uMouse;
    varying vec2 vUv; varying float vDepth;
    void main(){
      vUv = uv;
      vec3 p = position;
      // bend with scroll speed, and a soft ripple from the mouse
      p.z += sin(uv.y * 3.14159) * uVel * 0.35;
      float d = distance(uv, uMouse);
      p.z += sin(d * 18.0 - uTime * 6.0) * 0.06 * uHover * smoothstep(0.6, 0.0, d);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const frag = `
    uniform sampler2D uMap; uniform float uAspect, uReady, uHover, uTime, uFogNear, uFogFar;
    uniform vec2 uMouse; uniform vec3 uBg;
    varying vec2 vUv; varying float vDepth;
    void main(){
      vec2 uv = vUv; float pa = 0.8;
      if (uAspect > pa) uv.x = (uv.x - 0.5) * (pa / uAspect) + 0.5; else uv.y = (uv.y - 0.5) * (uAspect / pa) + 0.5;
      float d = distance(vUv, uMouse);
      uv += normalize(vUv - uMouse + 1e-4) * sin(d * 22.0 - uTime * 6.0) * 0.006 * uHover * smoothstep(0.55, 0.0, d);
      uv = (uv - 0.5) * (1.0 - uHover * 0.05) + 0.5;
      // a camera-like depth of field: far (and very near) photos go soft
      float blur = smoothstep(uFogNear * 0.9, uFogFar * 0.75, vDepth) * 3.2 + (1.0 - smoothstep(2.2, 4.5, vDepth)) * 1.6;
      vec3 c = texture2D(uMap, uv, blur).rgb;
      c = mix(uBg * 1.4, c, uReady);
      float fog = smoothstep(uFogNear, uFogFar, vDepth);
      c = mix(c, uBg, fog);
      vec2 q = abs(vUv - 0.5) * vec2(1.0, 1.25) - vec2(0.5, 0.625) + 0.05;
      float r = length(max(q, 0.0)) - 0.05;
      float a = 1.0 - smoothstep(-0.003, 0.003, r);
      if (a < 0.01) discard;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;

  // ---------- build the tunnel ----------
  const planeGeo = new THREE.PlaneGeometry(1, 1.25, 16, 16);
  stops.forEach((stop, k) => {
    const n = stop.photos.length;
    stop.photos.forEach((ph, j) => {
      // spread each stop's photos around the tunnel wall, staggered in depth, leaving the centre clear for the title
      const t = (j + 0.5) / n;
      const ang = (k * 0.9) + t * Math.PI * 2;
      const z = -k * GAP - 2 - (j % 3) * 2.4 - t * 3;
      const rad = R * (0.92 + ((j * 37) % 10) / 60);
      const size = (isMobile ? 1.15 : 1.7) * (0.85 + ((j * 53) % 10) / 30);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uMap: { value: null }, uAspect: { value: ph.w / ph.h }, uReady: { value: 0 }, uHover: { value: 0 },
          uVel: { value: 0 }, uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(0.5, 0.5) },
          uFogNear: { value: fogNear }, uFogFar: { value: fogFar }, uBg: { value: BG },
        },
        vertexShader: vert, fragmentShader: frag,
      });
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.position.set(Math.cos(ang) * rad * (isMobile ? 1.05 : 1.45), Math.sin(ang) * rad, z);
      mesh.scale.setScalar(size);
      // turn slightly toward the centre line so they read as a tunnel wall
      mesh.lookAt(0, 0, z + (isMobile ? 9 : 7));
      mesh.userData = { stop: k, photo: j, hover: 0, url: ph.url, loaded: false, src: ph.url };
      scene.add(mesh);
      panels.push(mesh);
    });
  });

  // load textures nearest the camera first (and only those on phones until needed)
  let loading = 0;
  const loadNear = (zCam) => {
    const want = panels.filter((p) => !p.userData.loaded && p.position.z > zCam - GAP * (isMobile ? 2.2 : 3.5))
      .sort((a, b) => b.position.z - a.position.z);
    for (const p of want) {
      if (loading >= 6) break;
      p.userData.loaded = true; loading++;
      const done = (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        uploads.push({ p, tex }); // sent to the graphics card one per frame, not all at once
        loading--;
      };
      if (bitmapLoader) bitmapLoader.load(p.userData.src, (bmp) => { const tex = new THREE.Texture(bmp); tex.flipY = false; tex.needsUpdate = true; done(tex); }, undefined, () => { loading--; });
      else loader.load(p.userData.src, done, undefined, () => { loading--; });
    }
  };
  const gsapSafe = (o, v) => { if (window.gsap) window.gsap.to(o, v); else o.value = v.value; };

  // floating chocolate "crumbs" along the tunnel for depth
  const dustN = reducedMotion ? 0 : (isMobile ? 160 : 380);
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0x7a4c5c }), Math.max(dustN, 1));
  dust.count = dustN;
  const tmp = new THREE.Object3D();
  for (let i = 0; i < dustN; i++) {
    const a = Math.random() * Math.PI * 2, r = R * (0.3 + Math.random() * 1.4);
    tmp.position.set(Math.cos(a) * r * 1.4, Math.sin(a) * r, 4 - Math.random() * (stops.length * GAP + 10));
    tmp.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    tmp.scale.setScalar(0.015 + Math.random() * 0.03);
    tmp.updateMatrix(); dust.setMatrixAt(i, tmp.matrix);
  }
  scene.add(dust);
  scene.fog = new THREE.Fog(BG, fogNear, fogFar);

  // ---------- size ----------
  let W = 1, H = 1;
  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(stage);

  // ---------- pointer ----------
  const ndc = new THREE.Vector2(-9, -9), look = new THREE.Vector2(0, 0), lookS = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  let moved = false, hover = -1, downAt = 0, downX = 0, downY = 0;
  const setPointer = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    look.copy(ndc); moved = true;
  };
  canvas.addEventListener('pointermove', setPointer, { passive: true });
  canvas.addEventListener('pointerleave', () => { ndc.set(-9, -9); look.set(0, 0); moved = true; });
  canvas.addEventListener('pointerdown', (e) => { downAt = performance.now(); downX = e.clientX; downY = e.clientY; setPointer(e); });
  canvas.addEventListener('pointerup', (e) => {
    if (performance.now() - downAt > 450 || Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
    setPointer(e);
    const hit = pick();
    if (hit) onOpen?.(hit.object.userData.stop, hit.object.userData.photo);
  });
  const pick = () => {
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(panels, false)[0];
    return h && h.distance < fogFar * 0.8 ? h : null;
  };

  // ---------- run ----------
  const state = { progress: 0 };
  let z = 4, vel = 0, running = false, unloop = null;
  const clock = new THREE.Clock();
  const totalZ = (stops.length - 1) * GAP;
  function frame() {
    const dt = Math.min(clock.getDelta(), 1 / 30);
    const t = clock.elapsedTime;
    if (uploads.length) {
      const { p, tex } = uploads.shift();
      renderer.initTexture(tex);
      p.material.uniforms.uMap.value = tex;
      gsapSafe(p.material.uniforms.uReady, { value: 1, duration: 0.8 });
    }
    const targetZ = 6 - state.progress * totalZ;
    const prevZ = z;
    z += (targetZ - z) * (1 - Math.pow(0.0008, dt));
    vel += (((prevZ - z) / Math.max(dt, 1e-3)) * 0.05 - vel) * 0.15;
    lookS.lerp(look, 1 - Math.pow(0.01, dt));
    camera.position.set(lookS.x * 0.35, lookS.y * 0.25, z);
    camera.lookAt(lookS.x * 0.9, lookS.y * 0.6, z - 10);
    camera.rotation.z += Math.sin(t * 0.2) * 0.02 + (reducedMotion ? 0 : vel * 0.004);

    if (moved || Math.abs(vel) > 0.01) {
      moved = false;
      const h = pick();
      const idx = h ? panels.indexOf(h.object) : -1;
      if (h) h.object.material.uniforms.uMouse.value.copy(h.uv);
      if (idx !== hover) { hover = idx; onHover?.(idx >= 0); }
    }
    const v = THREE.MathUtils.clamp(vel, -3, 3);
    panels.forEach((p, i) => {
      const u = p.material.uniforms;
      p.userData.hover += ((i === hover ? 1 : 0) - p.userData.hover) * (1 - Math.pow(0.001, dt));
      u.uHover.value = p.userData.hover; u.uTime.value = t; u.uVel.value = reducedMotion ? 0 : v;
    });
    loadNear(z);
    renderer.render(scene, camera);
  }
  loadNear(z);
  return {
    state,
    stopZ: (k) => k,
    start() { if (running) return; running = true; clock.getDelta(); unloop = addLoop(frame, 20); },
    stop() { running = false; unloop?.(); unloop = null; },
    count: stops.length,
  };
}

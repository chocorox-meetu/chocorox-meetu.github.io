// Gallery: Meetu's photos on a slowly turning 3D ring (the "o" of the logo, again).
// Drag or swipe to spin it, tap a photo to open it.
import * as THREE from 'three';

export function createGallery({ canvas, stage, photos, onOpen, isMobile = false, reducedMotion = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 1.8));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const ring = new THREE.Group();
  scene.add(ring);

  const N = photos.length;
  const R = 6.2;                       // ring radius
  const arc = (Math.PI * 2) / N;
  const panelW = 2 * R * Math.sin(arc / 2) * 0.9;
  const panelH = panelW * 1.25;
  const loader = new THREE.TextureLoader();
  const panels = [];

  const vert = `
    uniform float uBend; uniform float uR;
    varying vec2 vUv; varying float vFacing;
    void main(){
      vUv = uv;
      vec3 p = position;
      // wrap the flat panel onto the ring
      float a = p.x / uR;
      p = vec3(sin(a) * uR, p.y, cos(a) * uR - uR);
      vec4 world = modelMatrix * vec4(p, 1.0);
      vec3 n = normalize(mat3(modelMatrix) * vec3(sin(a), 0.0, cos(a)));
      vFacing = dot(n, normalize(cameraPosition - world.xyz));
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  const frag = `
    uniform sampler2D uMap; uniform float uImgAspect, uHover, uReady; uniform vec3 uBack;
    varying vec2 vUv; varying float vFacing;
    void main(){
      // cover-fit the photo into a 4:5 panel
      vec2 uv = vUv; float pa = 0.8;
      if (uImgAspect > pa) { uv.x = (uv.x - 0.5) * (pa / uImgAspect) + 0.5; } else { uv.y = (uv.y - 0.5) * (uImgAspect / pa) + 0.5; }
      uv = (uv - 0.5) * (1.0 - uHover * 0.06) + 0.5;
      vec3 c = texture2D(uMap, uv).rgb;
      c = mix(uBack, c, uReady);
      // panels turned away from the camera sink into the chocolate
      float f = smoothstep(-0.2, 0.9, vFacing);
      c = mix(uBack, c, 0.25 + 0.75 * f);
      // rounded corners
      vec2 q = abs(vUv - 0.5) * vec2(1.0, 1.25) - vec2(0.5, 0.625) + 0.06;
      float d = length(max(q, 0.0)) - 0.06;
      float a = 1.0 - smoothstep(-0.004, 0.004, d);
      if (a < 0.01) discard;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;

  photos.forEach((ph, i) => {
    const geo = new THREE.PlaneGeometry(panelW, panelH, 24, 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: null }, uImgAspect: { value: ph.w / ph.h }, uHover: { value: 0 }, uReady: { value: 0 },
        uR: { value: R }, uBend: { value: 1 }, uBack: { value: new THREE.Color('#33202a') },
      },
      vertexShader: vert, fragmentShader: frag,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const holder = new THREE.Group();
    holder.rotation.y = i * arc;
    mesh.position.z = R;       // panel sits on the ring
    holder.add(mesh);
    ring.add(holder);
    mesh.userData = { i, hover: 0 };
    panels.push(mesh);
    loader.load(ph.small, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      mat.uniforms.uMap.value = tex;
      mat.uniforms.uReady.value = 1;
    });
  });

  // ---------- Size ----------
  let W = 1, H = 1;
  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // fit about 3 panels across on phones, ~5 on desktop
    const want = (W / H < 0.9 ? 1.0 : 2.1) * panelW * 2;
    const dist = Math.max(want / (2 * tan * camera.aspect), (panelH * 1.5) / (2 * tan));
    camera.position.set(0, panelH * 0.18, R + dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(stage);

  // ---------- Spin physics ----------
  let angle = 0, vel = reducedMotion ? 0 : 0.12, dragging = false, lastX = 0, lastT = 0, moved = 0, downAt = 0;
  const idle = reducedMotion ? 0 : 0.06;
  const pointer = new THREE.Vector2(-9, -9);
  const ray = new THREE.Raycaster();
  let hover = -1;

  const pick = () => {
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects(panels, false).filter((h) => h.uv);
    // only accept the front-facing panel
    for (const h of hits) {
      const n = new THREE.Vector3(0, 0, 1).applyQuaternion(h.object.getWorldQuaternion(new THREE.Quaternion()));
      if (n.dot(camera.position.clone().sub(h.point).normalize()) > 0.2) return h.object.userData.i;
    }
    return -1;
  };
  const setPointer = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; lastX = e.clientX; lastT = performance.now(); downAt = lastT; setPointer(e);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    setPointer(e);
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastX; moved += Math.abs(dx);
    const da = (dx / W) * 2.6;
    angle += da;
    vel = da / Math.max((now - lastT) / 1000, 0.008);
    vel = THREE.MathUtils.clamp(vel, -6, 6);
    lastX = e.clientX; lastT = now;
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    if (moved < 6 && performance.now() - downAt < 450) {
      setPointer(e);
      const i = pick();
      if (i >= 0) onOpen?.(i);
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', () => { dragging = false; });
  canvas.addEventListener('pointerleave', () => { pointer.set(-9, -9); });

  // keyboard: the canvas is decorative, but arrow keys on the stage still spin it
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Photo ring. Use the left and right arrow keys to spin, Enter to open the front photo.');
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { vel = 1.6; e.preventDefault(); }
    if (e.key === 'ArrowRight') { vel = -1.6; e.preventDefault(); }
    if (e.key === 'Enter') { onOpen?.(frontIndex()); }
  });
  const frontIndex = () => {
    let best = 0, bd = 9;
    panels.forEach((m, i) => { const a = Math.atan2(Math.sin(i * arc + angle), Math.cos(i * arc + angle)); if (Math.abs(a) < bd) { bd = Math.abs(a); best = i; } });
    return best;
  };

  // scroll velocity adds a little spin, like the ring is being pushed
  let scrollKick = 0;
  const addScroll = (v) => { scrollKick = THREE.MathUtils.clamp(v * 0.0006, -1.2, 1.2); };

  const clock = new THREE.Clock();
  let raf = 0, running = false;
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 30);
    if (!dragging) {
      vel += ((idle + scrollKick) - vel) * (1 - Math.pow(0.08, dt));
      angle += vel * dt;
      scrollKick *= Math.pow(0.05, dt);
    }
    ring.rotation.y = angle;
    ring.rotation.x = 0.06;
    const h = dragging ? -1 : pick();
    if (h !== hover) { hover = h; canvas.style.cursor = h >= 0 ? 'pointer' : 'grab'; canvas.dataset.hover = h >= 0 ? '1' : ''; }
    panels.forEach((m, i) => {
      m.userData.hover += ((i === hover ? 1 : 0) - m.userData.hover) * (1 - Math.pow(0.002, dt));
      m.material.uniforms.uHover.value = m.userData.hover;
      m.scale.setScalar(1 + m.userData.hover * 0.05);
    });
    renderer.render(scene, camera);
  }
  return {
    start() { if (running) return; running = true; clock.getDelta(); frame(); },
    stop() { running = false; cancelAnimationFrame(raf); },
    addScroll,
    isHovering: () => hover >= 0,
  };
}

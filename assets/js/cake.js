// "Design your cake": a procedural 3D cake you can build and spin.
// Every part (tiers, the sponge inside the slice, frosting, the chocolate drip, toppings, the plaque) is generated in code.
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { addLoop, governRenderer } from './loop.js';

export const OPTIONS = {
  sponge: { 'Chocolate': '#5b3427', 'Vanilla': '#f0d6a2', 'Red velvet': '#9c2b35', 'Rose pistachio': '#c9cf8e', 'Biscoff': '#c98f55', 'Mango': '#f2b84b' },
  frosting: { 'Blush pink': '#f2c3d5', 'Chocorox magenta': '#cc5a92', 'Pistachio': '#c6d39b', 'Vanilla cream': '#f6ecd9', 'Chocolate': '#5a3529', 'Lavender': '#d6c8ea', 'Sky blue': '#b9d7ea' },
  drip: { 'No drip': null, 'Dark chocolate': '#2f1a14', 'White chocolate': '#f3e5cc', 'Caramel': '#c8852f', 'Pink': '#e98db6' },
  toppings: ['Sprinkles', 'Berries', 'Flowers', 'Macarons', 'Chocolate shards', 'Gold leaf'],
};

export function createCake({ canvas, stage, isMobile = false, reducedMotion = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.7 : 2));
  governRenderer(renderer, Math.min(window.devicePixelRatio || 1, isMobile ? 1.7 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; pm.dispose();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 6, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 1; key.shadow.camera.far = 20; key.shadow.bias = -0.0005; key.shadow.radius = 6;
  Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5 });
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe7f0, 0.8); fill.position.set(-4, 2, -2); scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9a98f, 0.35));

  // turntable
  const spin = new THREE.Group(); scene.add(spin);
  const cake = new THREE.Group(); spin.add(cake);
  // gold board + soft floor shadow
  const board = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.05, 96), new THREE.MeshPhysicalMaterial({ color: 0xd8b25a, metalness: 0.85, roughness: 0.28, clearcoat: 0.6 }));
  board.position.y = -0.025; board.receiveShadow = true; spin.add(board);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.05; floor.receiveShadow = true; scene.add(floor);

  let rs = 7; const rnd = () => { rs = (rs * 16807) % 2147483647; return (rs - 1) / 2147483646; };
  const mats = new Map();
  const mat = (hex, opts = {}) => {
    const k = hex + JSON.stringify(opts);
    if (!mats.has(k)) mats.set(k, new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.55, envMapIntensity: 0.55, ...opts }));
    return mats.get(k);
  };

  // sponge layers drawn on a canvas, used on the cut faces of the slice
  function spongeTexture(spongeHex, creamHex) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = spongeHex; x.fillRect(0, 0, 64, 256);
    // crumb texture
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; x.fillRect(Math.random() * 64, Math.random() * 256, 1.5, 1.5); }
    x.fillStyle = creamHex;
    [0.32, 0.64].forEach((t) => x.fillRect(0, t * 256 - 9, 64, 18));
    x.fillRect(0, 0, 64, 10); // top frosting
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
    return t;
  }

  // a tier: rounded-edge cylinder (lathe) with an optional wedge cut out
  function tier(r, h, frostHex, spongeHex, slice) {
    const g = new THREE.Group();
    const e = Math.min(0.06, h * 0.2);
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r, h - e)];
    for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; pts.push(new THREE.Vector2(r - e + Math.cos(a) * e, h - e + Math.sin(a) * e)); }
    pts.push(new THREE.Vector2(0, h));
    const gap = slice ? 0.75 : 0;
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 128, gap / 2, Math.PI * 2 - gap), mat(frostHex));
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    if (slice) {
      const tex = spongeTexture(spongeHex, frostHex);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide });
      [gap / 2, -gap / 2 + Math.PI * 2].forEach((a) => {
        const f = new THREE.Mesh(new THREE.PlaneGeometry(r - 0.004, h - 0.004), faceMat);
        // a vertical plane from the centre line out to the edge, at angle a (Lathe angles run around +y from +z)
        f.position.set(Math.sin(a) * r / 2, h / 2, Math.cos(a) * r / 2);
        f.rotation.y = a - Math.PI / 2;
        f.receiveShadow = true;
        g.add(f);
      });
    }
    return g;
  }

  // the chocolate drip: an open cylinder whose bottom edge runs down in rounded drips
  function drip(r, h, hex, slice) {
    const g = new THREE.Group();
    const n = 14 + Math.floor(rnd() * 8);
    const bumps = Array.from({ length: n }, (_, i) => ({ a: (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.25, w: 0.09 + rnd() * 0.08, l: (0.18 + rnd() * 0.55) * h }));
    const depth = (a) => {
      let d = 0.08 * h;
      for (const b of bumps) { let da = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a)); const q = 1 - (da / b.w) ** 2; if (q > 0) d = Math.max(d, 0.08 * h + b.l * Math.sqrt(q)); }
      return d;
    };
    const gap = slice ? 0.75 : 0;
    const geo = new THREE.CylinderGeometry(r * 1.012, r * 1.012, 1, 200, 30, true, gap / 2, Math.PI * 2 - gap);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(x, z), t = 0.5 - y; // 0 at the top edge, 1 at the bottom
      const d = depth(a);
      const swell = 1 + 0.012 * Math.sin(t * Math.PI);
      p.setXYZ(i, x * swell, h - t * d, z * swell);
    }
    geo.computeVertexNormals();
    const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide });
    const shell = new THREE.Mesh(geo, m); shell.castShadow = true; g.add(shell);
    // a glossy pool on top
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.012, r * 1.012, 0.025, 128, 1, false, gap / 2, Math.PI * 2 - gap), m);
    cap.position.y = h + 0.006; g.add(cap);
    return g;
  }

  // ---------- toppings ----------
  const sprinkleColors = ['#cc5a92', '#c9bf45', '#ffffff', '#6fc3df', '#f7b538', '#e5536b'].map((c) => new THREE.Color(c));
  const sprinkleGeo = new THREE.CapsuleGeometry(0.011, 0.05, 2, 6);
  const sprinkleMat = new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.8 });
  let sprinkles = null, sprData = [];
  function addSprinkles(topY, r, slice, rain) {
    const N = 260;
    sprinkles = new THREE.InstancedMesh(sprinkleGeo, sprinkleMat, N);
    sprData = [];
    for (let i = 0; i < N; i++) {
      let a = rnd() * Math.PI * 2; if (slice) a = 0.45 + rnd() * (Math.PI * 2 - 0.9);
      const rr = Math.sqrt(rnd()) * r * 0.92;
      const tx = Math.sin(a) * rr, tz = Math.cos(a) * rr;
      sprData.push({ tx, tz, ty: topY + 0.012, y: rain && !reducedMotion ? topY + 1.4 + rnd() * 1.6 : topY + 0.012, vy: 0, rx: Math.PI / 2, ry: rnd() * 6.28, settled: reducedMotion || !rain });
      sprinkles.setColorAt(i, sprinkleColors[i % sprinkleColors.length]);
    }
    sprinkles.castShadow = true;
    cake.add(sprinkles);
  }
  const berryMat = mat('#b3122e', { roughness: 0.25, clearcoat: 1 });
  const blueMat = mat('#2b3b80', { roughness: 0.4, clearcoat: 0.6 });
  const leafMat = mat('#4f8a3c', { roughness: 0.5 });
  function addBerries(topY, r) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, rr = r * 0.72;
      const s = i % 3 === 2 ? 0.07 : 0.1;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 2), i % 3 === 2 ? blueMat : berryMat);
      b.position.set(Math.sin(a) * rr, topY + s * 0.8, Math.cos(a) * rr); b.castShadow = true; cake.add(b);
      if (i % 3 === 0) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), leafMat); l.scale.set(1, 0.25, 0.5); l.position.copy(b.position).add(new THREE.Vector3(0.06, 0.06, 0)); cake.add(l); }
    }
  }
  function flower(hex) {
    const f = new THREE.Group();
    const pm = mat(hex, { roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.8 });
    const petal = new THREE.SphereGeometry(0.06, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 5 : 7;
      for (let k = 0; k < n; k++) {
        const p = new THREE.Mesh(petal, pm);
        const a = (k / n) * Math.PI * 2 + ring * 0.4;
        p.scale.set(ring ? 0.7 : 0.85, 0.35, ring ? 0.45 : 0.55);
        p.position.set(Math.cos(a) * (ring ? 0.035 : 0.06), ring ? 0.012 : 0, Math.sin(a) * (ring ? 0.035 : 0.06));
        p.rotation.set(0, -a, ring ? 0.75 : 0.45);
        f.add(p);
      }
    }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), mat('#e9b23f', { roughness: 0.8 })); c.position.y = 0.025; f.add(c);
    f.scale.setScalar(1.7);
    f.traverse((m) => { m.castShadow = true; });
    return f;
  }
  function addFlowers(topY, r) {
    const cols = ['#fff6ef', '#f3a3c2', '#cc5a92'];
    [[1.0, 0.7], [1.7, 0.6], [2.3, 0.72], [4.0, 0.72], [4.6, 0.6], [5.3, 0.7]].forEach(([ang, k], i) => {
      const f = flower(cols[i % 3]);
      f.scale.multiplyScalar(Math.min(1, r / 0.75));
      f.position.set(Math.sin(ang) * r * k, topY + 0.03, Math.cos(ang) * r * k); f.rotation.x = -0.2; cake.add(f);
    });
  }
  function addMacarons(topY, r) {
    const cols = ['#f4b6cc', '#c9d6a3', '#d6c8ea', '#f6d38e'];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Group(); const c = cols[i];
      const shell = new THREE.CylinderGeometry(0.11, 0.1, 0.06, 32);
      const a1 = new THREE.Mesh(shell, mat(c, { roughness: 0.7 })); a1.position.y = 0.06;
      const a2 = new THREE.Mesh(shell, mat(c, { roughness: 0.7 })); a2.position.y = -0.0;
      const cream = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 32), mat('#fff6ea')); cream.position.y = 0.03;
      m.add(a1, a2, cream); m.traverse((o) => { o.castShadow = true; });
      const ang = [1.25, 2.05, 4.25, 5.05][i]; m.scale.setScalar(Math.min(1, r / 0.7)); m.position.set(Math.sin(ang) * r * 0.62, topY + 0.13 * Math.min(1, r / 0.7), Math.cos(ang) * r * 0.62);
      m.rotation.set(1.1, ang, 0); cake.add(m);
    }
  }
  function addShards(topY, r) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x2f1a14, roughness: 0.25, clearcoat: 1 });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Shape(); const w = 0.18 + rnd() * 0.14, h = 0.32 + rnd() * 0.25;
      s.moveTo(0, 0); s.lineTo(w, 0.02); s.lineTo(w * (0.4 + rnd() * 0.4), h); s.lineTo(0, 0);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false });
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = true;
      const ang = [0.9, 1.4, 1.9, 4.4, 4.9, 5.4][i];
      mesh.scale.setScalar(Math.min(1, r / 0.7));
      mesh.position.set(Math.sin(ang) * r * 0.42, topY - 0.02, Math.cos(ang) * r * 0.42);
      mesh.rotation.set(-0.15 + rnd() * 0.3, ang + Math.PI / 2, (rnd() - 0.5) * 0.4); cake.add(mesh);
    }
  }
  function addGold(tiers) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0xf0c35a, metalness: 1, roughness: 0.22, side: THREE.DoubleSide, envMapIntensity: 1.6 });
    tiers.forEach(({ y, r, h }) => {
      for (let c = 0; c < 3; c++) {
        const ca = rnd() * Math.PI * 2, cy = y + h * (0.3 + rnd() * 0.45);
        for (let i = 0; i < 6; i++) {
          // a torn flake: an irregular polygon, slightly crumpled
          const sh = new THREE.Shape(); const k = 7, base = 0.018 + rnd() * 0.03;
          for (let j = 0; j < k; j++) { const t = (j / k) * Math.PI * 2, rr = base * (0.55 + rnd() * 0.7); j ? sh.lineTo(Math.cos(t) * rr, Math.sin(t) * rr) : sh.moveTo(Math.cos(t) * rr, Math.sin(t) * rr); }
          const g = new THREE.ShapeGeometry(sh);
          const p = g.attributes.position; for (let q = 0; q < p.count; q++) p.setZ(q, (rnd() - 0.5) * 0.008);
          g.computeVertexNormals();
          const leaf = new THREE.Mesh(g, m);
          const a = ca + (rnd() - 0.5) * 0.35 / r;
          leaf.position.set(Math.sin(a) * (r + 0.004), cy + (rnd() - 0.5) * 0.12, Math.cos(a) * (r + 0.004));
          leaf.rotation.set(0, a, rnd() * 6.28, 'YXZ'); cake.add(leaf);
        }
      }
    });
  }
  function plaque(text, topY, r) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 200;
    const x = c.getContext('2d');
    x.fillStyle = '#fbf3e6'; x.fillRect(0, 0, 512, 200);
    x.fillStyle = '#5a3529'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let fs = 64; x.font = `600 ${fs}px Poppins, sans-serif`;
    while (x.measureText(text).width > 460 && fs > 26) { fs -= 2; x.font = `600 ${fs}px Poppins, sans-serif`; }
    x.fillText(text, 256, 104);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const k = Math.min(1, r / 0.8); const shape = new THREE.Shape(); const w = 0.62 * k, h = 0.24 * k, rr = 0.06 * k;
    shape.moveTo(-w / 2 + rr, -h / 2); shape.lineTo(w / 2 - rr, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + rr);
    shape.lineTo(w / 2, h / 2 - rr); shape.quadraticCurveTo(w / 2, h / 2, w / 2 - rr, h / 2); shape.lineTo(-w / 2 + rr, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - rr); shape.lineTo(-w / 2, -h / 2 + rr); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + rr, -h / 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3 });
    // map the canvas onto the front face
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
    const m = new THREE.Mesh(g, [new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xf3e5cc, roughness: 0.5 })]);
    m.position.set(0, topY + h / 2 + 0.02, -r * 0.22); m.rotation.set(0.3, Math.PI, 0, 'YXZ'); m.castShadow = true;
    cake.add(m);
  }

  // ---------- build ----------
  let current = null;
  function build(o) {
    const prev = current; current = { ...o, toppings: [...o.toppings] };
    // dispose the old cake
    cake.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
    cake.clear(); sprinkles = null; rs = 7;
    const T = o.tiers;
    const radii = [1.0, 0.74, 0.5].slice(0, T), heights = [0.62, 0.52, 0.44].slice(0, T);
    let y = 0; const tiersInfo = [];
    radii.forEach((r, i) => {
      const h = heights[i];
      const t = tier(r, h, OPTIONS.frosting[o.frosting], OPTIONS.sponge[o.sponge], o.slice);
      t.position.y = y; cake.add(t);
      tiersInfo.push({ y, r, h });
      if (OPTIONS.drip[o.drip] && i === T - 1) { const d = drip(r, h, OPTIONS.drip[o.drip], o.slice); d.position.y = y; cake.add(d); }
      // piped pearls around the base of each tier
      const pearlMat = mat(OPTIONS.frosting[o.frosting] === '#f6ecd9' ? '#ffffff' : '#fbf3e6', { roughness: 0.4, clearcoat: 0.4 });
      const pc = Math.floor(r * 46);
      const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 12, 8), pearlMat, pc);
      const m4 = new THREE.Matrix4();
      for (let k = 0; k < pc; k++) {
        const a = (k / pc) * Math.PI * 2;
        if (o.slice && (a < 0.42 || a > Math.PI * 2 - 0.42)) { m4.makeScale(0, 0, 0); pearls.setMatrixAt(k, m4); continue; }
        m4.makeTranslation(Math.sin(a) * (r + 0.01), y + 0.03, Math.cos(a) * (r + 0.01)); pearls.setMatrixAt(k, m4);
      }
      pearls.castShadow = true; cake.add(pearls);
      y += h;
    });
    const top = tiersInfo[T - 1];
    const topY = top.y + top.h + (OPTIONS.drip[o.drip] ? 0.02 : 0);
    const has = (k) => o.toppings.includes(k);
    if (has('Sprinkles')) addSprinkles(topY, top.r, o.slice, !(prev && prev.toppings.includes('Sprinkles')));
    if (has('Berries')) addBerries(topY, top.r);
    if (has('Flowers')) addFlowers(topY, top.r);
    if (has('Macarons')) addMacarons(topY, top.r);
    if (has('Chocolate shards')) addShards(topY, top.r);
    if (has('Gold leaf')) addGold(tiersInfo);
    if (o.message && o.message.trim()) { plaque(o.message.trim().slice(0, 28), topY, top.r); if (!prev || prev.message !== o.message) showFront = 2.6; }
    // frame the cake
    cakeH = y + (o.toppings.length || o.message ? 0.35 : 0.1);
    target.set(0, cakeH * 0.42, 0);
    bounce = 1;
  }

  // ---------- size, controls, loop ----------
  const target = new THREE.Vector3(0, 0.5, 0);
  let cakeH = 1.5, W = 1, H = 1, bounce = 0, showFront = 0;
  function resize() {
    const r = stage.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  resize(); new ResizeObserver(resize).observe(stage);

  let rotY = -0.6, vel = reducedMotion ? 0 : 0.25, drag = null, tilt = 0.32;
  canvas.addEventListener('pointerdown', (e) => { showFront = 0; drag = { x: e.clientX, t: performance.now() }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x; drag.x = e.clientX;
    rotY += dx * 0.008; vel = dx * 0.5;
  });
  const end = () => { drag = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);

  const clock = new THREE.Clock();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1);
  let running = false, dist = 0, unloop = null;
  function frame() {
    const dt = Math.min(clock.getDelta(), 1 / 30);
    if (showFront > 0 && !drag) {
      // swing round so the plaque faces the camera (plaque sits at angle PI)
      showFront -= dt;
      const goal = rotY + Math.atan2(Math.sin(Math.PI - rotY), Math.cos(Math.PI - rotY));
      rotY += (goal - rotY) * (1 - Math.pow(0.004, dt)); vel = 0;
    } else if (!drag) { vel += ((reducedMotion ? 0 : 0.25) - vel) * (1 - Math.pow(0.2, dt)); rotY += vel * dt; }
    spin.rotation.y = rotY;
    bounce *= Math.pow(0.02, dt);
    cake.scale.setScalar(1 + Math.sin(bounce * 12) * bounce * 0.03);
    // distance that fits the board's width and the cake's height, with breathing room
    const tv = Math.tan((camera.fov * Math.PI) / 360);
    const want = Math.max((cakeH * 0.62 + 0.3) / tv, 1.48 / (tv * (W / H))) * 1.04;
    dist = dist ? dist + (want - dist) * (1 - Math.pow(0.02, dt)) : want;
    camera.position.set(0, target.y + dist * Math.sin(tilt), dist * Math.cos(tilt));
    camera.lookAt(target);
    if (sprinkles) {
      let moving = false;
      sprData.forEach((s, i) => {
        if (!s.settled) {
          s.vy -= 9.8 * dt; s.y += s.vy * dt;
          if (s.y <= s.ty) { s.y = s.ty; if (Math.abs(s.vy) > 0.8) s.vy = -s.vy * 0.25; else { s.vy = 0; s.settled = true; } }
          moving = true;
        }
        e3.set(s.rx, s.ry, 0); q.setFromEuler(e3); v3.set(s.tx, s.y, s.tz);
        m4.compose(v3, q, s3); sprinkles.setMatrixAt(i, m4);
      });
      if (moving || sprinkles.userData.first !== false) { sprinkles.instanceMatrix.needsUpdate = true; sprinkles.userData.first = false; }
    }
    renderer.render(scene, camera);
  }
  return {
    build,
    get options() { return current; },
    // a still of the cake as it looks right now (drawn and copied in one go, so nothing is lost)
    capture() {
      renderer.render(scene, camera);
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
      c.getContext('2d').drawImage(canvas, 0, 0); return c;
    },
    start() { if (running) return; running = true; clock.getDelta(); unloop = addLoop(frame, 40); },
    stop() { running = false; unloop?.(); unloop = null; },
  };
}

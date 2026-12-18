// The crumb world: one layer of crumbs that travels with you through the whole page.
// Each chapter gives the crumbs a shape built around its own content; as you scroll they
// spring from one shape to the next, lag behind fast scrolls, and part around your cursor.
import * as THREE from 'three';
import { addLoop, governRenderer } from './loop.js';

const TAU = Math.PI * 2;

export function createWorld({ canvas, isMobile = false, chapters }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);

  // fewer crumbs on phones, fewer still on low-end ones
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const N = isMobile ? (lowEnd ? 260 : 420) : (lowEnd ? 600 : 900);
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
  const vel = new Float32Array(N * 2), seedU = new Float32Array(N), seedV = new Float32Array(N), stiff = new Float32Array(N);
  const palette = ['#c9bf45', '#cc5a92', '#f3e5cc', '#6b3f30', '#e98db6'].map((c) => new THREE.Color(c));
  let s = 12345; const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < N; i++) {
    seedU[i] = rnd(); seedV[i] = rnd(); stiff[i] = 0.55 + rnd() * 0.9;
    const c = palette[Math.floor(rnd() * palette.length)];
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    size[i] = (isMobile ? 2.6 : 2.4) + rnd() * rnd() * 5.5;
    pos[i * 3] = rnd() * innerWidth; pos[i * 3 + 1] = -rnd() * innerHeight;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uDpr: { value: dpr }, uFade: { value: 0 } },
    vertexShader: `
      attribute vec3 color; attribute float size; attribute float alpha;
      uniform float uDpr; varying vec3 vC; varying float vA;
      void main() { vC = color; vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uDpr; }`,
    fragmentShader: `
      uniform float uFade; varying vec3 vC; varying float vA;
      void main() {
        vec2 p = gl_PointCoord - 0.5; float d = length(p);
        // a crumb: soft round body with a lit top-left
        float a = smoothstep(0.5, 0.36, d) * vA * uFade;
        if (a < 0.01) discard;
        float lit = 1.0 + 0.35 * smoothstep(0.3, 0.0, length(p + vec2(0.14, 0.14)));
        gl_FragColor = vec4(vC * lit * a, a);
      }`,
  });
  scene.add(new THREE.Points(geo, mat));

  // sample the smiley arcs once, in the SVG's own units
  const arcs = [...document.querySelectorAll('.how__arc')].map((p) => {
    const L = p.getTotalLength(); const pts = [];
    for (let k = 0; k <= 80; k++) { const q = p.getPointAtLength((k / 80) * L); pts.push([q.x, q.y]); }
    return { svg: p.ownerSVGElement, pts };
  });

  // fixed size: width from the window, height from the canvas itself (100lvh), so phone toolbars never resize it
  let W = innerWidth, H = canvas.clientHeight || innerHeight, sized = false;
  const resize = () => {
    const nw = innerWidth, nh = canvas.clientHeight || innerHeight;
    if (sized && nw === W && Math.abs(nh - H) < 2) return;
    sized = true; W = nw; H = nh;
    renderer.setSize(W, H, false);
    camera.left = 0; camera.right = W; camera.top = 0; camera.bottom = -H; camera.updateProjectionMatrix();
  };
  resize(); addEventListener('resize', resize);

  const mouse = { x: -9999, y: -9999 };
  addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });

  // ---------- shapes: each returns a screen position for crumb i at time t ----------
  const rectCache = new Map(), ctmCache = new Map();
  const rectOf = (el) => { if (!el) return null; let r = rectCache.get(el); if (!r) { r = el.getBoundingClientRect(); rectCache.set(el, r); } return r.width || r.height ? r : null; };
  const ctmOf = (svg) => { let m = ctmCache.get(svg); if (m === undefined) { m = svg.getScreenCTM(); ctmCache.set(svg, m); } return m; };
  const shapes = {
    drift(i, t) {
      const u = seedU[i], v = seedV[i];
      const x = ((u * 1.2 - 0.1) * W + Math.sin(t * 0.21 + v * 9) * 40 + t * 6 * (v - 0.5) * 2) % (W * 1.2);
      const y = (v * H * 1.3 - ((t * 9 * (0.4 + u)) % (H * 1.3)) + H * 1.3) % (H * 1.3) - H * 0.15;
      return [((x % W) + W) % W, y, 0.55 + 0.45 * Math.sin(t + u * 20)];
    },
    vortex(i, t) {
      const u = seedU[i], v = seedV[i];
      const r = (0.08 + Math.pow(v, 0.7) * 0.62) * Math.max(W, H) * 0.55;
      const a = u * TAU + t * (0.18 + (1 - v) * 0.45);
      return [W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r * 0.62, 0.25 + 0.6 * (1 - v)];
    },
    ring(i, t, el) {
      const r = rectOf(el); if (!r) return null;
      const u = seedU[i], v = seedV[i];
      const a = u * TAU + t * (0.12 + v * 0.1);
      const k = 1.08 + v * 0.16;
      return [r.left + r.width / 2 + Math.cos(a) * r.width * 0.5 * k, r.top + r.height / 2 + Math.sin(a) * r.height * 0.5 * k, 0.85];
    },
    river(i, t, el) {
      const r = rectOf(el); if (!r) return null;
      const u = seedU[i], v = seedV[i];
      const x = (((u * W * 1.3 + t * (40 + v * 50)) % (W * 1.3)) + W * 1.3) % (W * 1.3) - W * 0.15;
      const y = r.top + r.height / 2 + Math.sin(x * 0.005 + t * 0.6 + v) * r.height * 0.22 + (v - 0.5) * r.height * 0.95;
      return [x, y, 0.7];
    },
    smile(i, t) {
      if (!arcs.length) return null;
      const arc = arcs[i % arcs.length]; const m = ctmOf(arc.svg); if (!m) return null;
      const f = (seedU[i] + t * 0.015) % 1; const k = f * (arc.pts.length - 1); const j = Math.floor(k), fr = k - j;
      const a = arc.pts[j], b = arc.pts[Math.min(j + 1, arc.pts.length - 1)];
      const x = a[0] + (b[0] - a[0]) * fr, y = a[1] + (b[1] - a[1]) * fr;
      const jit = (seedV[i] - 0.5) * 26;
      return [m.a * x + m.c * y + m.e + jit * 0.6, m.b * x + m.d * y + m.f + jit, 0.9];
    },
    planet(i, t, el) {
      const r = rectOf(el); if (!r) return null;
      const u = seedU[i], v = seedV[i];
      const a = u * TAU + t * 0.35 * (0.6 + v * 0.6);
      const rx = r.width * (0.38 + v * 0.12), ry = r.height * (0.07 + v * 0.03);
      const z = Math.sin(a); // behind the cake when z < 0
      return [r.left + r.width / 2 + Math.cos(a) * rx, r.top + r.height * 0.62 + z * ry, z < 0 ? 0.18 : 0.95];
    },
    orbit(i, t, el) {
      const r = rectOf(el); if (!r) return null;
      const u = seedU[i], v = seedV[i];
      const a = u * TAU + t * (0.6 + v * 0.5);
      const k = 1.25 + v * 0.9;
      return [r.left + r.width / 2 + Math.cos(a) * r.width * 0.5 * k, r.top + r.height / 2 + Math.sin(a) * r.height * 0.5 * k * 1.6, 0.6 + (1 - v) * 0.4];
    },
    frame(i, t, el) {
      const r = rectOf(el); if (!r) return null;
      const pad = 18 + seedV[i] * 22;
      const w = r.width + pad * 2, h = r.height + pad * 2, P = 2 * (w + h);
      let d = ((seedU[i] + t * 0.01) % 1) * P;
      let x, y;
      if (d < w) { x = d; y = 0; } else if ((d -= w) < h) { x = w; y = d; } else if ((d -= h) < w) { x = w - d; y = h; } else { d -= w; x = 0; y = h - d; }
      return [r.left - pad + x, r.top - pad + y, 0.75];
    },
    pile(i, t) {
      const u = seedU[i], v = seedV[i];
      const x = u * W;
      const hump = 0.5 + 0.5 * Math.sin(u * 9.0 + 1.3) * Math.sin(u * 3.1);
      return [x, H - 4 - Math.pow(v, 2.2) * (30 + hump * 60) + Math.sin(t * 0.8 + u * 40) * 0.6, 0.95];
    },
  };

  // ---------- which chapter is in charge ----------
  const ch = chapters.map((c) => ({ ...c, targetSel: c.target, el: document.querySelector(c.sel), target: c.target ? document.querySelector(c.target) : null }))
    .filter((c) => c.el);
  const weights = new Float32Array(ch.length);
  // chapter positions on the page, measured once and again whenever the layout changes
  // trim (screens) shortens a chapter's end and lead (screens) starts one early, so handoffs overlap
  const measure = () => ch.forEach((c) => {
    const r = c.el.getBoundingClientRect(), vh = innerHeight;
    c.top = r.top + scrollY - (c.lead || 0) * vh; c.h = r.height + (c.lead || 0) * vh - (c.trim || 0) * vh;
  });
  measure();
  window.ScrollTrigger?.addEventListener('refresh', measure);
  addEventListener('resize', measure);
  let sinceMeasure = 0;
  const computeWeights = () => {
    if (++sinceMeasure > 90) { sinceMeasure = 0; measure(); }
    let sum = 0;
    const b0 = H * 0.3, b1 = H * 0.7, sy = scrollY;
    ch.forEach((c, k) => {
      const top = c.top - sy, bottom = top + c.h;
      const ov = c.h > 0 ? Math.max(0, Math.min(bottom, b1) - Math.max(top, b0)) : 0;
      weights[k] = ov; sum += ov;
    });
    if (sum > 0) for (let k = 0; k < ch.length; k++) weights[k] /= sum;
    return sum;
  };

  const clock = new THREE.Clock();
  let running = false, fade = 0, lastScroll = scrollY, unloop = null, cleared = false;
  function frame() {
    const dt = Math.min(clock.getDelta(), 1 / 30), t = clock.elapsedTime;
    rectCache.clear(); ctmCache.clear();
    const any = computeWeights();
    ch.forEach((c) => { c.tEl = c.dynamic ? document.querySelector(c.targetSel) : c.target; });
    // hidden during the hero (it has its own crumbs) and when nothing is in view
    let show = 0;
    ch.forEach((c, k) => { if (c.shape !== 'none') show += weights[k] * (c.opacity ?? 1); });
    if (!any) show = 0;
    fade += (show - fade) * (1 - Math.pow(0.02, dt));
    mat.uniforms.uFade.value = fade;
    const scrolled = scrollY - lastScroll; lastScroll = scrollY;
    if (fade < 0.01) {
      // keep crumbs moving with the page even while hidden, so they enter from the right place
      for (let i = 0; i < N; i++) pos[i * 3 + 1] += scrolled;
      if (!cleared) { renderer.clear(); cleared = true; } return;
    }
    for (let i = 0; i < N; i++) {
      // blend the shapes of every chapter in view
      let tx = 0, ty = 0, ta = 0, wsum = 0;
      for (let k = 0; k < ch.length; k++) {
        const w = weights[k]; if (w < 0.001) continue;
        const c = ch[k];
        const p = c.shape === 'none' ? shapes.drift(i, t) : shapes[c.shape](i, t, c.tEl || c.el);
        if (!p) continue;
        tx += p[0] * w; ty += p[1] * w; ta += p[2] * w; wsum += w;
      }
      if (wsum === 0) continue;
      tx /= wsum; ty /= wsum; ta /= wsum;
      let x = pos[i * 3], y = -pos[i * 3 + 1];
      // crumbs are carried by the page a little, so fast scrolls leave a trail
      y -= scrolled * 0.55;
      const dx = tx - x, dy = ty - y;
      if (dx * dx + dy * dy > (H * 0.95) ** 2 && Math.abs(dx) > W * 0.6) { x = tx; y = ty; vel[i * 2] = vel[i * 2 + 1] = 0; }
      const k = 26 * stiff[i];
      let vx = vel[i * 2] + dx * k * dt, vy = vel[i * 2 + 1] + dy * k * dt;
      // the cursor pushes crumbs aside
      const mx = x - mouse.x, my = y - mouse.y, md2 = mx * mx + my * my;
      if (md2 < 140 * 140) { const f = (1 - Math.sqrt(md2) / 140) * 2600 * dt; const md = Math.sqrt(md2) + 0.001; vx += (mx / md) * f; vy += (my / md) * f; }
      const damp = Math.exp(-dt * 7.5);
      vx *= damp; vy *= damp;
      x += vx * dt; y += vy * dt;
      vel[i * 2] = vx; vel[i * 2 + 1] = vy;
      pos[i * 3] = x; pos[i * 3 + 1] = -y;
      alpha[i] += (ta - alpha[i]) * (1 - Math.pow(0.05, dt));
    }
    cleared = false;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.alpha.needsUpdate = true;
    renderer.render(scene, camera);
  }
  return {
    get fade() { return fade; },
    start() { if (running) return; running = true; clock.getDelta(); unloop = addLoop(frame, 90); },
    stop() { running = false; unloop?.(); unloop = null; },
  };
}

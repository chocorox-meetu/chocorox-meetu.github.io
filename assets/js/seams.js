import { addLoop } from './loop.js';
// Liquid seams: every light/dark boundary on the page is a pour of the colour above it.
// The drips lengthen as the boundary scrolls up the screen and wobble with scroll speed.
export function createSeams({ reduced = false, getVelocity = () => 0, onDrip = null } = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const seams = [];
  let rnd;
  const seeded = (seed) => { let s = seed; rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };

  document.querySelectorAll('[data-seam]').forEach((section, idx) => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'seam');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(NS, 'path');
    svg.appendChild(path);
    section.prepend(svg);
    svg.style.fill = section.dataset.seam; // colour of the section above
    seeded(31 + idx * 97);
    const seam = { section, svg, path, drips: [], W: 0, H: 0, visible: false, prog: 0, wob: 0, seed: idx };
    seam.layout = () => {
      const W = Math.round(section.clientWidth);
      const H = Math.round(svg.getBoundingClientRect().height) || 120;
      if (W === seam.W && H === seam.H) return;
      seam.W = W; seam.H = H;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      seeded(31 + idx * 97);
      // drips spaced unevenly across the width; a few long ones, many short ones
      const drips = [];
      let x = 20 + rnd() * 40;
      while (x < W - 30) {
        const hw = 14 + rnd() * 22;
        const long = rnd() < 0.3;
        drips.push({ c: x, hw, len: (long ? 0.62 + rnd() * 0.38 : 0.2 + rnd() * 0.35), ph: rnd() * 6.28, sp: 0.6 + rnd() * 0.8, lag: rnd() * 0.25 });
        x += hw * 2 + 28 + rnd() * 90;
      }
      seam.drips = drips;
      seam.dirty = true;
    };
    seams.push(seam);
  });
  if (!seams.length) return { destroy() {} };

  const draw = (seam, t) => {
    const { W, H, drips } = seam;
    const base = 10; // the surface sits just below the top edge
    const amp = 3 + Math.min(14, Math.abs(seam.wob) * 0.9);
    const surf = (x) => base + Math.sin(x * 0.006 + t * 0.9 + seam.seed) * amp * 0.6 + Math.sin(x * 0.017 - t * 1.4) * amp * 0.4;
    const maxD = H - base - 6;
    const stretch = 1 + Math.min(0.35, Math.abs(seam.wob) * 0.02);
    let d = `M0,0 L${W},0 L${W},${surf(W).toFixed(1)}`;
    // walk right to left along the surface, dropping drips as we pass them
    let x = W;
    for (let i = drips.length - 1; i >= -1; i--) {
      const dr = drips[i];
      const stop = dr ? dr.c + dr.hw : 0;
      for (; x > stop; x -= 16) d += ` L${Math.max(stop, x).toFixed(1)},${surf(Math.max(stop, x)).toFixed(1)}`;
      if (!dr) break;
      const p = Math.max(0, Math.min(1, (seam.prog - dr.lag) / (1 - dr.lag)));
      const r = dr.hw * 0.56;
      const wig = reduced ? 0 : Math.sin(t * dr.sp + dr.ph) * 3;
      const depth = Math.max(r * 1.15, maxD * dr.len * (0.18 + 0.82 * p * p) * stretch + wig);
      const s1 = surf(dr.c + dr.hw), s0 = surf(dr.c - dr.hw), sb = (s0 + s1) / 2;
      const by = Math.min(maxD, sb + depth) - r;
      d += ` C${(dr.c + dr.hw * 0.55).toFixed(1)},${s1.toFixed(1)} ${(dr.c + r).toFixed(1)},${(sb + r * 0.6).toFixed(1)} ${(dr.c + r * 0.82).toFixed(1)},${Math.max(sb + r, by - r * 0.6).toFixed(1)}`;
      d += ` C${(dr.c + r * 0.98).toFixed(1)},${(by + r * 0.35).toFixed(1)} ${(dr.c + r * 0.6).toFixed(1)},${(by + r).toFixed(1)} ${dr.c.toFixed(1)},${(by + r).toFixed(1)}`;
      d += ` C${(dr.c - r * 0.6).toFixed(1)},${(by + r).toFixed(1)} ${(dr.c - r * 0.98).toFixed(1)},${(by + r * 0.35).toFixed(1)} ${(dr.c - r * 0.82).toFixed(1)},${Math.max(sb + r, by - r * 0.6).toFixed(1)}`;
      d += ` C${(dr.c - r).toFixed(1)},${(sb + r * 0.6).toFixed(1)} ${(dr.c - dr.hw * 0.55).toFixed(1)},${s0.toFixed(1)} ${(dr.c - dr.hw).toFixed(1)},${s0.toFixed(1)}`;
      x = dr.c - dr.hw;
    }
    d += ` L0,${surf(0).toFixed(1)} Z`;
    seam.path.setAttribute('d', d);
  };

  const io = new IntersectionObserver((es) => es.forEach((e) => {
    const s = seams.find((q) => q.section === e.target); if (s) s.visible = e.isIntersecting;
  }), { rootMargin: '10% 0px' });
  seams.forEach((s) => { s.layout(); io.observe(s.section); });
  const ro = new ResizeObserver(() => seams.forEach((s) => s.layout()));
  seams.forEach((s) => ro.observe(s.section));

  let last = performance.now(), lastY = window.scrollY;
  const tick = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    // scroll speed: Lenis if present, otherwise measured
    let v = getVelocity();
    if (!v) { v = (window.scrollY - lastY) / Math.max(dt, 0.001) / 60; }
    lastY = window.scrollY;
    const vh = window.innerHeight;
    for (const s of seams) {
      if (!s.visible) continue;
      const top = s.section.getBoundingClientRect().top;
      // 0 when the seam enters at the bottom of the screen, 1 when it reaches 25% from the top
      const target = Math.max(0, Math.min(1, (vh - top) / (vh * 0.75)));
      s.prog += (target - s.prog) * (1 - Math.pow(0.001, dt));
      if (!s.dripped && s.prog > 0.55) { s.dripped = true; onDrip?.(); }
      else if (s.dripped && s.prog < 0.2) s.dripped = false;
      // spring the wobble toward the current speed
      s.wob += ((reduced ? 0 : v) - s.wob) * (1 - Math.pow(0.02, dt));
      draw(s, reduced ? 0 : t);
    }
  };
  const unloop = addLoop(tick, 30);
  return { destroy() { unloop(); io.disconnect(); ro.disconnect(); } };
}

// Chocorox: page behaviour (DOM manipulation + event listeners) and motion.
import { PHOTOS, REVIEWS } from './data.js';
import sound from './sound.js';
import { createSeams } from './seams.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const map = (v, a, b) => clamp01((v - a) / (b - a));

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const isMobile = window.matchMedia('(max-width: 760px)').matches || !finePointer;
const WA_NUMBER = '919987749235';
const img = (f) => `assets/img/cakes/${f}.webp`;
const CAT_LABEL = { theme: 'A theme birthday cake', classic: 'A flavour cake', chocolate: 'A chocolate cake', floral: 'An anniversary cake', tea: 'A tea-time cake', cookies: 'Cookies', brownies: 'Brownies', cupcakes: 'Cupcakes', granola: 'Granola', hampers: 'A gift hamper' };

document.documentElement.classList.remove('no-js');
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
const hasGsap = !!(gsap && ScrollTrigger);
if (hasGsap) { gsap.registerPlugin(ScrollTrigger); ScrollTrigger.config({ ignoreMobileResize: true }); }
if ('scrollRestoration' in history && location.hash.length > 1) history.scrollRestoration = 'manual';

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch { return false; }
}
const canGL = webglOK();
if (!canGL) document.documentElement.classList.add('no-webgl');

/* ------------------------------------------------------------------ smooth scroll */
let lenis = null;
if (!reduced && window.Lenis && hasGsap) {
  // Lusion-like glide: a slightly longer ease on wheel and trackpad; phones keep their native momentum
  lenis = new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.95, touchMultiplier: 1.4, smoothWheel: true, syncTouch: false });
  lenis.on('scroll', ScrollTrigger.update);
  // scroll updates first in every frame, before any animation or scene reads it
  gsap.ticker.add((t) => lenis.raf(t * 1000), false, true);
  gsap.ticker.lagSmoothing(0);
}
function scrollToTarget(target, opts = {}) {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: opts.offset ?? 0, duration: opts.duration ?? 1.4, immediate: !!opts.immediate });
  else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}
// jumping between chapters: a chocolate curtain drops, the page moves underneath, the curtain lifts
const curtain = $('#curtain');
let jumping = false;
function jumpTo(target, offset = -10) {
  const toTop = target === 'top';
  const go = (immediate) => {
    if (toTop) { if (lenis) lenis.scrollTo(0, { immediate, force: true, duration: 1.4 }); else window.scrollTo({ top: 0, behavior: immediate || reduced ? 'auto' : 'smooth' }); }
    else scrollToTarget(target, { offset, immediate });
  };
  const dist = toTop ? window.scrollY : Math.abs(target.getBoundingClientRect().top);
  if (reduced || !hasGsap || jumping || dist < innerHeight * 1.6) { go(reduced); return; }
  jumping = true;
  sound.whoosh(0.9);
  gsap.timeline({ onComplete: () => { jumping = false; } })
    .set(curtain, { clipPath: 'inset(100% 0% 0% 0%)' })
    .to(curtain, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.55, ease: 'power3.in' })
    .add(() => { go(true); ScrollTrigger.update(); })
    .to(curtain, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.75, ease: 'power3.out', delay: 0.12 });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.closest('dialog')) return;
  const id = a.getAttribute('href');
  if (id.length < 2) return;
  const el = $(id);
  if (!el) return;
  e.preventDefault();
  closeMenu(true);
  jumpTo(id === '#top' ? 'top' : el);
  history.replaceState(null, '', id === '#top' ? location.pathname : id);
});

/* ------------------------------------------------------------------ loader */
const loader = $('#loader');
const countEl = $('#loader-count');
let shown = 0, goal = 0;
const progress = (v) => { goal = Math.max(goal, v); };
const tickCount = () => {
  shown += (goal - shown) * 0.12;
  if (goal - shown < 0.4) shown = goal;
  countEl.textContent = String(Math.round(shown));
  $$('.loader__arc').forEach((p, i) => { p.style.strokeDashoffset = String(400 - 400 * clamp01((shown / 100) * 3 - i)); });
  if (shown < 100) requestAnimationFrame(tickCount);
};
requestAnimationFrame(tickCount);
document.body.classList.add('is-loading');

const minTime = new Promise((r) => setTimeout(r, reduced ? 200 : 1500));
const fontsReady = (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => progress(35));

/* ------------------------------------------------------------------ hero (3D) */
let hero = null;
const heroReady = (async () => {
  if (!canGL) { progress(80); return; }
  try {
    const { createHero } = await import('./hero.js');
    progress(55);
    hero = await createHero({ canvas: $('#hero-gl'), logoUrl: 'assets/data/logo.json', isMobile, reducedMotion: reduced });
    if (hasGsap) document.documentElement.classList.add('has-overlap');
    progress(85);
  } catch (err) {
    console.warn('3D hero unavailable, showing the flat logo instead.', err);
    document.documentElement.classList.add('no-webgl');
    if (hasGsap) gsap.fromTo('.hero__flood', { yPercent: 101, y: 0 }, { yPercent: 0, y: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: '12% top', end: '36% top', scrub: true } });
    progress(85);
  }
})();

Promise.all([minTime, fontsReady, heroReady]).then(() => {
  progress(100);
  const waitForCount = () => (shown >= 100 ? reveal() : requestAnimationFrame(waitForCount));
  waitForCount();
});

function reveal() {
  const done = () => {
    loader.classList.add('is-gone');
    document.body.classList.remove('is-loading');
    lenis?.start();
    ScrollTrigger?.refresh();
    // arrived on a link to a section (e.g. /#order): go there now that the page is ready
    const target = location.hash.length > 1 && document.querySelector(location.hash);
    if (target && location.hash !== '#top') scrollToTarget(target, { offset: -10, immediate: true });
  };
  hero?.start();
  if (reduced || !hasGsap) { hero?.playIntro(); done(); return; }
  const wave = $('#loader-wave');
  const tl = gsap.timeline({ onComplete: done });
  tl.to('.loader__inner', { y: -80, opacity: 0, duration: 0.6, ease: 'power3.in' })
    .add(() => hero?.playIntro(), 0.35)
    .to(loader, { yPercent: -100, duration: 1.15, ease: 'power4.inOut' }, 0.3)
    .to(wave, {
      duration: 1.15, ease: 'power2.inOut',
      attr: { d: 'M0,0 L1440,0 L1440,40 C1080,190 1080,10 720,110 C360,200 360,20 0,130 Z' },
    }, 0.3)
    .to(wave, { duration: 0.5, ease: 'power2.out', attr: { d: 'M0,0 L1440,0 L1440,0 C1080,0 1080,0 720,0 C360,0 360,0 0,0 Z' } }, 1.0);
}
lenis?.stop();

/* ------------------------------------------------------------------ hero scroll: dip → flood → crumbs spell the tagline */
let heroActive = true, journeyActive = false;
if (hasGsap) {
  const heroEl = $('.hero');
  const crumbline = $('.hero__crumbline');
  const tagFallback = $('.hero__tagline-fallback');
  const cue = { f: 0, t: 0, s: 0 };
  ScrollTrigger.create({
    trigger: heroEl, start: 'top top', end: 'bottom bottom', scrub: true,
    onUpdate(self) {
      const p = self.progress;
      if (hero) {
        hero.state.dip = map(p, 0.03, 0.26);
        hero.state.lift = map(p, 0.0, 0.35);
        hero.state.flood = -0.2 + map(p, 0.2, 0.42) * 1.45;
        hero.state.text = map(p, 0.3, 0.56);
        hero.state.scatter = map(p, 0.84, 1.0);
      }
      // sound cues as the story plays
      const f = map(p, 0.2, 0.42), tx = map(p, 0.3, 0.56), sc = map(p, 0.84, 1.0);
      if (f > 0.08 && cue.f <= 0.08) sound.whoosh(1.2);
      if (tx > 0.04 && cue.t <= 0.04) sound.crunch(0.7);
      if (sc > 0.03 && cue.s <= 0.03) sound.crunch(1);
      cue.f = f; cue.t = tx; cue.s = sc;
      const cap = map(p, 0.5, 0.58) * (1 - map(p, 0.79, 0.85));
      crumbline.style.opacity = cap.toFixed(3);
      if (!canGL || !hero) tagFallback.style.opacity = (map(p, 0.3, 0.45) * (1 - map(p, 0.84, 0.97))).toFixed(3);
    },
  });
  ScrollTrigger.create({
    trigger: heroEl, start: 'top bottom', end: 'bottom top',
    onToggle: (self) => { heroActive = self.isActive; if (!hero) return; self.isActive ? hero.start() : hero.stop(); },
  });
  ScrollTrigger.create({ trigger: heroEl, start: 'top top', end: '30% top', toggleClass: { targets: '#nav', className: 'in-hero' } });
  $('#nav').classList.add('in-hero');
  gsap.timeline({ scrollTrigger: { trigger: heroEl, start: 'top top', end: '10% top', scrub: true } })
    .to('.hero__meta, .hero__scroll', { y: -40, opacity: 0, stagger: 0.05, ease: 'none' }, 0)
    .to('.hero__stripes', { yPercent: -30, rotate: -6, ease: 'none' }, 0);
  // without WebGL, still pour the chocolate: tint the hero as it scrolls
  if (!canGL) gsap.fromTo('.hero__flood', { yPercent: 101, y: 0 }, { yPercent: 0, y: 0, ease: 'none', scrollTrigger: { trigger: heroEl, start: '12% top', end: '36% top', scrub: true } });
}

/* ------------------------------------------------------------------ dipped headings: each line rises out of its own mask, then dips */
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function splitDip(el) {
  const text = el.dataset.text;
  el.innerHTML = text.split(' ').map((w) => `<span class="dw">${esc(w)}</span>`).join(' ');
  const lines = []; let lastTop = null;
  $$('.dw', el).forEach((sp) => { const t = sp.offsetTop; if (lastTop === null || Math.abs(t - lastTop) > 4) { lines.push([]); lastTop = t; } lines[lines.length - 1].push(sp.textContent); });
  el.innerHTML = lines.map((l) => `<span class="ln"><span class="dip__in">${l.map(esc).join(' ')}</span></span>`).join(' ');
}
const RISE_FROM = { yPercent: 105, rotate: 2.5, clipPath: 'inset(-25% -10% 105% -10%)' };
const RISE_TO = { yPercent: 0, rotate: 0, clipPath: 'inset(-25% -10% -25% -10%)' };
$$('[data-dip]').forEach((el) => {
  el.dataset.text = el.textContent.trim().replace(/\s+/g, ' ');
  el.setAttribute('aria-label', el.dataset.text);
  splitDip(el);
  if (!hasGsap) return;
  el.classList.add('is-dry');
  if (!reduced) el.classList.add('is-waiting');
  let w = el.clientWidth;
  new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 2) { w = el.clientWidth; splitDip(el); } }).observe(el);
  ScrollTrigger.create({
    trigger: el, start: 'top 85%', once: true,
    onEnter: () => {
      if (!reduced) {
        el.classList.remove('is-waiting');
        sound.tick?.();
        gsap.fromTo($$('.ln', el), RISE_FROM, { ...RISE_TO, duration: 1.15, ease: 'expo.out', stagger: 0.09, clearProps: 'transform,clipPath' });
      }
      setTimeout(() => el.classList.remove('is-dry'), reduced ? 0 : 380);
    },
  });
});

/* ------------------------------------------------------------------ paragraphs: words slide up line by line */
function revealWords(el) {
  const made = [];
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3 && n.textContent.trim()) {
        const frag = document.createDocumentFragment(); const parts = [];
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { const t = document.createTextNode(part); frag.appendChild(t); parts.push(t); return; }
          const m = document.createElement('span'); m.className = 'wm';
          const i = document.createElement('span'); i.className = 'wi'; i.textContent = part;
          m.appendChild(i); frag.appendChild(m); parts.push(m);
        });
        made.push({ orig: n, parts });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.matches('svg, img, br')) walk(n);
    });
  };
  walk(el);
  return () => made.forEach(({ orig, parts }) => { parts[0].before(orig); parts.forEach((p) => p.remove()); });
}
if (hasGsap && !reduced) {
  $$('.journey__intro > p, .journey__outro > p, .meetu__text > p, .meetu__quote p, .reviews__title, .studio__head p, .order__intro > p, .care__head p').forEach((el) => {
    const restore = revealWords(el);
    const words = $$('.wi', el);
    gsap.set(words, { yPercent: 110 });
    ScrollTrigger.create({
      trigger: el, start: 'top 88%', once: true,
      onEnter: () => {
        // group words by line so each line moves together
        let lastTop = null, line = -1;
        const delays = words.map((w) => { const t = w.parentElement.offsetTop; if (lastTop === null || Math.abs(t - lastTop) > 4) { line++; lastTop = t; } return line; });
        gsap.to(words, { yPercent: 0, duration: 1, ease: 'expo.out', delay: (i) => delays[i] * 0.07, onComplete: restore });
      },
    });
  });
}

/* ------------------------------------------------------------------ story: words light up as you read */
const statement = $('[data-scrub-words]');
if (statement) {
  const words = statement.textContent.trim().split(/\s+/);
  statement.innerHTML = words.map((w) => `<span class="w">${w}</span>`).join(' ');
  const spans = $$('.w', statement);
  if (!hasGsap) spans.forEach((s) => s.classList.add('on'));
  else ScrollTrigger.create({
    trigger: statement, start: 'top 80%', end: 'bottom 45%', scrub: true,
    onUpdate: (self) => { const n = Math.round(self.progress * spans.length); spans.forEach((s, i) => s.classList.toggle('on', i < n)); },
  });
}
$$('[data-count]').forEach((el) => {
  const to = parseFloat(el.dataset.count), from = parseFloat(el.dataset.countFrom || 0), dec = parseInt(el.dataset.decimals || 0, 10);
  if (reduced || !hasGsap) return;
  const o = { v: from };
  el.textContent = from.toFixed(dec);
  gsap.to(o, {
    v: to, duration: 1.8, ease: 'power3.out',
    scrollTrigger: { trigger: el, start: 'top 88%', once: true },
    onUpdate: () => { el.textContent = o.v.toFixed(dec); },
  });
});

/* ------------------------------------------------------------------ the cake journey */
const CATS = $$('.stop').map((li) => ({
  li, cat: li.dataset.cat, order: li.dataset.order,
  name: $('.stop__name', li).textContent, meta: $('.stop__meta', li).textContent,
  photos: (PHOTOS[li.dataset.cat] || []).map((p) => ({ ...p, url: img(p.f) })),
}));
const drawer = $('#drawer');
let drawerCat = null, lastFocus = null;
const cursorEl = document.querySelector('.cursor');
function openDialog(d) {
  lastFocus = document.activeElement;
  d.showModal();
  // dialogs live in the browser's top layer, above everything else: take the cursor in with them
  if (cursorEl) d.appendChild(cursorEl);
  lenis?.stop();
  document.documentElement.style.overflow = 'hidden';
}
function closeDialog(d) { if (d.open) d.close(); }
$$('dialog').forEach((d) => {
  d.addEventListener('close', () => { if (cursorEl && cursorEl.parentElement === d) document.body.insertBefore(cursorEl, document.body.firstChild); lenis?.start(); document.documentElement.style.overflow = ''; lastFocus?.focus?.({ preventScroll: true }); });
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) closeDialog(d); });
});
function openStop(k, first = 0) {
  const c = CATS[k]; if (!c) return;
  drawerCat = c;
  $('#drawer-title').textContent = c.name;
  $('#drawer-text').innerHTML = $('.stop__detail', c.li).innerHTML;
  const media = $('#drawer-media');
  media.innerHTML = '';
  const list = [...c.photos.slice(first), ...c.photos.slice(0, first)];
  list.forEach((p) => {
    const im = new Image();
    im.src = p.url; im.alt = `${CAT_LABEL[c.cat] || 'A bake'} by Chocorox`; im.width = p.w; im.height = p.h; im.decoding = 'async';
    media.appendChild(im);
  });
  openDialog(drawer);
  sound.whoosh(0.5);
  $('.drawer__panel', drawer).scrollTop = 0;
}
CATS.forEach((c, k) => {
  $('.stop__btn', c.li).addEventListener('click', () => openStop(k));
  // plain photo strip, used when there's no 3D
  const strip = document.createElement('div');
  strip.className = 'stop__strip';
  strip.innerHTML = c.photos.map((p, j) => `<img src="${p.url}" alt="${CAT_LABEL[c.cat]} by Chocorox" loading="lazy" width="${p.w}" height="${p.h}" data-k="${k}" data-j="${j}">`).join('');
  strip.addEventListener('click', (e) => { const im = e.target.closest('img'); if (im) openStop(+im.dataset.k, +im.dataset.j); });
  c.li.appendChild(strip);
});
$('#drawer-ask').addEventListener('click', (e) => {
  e.preventDefault();
  closeDialog(drawer);
  const sel = $('#f-item');
  if (drawerCat) { sel.value = drawerCat.order; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  setTimeout(() => {
    jumpTo($('#order'), -20);
    setTimeout(() => $('#f-name').focus({ preventScroll: true }), 1500);
  }, 80);
});

let journey = null;
const jNum = $('#j-num'), jTitle = $('#j-title'), jMeta = $('#j-meta'), jBar = $('#j-bar');
let jIdx = -1;
function setHud(k) {
  if (k === jIdx) return;
  if (jIdx >= 0) sound.pop(1.5 + k * 0.04);
  jIdx = k;
  const c = CATS[k];
  const swap = () => { jNum.textContent = String(k + 1).padStart(2, '0'); jTitle.textContent = c.name; jMeta.textContent = c.meta; };
  if (hasGsap && !reduced) {
    gsap.timeline()
      .to([jTitle, jMeta], { yPercent: -40, opacity: 0, duration: 0.22, ease: 'power2.in' })
      .add(swap)
      .fromTo([jTitle, jMeta], { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.5, ease: 'power3.out', stagger: 0.05 });
  } else swap();
}
if (canGL) {
  import('./journey.js').then(({ createJourney }) => {
    try {
      const canvas = $('#journey-gl');
      journey = createJourney({
        canvas, stage: $('.journey__stage'), stops: CATS, isMobile, reducedMotion: reduced,
        onHover: (on) => { canvas.dataset.hover = on ? '1' : ''; canvas.style.cursor = on ? 'pointer' : ''; },
        onOpen: (k, j) => openStop(k, j),
      });
      if (hasGsap) {
        ScrollTrigger.create({
          trigger: '.journey__track', start: 'top top', end: 'bottom bottom', scrub: true,
          onUpdate: (self) => {
            journey.state.progress = self.progress;
            jBar.style.transform = `scaleX(${self.progress.toFixed(4)})`;
            setHud(Math.min(CATS.length - 1, Math.round(self.progress * (CATS.length - 1))));
          },
        });
        ScrollTrigger.create({ trigger: '.journey__track', start: 'top bottom', end: 'bottom top', onToggle: (s) => { journeyActive = s.isActive; s.isActive ? journey.start() : journey.stop(); } });
        if (ScrollTrigger.isInViewport($('.journey__track'))) { journeyActive = true; journey.start(); }
        ScrollTrigger.refresh();
      } else journey.start();
      setHud(0);
      document.documentElement.classList.add('has-journey');
      $('#j-open').addEventListener('click', () => openStop(Math.max(0, jIdx)));
    } catch (err) {
      console.warn('3D journey unavailable', err);
      document.documentElement.classList.add('no-webgl');
      ScrollTrigger?.refresh();
    }
  }).catch((err) => {
    console.warn('3D journey unavailable', err);
    document.documentElement.classList.add('no-webgl');
    ScrollTrigger?.refresh();
  });
}

/* ------------------------------------------------------------------ meetu: the chocolate melts off the portrait */
if (hasGsap) {
  gsap.fromTo('.meetu__melt', { yPercent: -34, y: 0 }, { yPercent: 78, y: 0, ease: 'none', scrollTrigger: { trigger: '.meetu__frame', start: 'top 85%', end: 'center 52%', scrub: true } });
  gsap.fromTo('.meetu__frame img', { scale: 1.18 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.meetu', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.fromTo('.meetu__frame', { clipPath: 'inset(14% 10% 14% 10% round 28px)' }, { clipPath: 'inset(0% 0% 0% 0% round 28px)', ease: 'none', scrollTrigger: { trigger: '.meetu__frame', start: 'top 95%', end: 'center 55%', scrub: true } });
  gsap.fromTo('.meetu__marquee', { xPercent: 4 }, { xPercent: -38, ease: 'none', scrollTrigger: { trigger: '.meetu', start: 'top bottom', end: 'bottom top', scrub: true } });
}

/* ------------------------------------------------------------------ reviews: rivers you can drag */
const river = $('#river');
const rowsN = isMobile ? 2 : 3;
const rowData = Array.from({ length: rowsN }, () => []);
REVIEWS.forEach((r, i) => rowData[i % rowsN].push(r));
const card = (r) => {
  const cls = r.t.length < 48 ? ' rv--short' : r.t.length > 130 ? ' rv--wide' : '';
  return `<li class="rv${cls}"><blockquote><p>${r.t}</p><cite>${r.n} <small>on Google</small></cite></blockquote></li>`;
};
const rows = rowData.map((list, i) => {
  const ul = document.createElement('ul');
  ul.className = 'river__row';
  ul.innerHTML = list.map(card).join('') + list.map(card).join('').replaceAll('<li class="rv', '<li aria-hidden="true" class="rv');
  river.appendChild(ul);
  return { el: ul, x: -i * 140, dir: i % 2 ? 1 : -1, hover: false, w: 0 };
});
const measure = () => rows.forEach((r) => { r.w = r.el.scrollWidth / 2; });
measure(); window.addEventListener('resize', measure);
document.fonts?.ready.then(measure);
rows.forEach((r) => { r.el.addEventListener('pointerenter', () => { r.hover = true; }); r.el.addEventListener('pointerleave', () => { r.hover = false; }); });
let rvVel = 0, rvDrag = null, riverOn = false;
lenis?.on('scroll', ({ velocity }) => { rvVel = velocity; });
river.addEventListener('pointerdown', (e) => { rvDrag = { x: e.clientX, moved: 0 }; river.setPointerCapture(e.pointerId); river.classList.add('is-dragging'); });
river.addEventListener('pointermove', (e) => {
  if (!rvDrag) return;
  const dx = e.clientX - rvDrag.x; rvDrag.x = e.clientX; rvDrag.moved += Math.abs(dx);
  rows.forEach((r) => { r.x += dx; });
});
const endDrag = () => { rvDrag = null; river.classList.remove('is-dragging'); };
river.addEventListener('pointerup', endDrag); river.addEventListener('pointercancel', endDrag);
if (hasGsap) {
  ScrollTrigger.create({ trigger: river, start: 'top bottom', end: 'bottom top', onToggle: (s) => { riverOn = s.isActive; } });
  gsap.ticker.add((time, dtMs) => {
    if (!riverOn) return;
    const dt = Math.min(dtMs / 1000, 0.05);
    rows.forEach((r) => {
      const base = reduced ? 0 : 38;
      const speed = r.hover || rvDrag ? 0 : (base + Math.abs(rvVel) * 18) * r.dir;
      r.x += speed * dt;
      if (r.w) { r.x = ((r.x % r.w) + r.w) % r.w - r.w; }
      r.el.style.transform = `translate3d(${r.x.toFixed(1)}px,0,0)`;
    });
    rvVel *= 0.9;
  });
  gsap.from('.reviews__stars i', { scale: 0, rotate: -90, stagger: 0.09, duration: 0.7, ease: 'back.out(2.2)', scrollTrigger: { trigger: '.reviews__stars', start: 'top 85%', once: true } });
}

/* ------------------------------------------------------------------ how ordering works: the smiley draws itself */
const arcs = [0, 1, 2].map((i) => $(`#arc${i}`));
const steps = $$('.how__step');
const done = $('.how__done');
arcs.forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L; p.dataset.len = L; });
if (hasGsap) {
  let wink = false;
  ScrollTrigger.create({
    trigger: '.how', start: 'top top', end: 'bottom bottom', scrub: true,
    onUpdate: (self) => {
      const p = self.progress;
      arcs.forEach((a, i) => {
        const L = +a.dataset.len, d = map(p, 0.05 + i * 0.27, 0.27 + i * 0.27);
        a.style.strokeDashoffset = (L * (1 - d)).toFixed(1);
        if (d >= 1 && !(a.dataset.done === '1')) { a.dataset.done = '1'; sound.pop(1 + i * 0.25); }
        if (d < 1) a.dataset.done = '';
      });
      const active = p < 0.32 ? 0 : p < 0.59 ? 1 : 2;
      steps.forEach((s, i) => s.classList.toggle('is-on', i === active));
      const fin = p > 0.88;
      done.classList.toggle('is-on', fin);
      if (fin && !wink) { sound.chime(); if (reduced) wink = true; }
      if (fin && !wink && !reduced) { wink = true; gsap.fromTo('.how__smile', { scale: 1 }, { scale: 1.08, yoyo: true, repeat: 1, duration: 0.25, ease: 'power2.out' }); }
      if (!fin) wink = false;
    },
  });
} else {
  document.documentElement.classList.add('static-how');
  arcs.forEach((a) => { a.style.strokeDashoffset = 0; });
  steps.forEach((s) => s.classList.add('is-on'));
}

/* ------------------------------------------------------------------ care: the card slides out of its sleeve */
if (hasGsap) {
  gsap.fromTo('.care__card', { yPercent: 30 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.care', start: 'top 85%', end: 'top 15%', scrub: true } });
  gsap.fromTo('.care__sleeve', { yPercent: -25 }, { yPercent: 88, ease: 'none', scrollTrigger: { trigger: '.care', start: 'top 85%', end: 'top 15%', scrub: true } });
  gsap.from('.care__tips li', { y: 24, opacity: 0, stagger: 0.07, duration: 0.7, ease: 'power3.out', scrollTrigger: { trigger: '.care__tips', start: 'top 75%', once: true } });
  /* footer: white icing drips down onto the chocolate */
  gsap.from('.footer__card', { yPercent: 18, scale: 0.94, ease: 'none', scrollTrigger: { trigger: '.footer__card', start: 'top bottom', end: 'bottom bottom', scrub: true } });
}

/* ------------------------------------------------------------------ a burst of crumbs when the order is sent */
const burstCv = $('#burst');
function crumbBurst(fromEl) {
  if (reduced || !burstCv) return;
  const ctx = burstCv.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  burstCv.width = innerWidth * dpr; burstCv.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = fromEl.getBoundingClientRect();
  const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
  const cols = ['#cc5a92', '#c9bf45', '#f7eef2', '#d9a86c', '#8a5a36', '#e7c48f'];
  const parts = Array.from({ length: 110 }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 260 + Math.random() * 520;
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 3 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 12, c: cols[Math.floor(Math.random() * cols.length)], k: Math.random() < 0.5 };
  });
  let last = performance.now(), life = 0;
  const step = (now) => {
    const dt = Math.min((now - last) / 1000, 0.04); last = now; life += dt;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach((p) => {
      p.vy += 900 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - life / 1.6); ctx.fillStyle = p.c;
      if (p.k) { ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66);
      ctx.restore();
    });
    if (life < 1.6) requestAnimationFrame(step); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  requestAnimationFrame(step);
}

/* ------------------------------------------------------------------ order form → WhatsApp */
const form = $('#order-form');
const F = (n) => form.elements[n];
const today = new Date();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
F('date').min = iso(today);
const prettyDate = (v) => {
  if (!v) return '';
  const [y, m, d] = v.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
const areaField = $('#area-field'), areaLabel = $('#area-label'), areaHint = $('#area-hint');
function syncDelivery() {
  const v = form.querySelector('input[name="delivery"]:checked')?.value || '';
  areaField.hidden = v.startsWith('Pickup');
  if (v.startsWith('Ship')) {
    areaLabel.textContent = 'City and pin code';
    F('area').placeholder = 'e.g. Pune, 411001';
    areaHint.textContent = 'Cookies and granola can be couriered to other cities. Courier is charged at the actual cost.';
  } else if (v.startsWith('I’ll') || v.startsWith("I'll")) {
    areaLabel.textContent = 'Where is it going?';
    F('area').placeholder = 'Optional, e.g. Andheri East';
    areaHint.textContent = '';
  } else {
    areaLabel.textContent = 'Area or pin code';
    F('area').placeholder = 'e.g. Powai, 400076';
    areaHint.textContent = 'Delivery is available all over Mumbai.';
  }
}
function buildMessage() {
  const v = (n) => (F(n).value || '').trim();
  const delivery = form.querySelector('input[name="delivery"]:checked')?.value || '';
  const lines = ['Hi Meetu! I’d like to place an order with Chocorox.', ''];
  const add = (label, val) => { if (val) lines.push(`*${label}:* ${val}`); };
  add('Name', v('name'));
  add('Order', v('product'));
  add('Occasion', v('occasion'));
  add('Needed on', prettyDate(v('date')));
  add('For', v('people') ? `about ${v('people')} people` : '');
  add('Flavour / theme', v('idea'));
  add('Message on cake', v('cakeMessage') ? `“${v('cakeMessage')}”` : '');
  add('Delivery', delivery + (v('area') && !delivery.startsWith('Pickup') ? ` (${v('area')})` : ''));
  add('Notes', v('notes'));
  lines.push('', 'Sent from the Chocorox website');
  return lines.join('\n');
}
const bubble = $('#preview-bubble');
const escapeHTML = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderPreview() {
  // show WhatsApp's *bold* the way WhatsApp will
  bubble.innerHTML = escapeHTML(buildMessage()).replace(/\*(.+?)\*/g, '<b>$1</b>');
}
function setError(name, msg) {
  const el = $(`#e-${name}`);
  if (el) el.textContent = msg || '';
  F(name).closest('.field').classList.toggle('is-invalid', !!msg);
  F(name).setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg) F(name).setAttribute('aria-describedby', `e-${name}`); else F(name).removeAttribute('aria-describedby');
}
const STEP_FIELDS = { 1: ['name', 'product', 'date'], 2: ['people'], 3: [] };
function validate(only) {
  let first = null;
  const want = (n) => !only || only.includes(n);
  const fail = (n, m) => { setError(n, m); first = first || F(n); };
  if (want('name')) { if (F('name').value.trim().length < 2) fail('name', 'Please add your name so Meetu knows who it’s for.'); else setError('name'); }
  if (want('product')) { if (!F('product').value) fail('product', 'Choose what you’d like to order.'); else setError('product'); }
  if (want('date')) {
    if (!F('date').value) fail('date', 'Pick the date you need it.');
    else if (F('date').value < iso(new Date())) fail('date', 'That date has already passed. Pick today or later.');
    else setError('date');
  }
  if (want('people')) { const ppl = F('people').value; if (ppl && (+ppl < 1 || +ppl > 500)) fail('people', 'Enter a number between 1 and 500.'); else setError('people'); }
  return first;
}

/* the form in three short steps (all fields show as one form without JavaScript) */
const formSteps = $$('.form__step', form);
let formStep = 1;
form.classList.add('is-stepped');
$('.form__progress button[data-go="1"]')?.setAttribute('aria-current', 'step');
function goStep(n, { focus = true, check = true } = {}) {
  n = Math.max(1, Math.min(3, n));
  if (n === formStep) return;
  // moving forward checks the steps being left
  if (check && n > formStep) {
    for (let k = formStep; k < n; k++) {
      const bad = validate(STEP_FIELDS[k]);
      if (bad) { if (k !== formStep) goStep(k, { check: false }); bad.focus(); $('#form-status').textContent = ''; sound.tick?.(0.6); return; }
    }
  }
  const dir = n > formStep ? 1 : -1;
  const from = formSteps[formStep - 1], to = formSteps[n - 1];
  formStep = n;
  from.classList.remove('is-active'); to.classList.add('is-active');
  $$('.form__progress button', form).forEach((b) => {
    const k = +b.dataset.go;
    if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.classList.toggle('is-done', k < n);
  });
  if (hasGsap && !reduced) gsap.fromTo(to, { opacity: 0, x: 40 * dir }, { opacity: 1, x: 0, duration: 0.6, ease: 'expo.out', clearProps: 'opacity,transform' });
  sound.pop?.(1 + n * 0.12);
  if (focus) to.querySelector('input:not([type=radio]), select, textarea, input[type=radio]:checked')?.focus({ preventScroll: true });
  // the form's height changed, so everything below moved
  if (hasGsap) requestAnimationFrame(() => ScrollTrigger.refresh());
}
form.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  e.preventDefault();
  goStep(+b.dataset.go);
});
// pressing Enter in steps 1 and 2 moves on instead of sending
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && formStep < 3 && e.target.matches('input')) { e.preventDefault(); goStep(formStep + 1); }
});
window.chxOrderStep = (n, opts) => goStep(n, opts);
form.addEventListener('input', (e) => {
  renderPreview();
  if (e.target.closest('.field')?.classList.contains('is-invalid')) validate(STEP_FIELDS[formStep]);
});
form.addEventListener('change', () => { syncDelivery(); renderPreview(); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (formStep < 3) { goStep(formStep + 1); return; }
  const bad = validate();
  const status = $('#form-status');
  if (bad) {
    const k = +bad.closest('.form__step').dataset.step;
    if (k !== formStep) goStep(k, { check: false, focus: false });
    bad.focus(); status.textContent = 'A couple of things need filling in first.'; return;
  }
  const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(buildMessage())}`;
  // note: window.open(..., 'noopener') always returns null, so open normally and cut the link back to us
  const win = window.open(url, '_blank');
  if (win) win.opener = null;
  else location.href = url; // pop-up blocked: open WhatsApp in this tab instead
  crumbBurst(form.querySelector('button[type=submit]'));
  sound.crunch(1.2); setTimeout(() => sound.chime(), 180);
  status.innerHTML = `Opening WhatsApp… If nothing happened, <a href="${url}" target="_blank" rel="noopener">tap here to open it</a>.`;
});
syncDelivery();
renderPreview();

/* ------------------------------------------------------------------ menu overlay */
const menu = $('#menu'), toggle = $('#menu-toggle');
let menuOpen = false;
function openMenu() {
  if (menuOpen) return; menuOpen = true;
  menu.hidden = false;
  toggle.setAttribute('aria-expanded', 'true');
  toggle.querySelector('.nav__toggle-label').textContent = 'Close';
  document.body.classList.add('menu-open');
  lenis?.stop();
  if (hasGsap && !reduced) {
    gsap.fromTo('.menu__wash', { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.8, ease: 'power4.inOut' });
    gsap.fromTo('.menu__links a', { yPercent: 110 }, { yPercent: 0, stagger: 0.05, duration: 0.8, ease: 'power4.out', delay: 0.3 });
    gsap.fromTo('.menu__aside', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.6, delay: 0.5 });
  } else $('.menu__wash').style.clipPath = 'none';
  setTimeout(() => $('.menu__links a')?.focus({ preventScroll: true }), 50);
}
function closeMenu(instant = false) {
  if (!menuOpen) return; menuOpen = false;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.querySelector('.nav__toggle-label').textContent = 'Menu';
  document.body.classList.remove('menu-open');
  lenis?.start();
  const hide = () => { menu.hidden = true; };
  if (hasGsap && !reduced && !instant) {
    gsap.to('.menu__links a', { yPercent: -110, stagger: 0.03, duration: 0.4, ease: 'power3.in' });
    gsap.to('.menu__wash', { clipPath: 'inset(100% 0 0% 0)', duration: 0.7, ease: 'power4.inOut', delay: 0.15, onComplete: hide });
    gsap.to('.menu__aside', { opacity: 0, duration: 0.3 });
  } else hide();
}
toggle.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuOpen) { closeMenu(); toggle.focus(); }
  if (e.key === 'Tab' && menuOpen) {
    // keep keyboard focus inside the open menu
    const f = [toggle, ...$$('a', menu)];
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
});

/* ------------------------------------------------------------------ custom cursor */
if (finePointer && hasGsap) {
  document.documentElement.classList.add('has-cursor');
  const cur = $('.cursor'), label = $('.cursor__label');
  const xTo = gsap.quickTo(cur, 'x', { duration: 0.35, ease: 'power3' });
  const yTo = gsap.quickTo(cur, 'y', { duration: 0.35, ease: 'power3' });
  let lastLabel = '';
  const setLabel = (t) => {
    if (t === lastLabel) return; lastLabel = t;
    label.textContent = t || '';
    cur.classList.toggle('is-active', !!t);
  };
  window.addEventListener('pointermove', (e) => {
    xTo(e.clientX); yTo(e.clientY); cur.classList.add('is-live');
    const el = e.target.closest?.('[data-cursor], a, button, label.choice, .journey__gl, .hero__gl, .river');
    let t = '';
    if (el) {
      if (el.dataset.cursor) t = el.dataset.cursor;
      else if (el.classList.contains('journey__gl')) t = el.dataset.hover ? 'Open' : '';
      else if (el.classList.contains('hero__gl')) t = el.style.cursor === 'pointer' ? 'Poke' : '';
      else if (el.classList.contains('river')) t = 'Drag';
      else t = el.matches('a') ? 'Go' : el.matches('label.choice') ? 'Pick' : 'Click';
    }
    setLabel(t);
  }, { passive: true });
  window.addEventListener('pointerdown', () => cur.classList.add('is-down'));
  window.addEventListener('pointerup', () => cur.classList.remove('is-down'));
  document.addEventListener('pointerleave', () => setLabel(''));
}

/* ------------------------------------------------------------------ misc */
$('#year').textContent = String(new Date().getFullYear());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hero?.stop(); journey?.stop(); cake?.stop(); fluid?.stop(); return; }
  // back on the tab: resume whichever 3D scene is on screen
  if (hero && (heroActive || !hasGsap)) hero.start();
  if (journey && (journeyActive || !hasGsap)) journey.start();
  if (cake && ScrollTrigger?.isInViewport($('.studio'))) cake.start();
  if (fluid && ScrollTrigger?.isInViewport($('#story'))) fluid.start();
});
window.addEventListener('load', () => ScrollTrigger?.refresh());

/* ------------------------------------------------------------------ sound toggle */
const sToggle = $('#sound-toggle');
const setSoundUI = (v) => sToggle.setAttribute('aria-pressed', v ? 'true' : 'false');
sToggle.addEventListener('click', () => setSoundUI(sound.setOn(!sound.enabled)));
if (sound.wanted()) {
  // browsers only allow sound after a tap or key press, so switch it back on at the first one
  setSoundUI(true);
  const wake = () => { setSoundUI(sound.setOn(true)); window.removeEventListener('pointerdown', wake, true); window.removeEventListener('keydown', wake, true); };
  window.addEventListener('pointerdown', wake, true); window.addEventListener('keydown', wake, true);
}
if (finePointer) {
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest?.('a, button, label.choice');
    if (t && !t.contains(e.relatedTarget)) sound.tick();
  });
}

/* ------------------------------------------------------------------ magnetic buttons */
if (finePointer && hasGsap && !reduced) {
  $$('.btn, .nav__toggle, .nav__sound, .hero__scroll').forEach((el) => {
    el.classList.add('magnetic');
    const xTo = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3' });
    const yTo = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3' });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * 0.3);
      yTo((e.clientY - (r.top + r.height / 2)) * 0.4);
    });
    el.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
  });
}

/* ------------------------------------------------------------------ the nav tucks away while you read, and comes back when you scroll up */
if (lenis) {
  const nav = $('#nav');
  let lastY = 0;
  lenis.on('scroll', ({ scroll }) => {
    const down = scroll > lastY + 2, up = scroll < lastY - 2;
    if (down && scroll > 400 && !menuOpen) nav.classList.add('is-tucked');
    else if (up || scroll < 200) nav.classList.remove('is-tucked');
    lastY = scroll;
  });
}


/* start heavy below-the-fold scenes only when the visitor gets near them */
function whenNear(el, fn, margin = '120% 0px') {
  if (!el) return;
  if (!('IntersectionObserver' in window)) { fn(); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: margin });
  io.observe(el);
}

/* ------------------------------------------------------------------ stir the chocolate (fluid behind the story) */
let fluid = null;
if (canGL && !reduced) whenNear($('#story'), () => {
  import('./fluid.js').then(({ createFluid }) => {
    try {
      fluid = createFluid({ canvas: $('#fluid'), area: $('#story'), isMobile });
      if (hasGsap) ScrollTrigger.create({ trigger: '#story', start: 'top bottom', end: 'bottom top', onToggle: (st) => (st.isActive ? fluid.start() : fluid.stop()) });
      if (hasGsap) { if (ScrollTrigger.isInViewport($('#story'))) fluid.start(); }
      else fluid.start();
    } catch (err) { console.warn('fluid unavailable', err); document.documentElement.classList.add('no-fluid'); }
  }).catch(() => document.documentElement.classList.add('no-fluid'));
}); else document.documentElement.classList.add('no-fluid');

/* ------------------------------------------------------------------ design your cake (3D) */
let cake = null;
if (canGL) whenNear($('#design'), () => {
  import('./cake.js').then(({ createCake, OPTIONS }) => {
    const formEl = $('#studio');
    const state = { tiers: 2, sponge: 'Rose pistachio', frosting: 'Blush pink', drip: 'Dark chocolate', toppings: ['Berries', 'Flowers'], message: '', slice: true };
    const group = (legend, name, items, type = 'radio', swatch = null) => `
      <fieldset><legend>${legend}</legend>${items.map((it) => {
        const val = typeof it === 'string' ? it : it[0];
        const col = swatch ? swatch[val] : null;
        const checked = type === 'radio' ? String(state[name]) === String(val) : state[name].includes(val);
        return `<label class="chip${swatch && name === 'frosting' ? ' chip--swatch' : ''}"><input type="${type}" name="${name}" value="${val}"${checked ? ' checked' : ''}${swatch && name === 'frosting' ? ` aria-label="${val}"` : ''}><span>${col ? `<i style="background:${col}"></i>` : ''}${swatch && name === 'frosting' ? '' : (typeof it === 'string' ? it : it[1])}</span></label>`;
      }).join('')}</fieldset>`;
    formEl.innerHTML =
      group('Tiers', 'tiers', [['1', 'One'], ['2', 'Two'], ['3', 'Three']]) +
      group('Sponge (see it in the slice)', 'sponge', Object.keys(OPTIONS.sponge), 'radio', OPTIONS.sponge) +
      group('Frosting', 'frosting', Object.keys(OPTIONS.frosting), 'radio', OPTIONS.frosting) +
      group('Drip', 'drip', Object.keys(OPTIONS.drip), 'radio', Object.fromEntries(Object.entries(OPTIONS.drip).map(([k, v]) => [k, v || 'transparent']))) +
      group('Toppings', 'toppings', OPTIONS.toppings, 'checkbox') +
      `<div class="studio__msg"><label class="studio__label" for="cake-msg">Message on top</label><input id="cake-msg" type="text" maxlength="28" placeholder="e.g. Happy 7th Aarav"></div>
       <label class="chip"><input type="checkbox" name="slice" checked><span>Show a slice</span></label>
       <p class="studio__summary" id="studio-summary" aria-live="polite"></p>
       <div class="studio__actions">
         <a class="btn btn--wa" href="https://wa.me/${WA_NUMBER}" target="_blank" rel="noopener" id="studio-send" data-cursor="Send"><svg viewBox="0 0 24 24" aria-hidden="true" class="wa-icon"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>Send this design to Meetu</a>
         <button type="button" class="btn btn--ghost" id="studio-pic" data-cursor="Save"><span id="studio-pic-label">Save a picture</span></button>
         <a class="link-arrow studio__use" href="#order" id="studio-use">Add it to my order form</a>
       </div>
       <p class="studio__note">Sending opens WhatsApp with your design written out for Meetu. Add the picture to the chat if you like.</p>`;
    const frostLabel = $$('legend', formEl)[2];
    const summary = () => {
      const t = state.toppings.length ? `, topped with ${state.toppings.join(', ').toLowerCase()}` : '';
      const d = state.drip === 'No drip' ? '' : `, ${state.drip.toLowerCase()} drip`;
      const m = state.message.trim() ? `, “${state.message.trim()}” on top` : '';
      return `${state.tiers === 1 ? 'One tier' : state.tiers === 2 ? 'Two tiers' : 'Three tiers'}, ${state.sponge.toLowerCase()} sponge, ${state.frosting.toLowerCase()} frosting${d}${t}${m}`;
    };
    const sum = $('#studio-summary');
    const refresh = () => { sum.textContent = summary() + '.'; frostLabel.textContent = `Frosting: ${state.frosting}`; };
    try {
      cake = createCake({ canvas: $('#cake-gl'), stage: $('.studio__stage'), isMobile, reducedMotion: reduced });
      cake.build(state); refresh();
      if (hasGsap) {
        ScrollTrigger.create({ trigger: '.studio', start: 'top bottom', end: 'bottom top', onToggle: (st) => (st.isActive ? cake.start() : cake.stop()) });
        if (ScrollTrigger.isInViewport($('.studio'))) cake.start();
        ScrollTrigger.refresh();
      } else cake.start();
    } catch (err) {
      console.warn('cake designer unavailable', err);
      $('.studio').hidden = true; $$('a[href="#design"]').forEach((a) => a.closest('li')?.remove());
      return;
    }
    formEl.addEventListener('change', (e) => {
      const el = e.target;
      if (el.name === 'toppings') state.toppings = $$('input[name="toppings"]:checked', formEl).map((i) => i.value);
      else if (el.name === 'slice') state.slice = el.checked;
      else if (el.name === 'tiers') state.tiers = +el.value;
      else if (el.name in state) state[el.name] = el.value;
      cake.build(state); refresh();
      el.name === 'toppings' && el.checked ? sound.crunch(0.5) : sound.pop(1.1);
    });
    let mt = 0;
    $('#cake-msg').addEventListener('input', (e) => { state.message = e.target.value; clearTimeout(mt); mt = setTimeout(() => { cake.build(state); refresh(); }, 280); });
    formEl.addEventListener('submit', (e) => e.preventDefault());

    // ---- send the design straight to Meetu on WhatsApp ----
    const designMessage = () => {
      const lines = [
        'Hi Meetu! I designed a cake on the Chocorox website. Could you make something like this?', '',
        `*Tiers:* ${['', 'One', 'Two', 'Three'][state.tiers]}`,
        `*Sponge:* ${state.sponge}`,
        `*Frosting:* ${state.frosting}`,
        `*Drip:* ${state.drip === 'No drip' ? 'None' : state.drip}`,
        `*Toppings:* ${state.toppings.length ? state.toppings.join(', ') : 'None'}`,
      ];
      if (state.message.trim()) lines.push(`*Message on top:* ${state.message.trim()}`);
      lines.push('', 'It’s just a sketch, so I’d love your ideas too.', '', 'Sent from the Chocorox website');
      return lines.join('\n');
    };
    const sendBtn = $('#studio-send');
    const syncSend = () => { sendBtn.href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(designMessage())}`; };
    syncSend();
    formEl.addEventListener('change', syncSend);
    $('#cake-msg').addEventListener('input', syncSend);
    sendBtn.addEventListener('click', () => { syncSend(); crumbBurst(sendBtn); sound.crunch(1.1); setTimeout(() => sound.chime(), 180); });

    // ---- a picture card of the cake: shared on phones, downloaded on computers ----
    const logoImg = new Image(); logoImg.src = 'assets/img/chocorox-logo.svg';
    let picFile = null, picT = 0;
    const wrap = (ctx, text, x, y, maxW, lh) => {
      const words = text.split(' '); let line = '', yy = y;
      words.forEach((w) => { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, yy); line = w; yy += lh; } else line = t; });
      if (line) ctx.fillText(line, x, yy); return yy;
    };
    const makeCard = () => new Promise((resolve) => {
      const shot = cake.capture();
      const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(W / 2, 520, 80, W / 2, 560, 820); g.addColorStop(0, '#ffffff'); g.addColorStop(.6, '#f6efe6'); g.addColorStop(1, '#ead9c7');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      if (logoImg.complete && logoImg.naturalWidth) x.drawImage(logoImg, W / 2 - 150, 64, 300, 300 * (logoImg.naturalHeight / logoImg.naturalWidth));
      const s = Math.min(980 / shot.width, 820 / shot.height);
      x.drawImage(shot, (W - shot.width * s) / 2, 230 + (820 - shot.height * s) / 2, shot.width * s, shot.height * s);
      x.fillStyle = '#55343f'; x.font = '600 52px Poppins, sans-serif'; x.textAlign = 'left';
      x.fillText('My Chocorox cake sketch', 80, 1130);
      x.fillStyle = '#5a4550'; x.font = '400 30px Poppins, sans-serif';
      const yEnd = wrap(x, summary() + '.', 80, 1182, W - 160, 42);
      x.fillStyle = '#a83c74'; x.font = '600 24px Poppins, sans-serif';
      x.fillText('Designed on chocorox-meetu.github.io', 80, Math.min(H - 48, yEnd + 64));
      c.toBlob((b) => resolve(b ? new File([b], 'chocorox-cake-sketch.png', { type: 'image/png' }) : null), 'image/png');
    });
    // build the picture ahead of time, so sharing happens straight from the tap (phones require that)
    const prepPic = () => { clearTimeout(picT); picT = setTimeout(async () => { try { picFile = await makeCard(); } catch (e) { picFile = null; } }, 500); };
    const canShareFiles = (f) => { try { return !!(f && navigator.canShare && navigator.canShare({ files: [f] }) && window.matchMedia('(hover: none)').matches); } catch (e) { return false; } };
    if (window.matchMedia('(hover: none)').matches && navigator.canShare) $('#studio-pic-label').textContent = 'Share a picture';
    prepPic();
    formEl.addEventListener('change', prepPic);
    $('#cake-msg').addEventListener('input', prepPic);
    $('#studio-pic').addEventListener('click', async () => {
      const file = picFile || await makeCard();
      if (!file) return;
      sound.pop(1.2);
      if (canShareFiles(file)) {
        try { await navigator.share({ files: [file], title: 'My Chocorox cake sketch', text: 'My cake sketch from the Chocorox website' }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    });
    $('#studio-use').addEventListener('click', (e) => {
      e.preventDefault();
      const sel = $('#f-item');
      if (!sel.value) { sel.value = state.tiers > 1 ? 'Anniversary / wedding cake' : 'Theme / birthday cake'; }
      const idea = $('#f-idea');
      idea.value = `My sketch from the website: ${summary()}.`;
      if (state.message.trim()) $('#f-msg').value = state.message.trim();
      form.dispatchEvent(new Event('change', { bubbles: true }));
      renderPreview();
      window.chxOrderStep?.(1, { check: false, focus: false });
      jumpTo($('#order'), -20);
      setTimeout(() => $('#f-name').focus({ preventScroll: true }), 1500);
    });
  }).catch((err) => { console.warn('cake designer unavailable', err); $('.studio').hidden = true; });
}); else {
  $$('a[href="#design"]').forEach((a) => a.closest('li')?.remove());
}

/* ------------------------------------------------------------------ liquid seams between chapters */
let seamVel = 0;
lenis?.on('scroll', ({ velocity }) => { seamVel = velocity; });
try { createSeams({ reduced, getVelocity: () => (lenis ? seamVel : 0), onDrip: () => sound.drip?.() }); } catch (err) { console.warn('seams unavailable', err); }

/* ------------------------------------------------------------------ things lean into fast scrolling */
if (hasGsap && !reduced && lenis) {
  const leaners = $$('.meetu__photo, .care__box, .footer__card, .preview__phone');
  const setters = leaners.map((el) => gsap.quickTo(el, 'skewY', { duration: 0.5, ease: 'power3.out' }));
  lenis.on('scroll', ({ velocity }) => { const k = Math.max(-3.5, Math.min(3.5, velocity * 0.12)); setters.forEach((q) => q(k)); });
}

/* ------------------------------------------------------------------ chapter indicator in the nav */
if (hasGsap) {
  const CH = [['#top', 'Chocorox'], ['#story', 'The promise'], ['#bakes', 'Out of the oven'], ['#meetu', 'Meet Meetu'], ['#reviews', 'Reviews'], ['#how', 'How it works'], ['#design', 'Design your cake'], ['#order', 'Your order'], ['#care', 'Cake care'], ['#contact', 'Visit']]
    .filter(([sel]) => { const el = $(sel); return el && !el.hidden && getComputedStyle(el).display !== 'none'; });
  const num = $('.nav__chapter-num'), roll = $('.nav__chapter-roll');
  let cur = 0;
  const show = (i) => {
    if (i === cur) return;
    const dir = i > cur ? 1 : -1; cur = i;
    sound.shimmer?.();
    num.textContent = String(i + 1).padStart(2, '0');
    const old = $('.nav__chapter-name', roll);
    const nu = document.createElement('span'); nu.className = 'nav__chapter-name'; nu.textContent = CH[i][1];
    roll.appendChild(nu);
    if (reduced) { old.remove(); return; }
    gsap.fromTo(nu, { yPercent: 110 * dir }, { yPercent: 0, duration: 0.7, ease: 'expo.out' });
    gsap.to(old, { yPercent: -110 * dir, duration: 0.7, ease: 'expo.out', onComplete: () => old.remove() });
  };
  CH.forEach(([sel], i) => ScrollTrigger.create({ trigger: sel, start: 'top 50%', end: 'bottom 50%', onToggle: (st) => { if (st.isActive) show(i); } }));
}

/* ------------------------------------------------------------------ the crumb world */
let world = null;
if (canGL && !reduced) {
  import('./world.js').then(({ createWorld }) => {
    try {
      world = createWorld({
        canvas: $('#world'), isMobile,
        chapters: [
          { sel: '#top', shape: 'none', opacity: 0, trim: 0.75 },
          { sel: '#story', shape: 'drift', opacity: 0.9, lead: 0.13 },
          { sel: '#bakes', shape: 'vortex', opacity: 0.55 },
          { sel: '#meetu', shape: 'ring', target: '.meetu__frame' },
          { sel: '#reviews', shape: 'river', target: '#river', opacity: 0.5 },
          { sel: '#how', shape: 'smile', target: '.how__smile' },
          { sel: '#design', shape: 'planet', target: '.studio__stage' },
          { sel: '#order', shape: 'orbit', target: '#order-form .is-active .form__next, #order-form .is-active button[type="submit"]', dynamic: true, opacity: 0.85 },
          { sel: '#care', shape: 'frame', target: '.care__box' },
          { sel: '#contact', shape: 'pile' },
        ],
      });
      world.start();
      document.addEventListener('visibilitychange', () => (document.hidden ? world.stop() : world.start()));
    } catch (err) { console.warn('crumb world unavailable', err); $('#world').hidden = true; }
  }).catch(() => { $('#world').hidden = true; });
} else { const w = $('#world'); if (w) w.hidden = true; }

// read-only hooks used by the automated checks
window.__chx = { hero: () => hero?.state, world: () => world?.fade, journeyActive: () => journeyActive };

/* ------------------------------------------------------------------ live map: loads near the footer, opens full screen */
{
  const mapEl = $('#map'), box = $('#mapbox');
  const load = (f) => { if (f && !f.src && f.dataset.src) f.src = f.dataset.src; };
  if (mapEl) {
    whenNear(mapEl, () => load($('.map__frame', mapEl)), '150% 0px');
    // the custom cursor can't follow inside the map, so hide it there instead of letting it freeze
    const cur = $('.cursor');
    mapEl.addEventListener('mouseenter', () => cur?.classList.add('is-hidden'));
    mapEl.addEventListener('mouseleave', () => cur?.classList.remove('is-hidden'));
  }
  if (box) {
    const open = () => {
      load($('.mapbox__frame', box));
      if (typeof box.showModal === 'function') box.showModal(); else box.setAttribute('open', '');
      lenis?.stop(); sound.whoosh?.();
    };
    const close = () => { if (box.open) box.close(); };
    box.addEventListener('close', () => { lenis?.start(); $('#map-expand')?.focus({ preventScroll: true }); });
    $('#map-expand')?.addEventListener('click', open);
    $('#mapbox-close')?.addEventListener('click', close);
    box.addEventListener('mouseenter', () => $('.cursor')?.classList.add('is-hidden'));
    box.addEventListener('mouseleave', () => $('.cursor')?.classList.remove('is-hidden'));
  }
}

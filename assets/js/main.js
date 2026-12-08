// Chocorox: page behaviour (DOM manipulation + event listeners) and motion.
import { PHOTOS, LABELS, GALLERY } from './photos.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const map = (v, a, b) => clamp01((v - a) / (b - a));

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const isMobile = window.matchMedia('(max-width: 760px)').matches || !finePointer;
const WA_NUMBER = '919987749235';
const img = (f, small) => `assets/img/${f}${small ? '-s' : ''}.webp`;

document.documentElement.classList.remove('no-js');
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
const hasGsap = !!(gsap && ScrollTrigger);
if (hasGsap) gsap.registerPlugin(ScrollTrigger);

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch { return false; }
}
const canGL = webglOK();
if (!canGL) document.documentElement.classList.add('no-webgl');

/* ------------------------------------------------------------------ smooth scroll */
let lenis = null;
if (!reduced && window.Lenis && hasGsap) {
  lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1, touchMultiplier: 1.4, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
function scrollToTarget(target, opts = {}) {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: opts.offset ?? 0, duration: opts.duration ?? 1.4, immediate: !!opts.immediate });
  else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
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
  // the story section sits under the hero's pinned stage; jump to where the chocolate has filled the screen
  scrollToTarget(id === '#top' ? document.body : el, { offset: id === '#top' ? 0 : -10 });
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
    progress(85);
  } catch (err) {
    console.warn('3D hero unavailable, showing the flat logo instead.', err);
    document.documentElement.classList.add('no-webgl');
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

/* ------------------------------------------------------------------ hero scroll: the dip */
let heroActive = true, galleryActive = false;
if (hasGsap) {
  const heroEl = $('.hero');
  ScrollTrigger.create({
    trigger: heroEl, start: 'top top', end: 'bottom bottom', scrub: true,
    onUpdate(self) {
      const p = self.progress;
      if (hero) {
        hero.state.dip = map(p, 0.04, 0.46);
        hero.state.lift = map(p, 0.0, 0.6);
        hero.state.flood = -0.2 + map(p, 0.38, 0.8) * 1.45;
      }
    },
  });
  ScrollTrigger.create({
    trigger: heroEl, start: 'top bottom', end: 'bottom top',
    onToggle: (self) => { heroActive = self.isActive; if (!hero) return; self.isActive ? hero.start() : hero.stop(); },
  });
  ScrollTrigger.create({
    trigger: heroEl, start: 'top top', end: 'bottom bottom',
    toggleClass: { targets: '#nav', className: 'in-hero' },
  });
  $('#nav').classList.add('in-hero');
  if (!reduced) {
    gsap.timeline({ scrollTrigger: { trigger: heroEl, start: 'top top', end: '18% top', scrub: true } })
      .to('.hero__meta, .hero__scroll', { y: -40, opacity: 0, stagger: 0.05, ease: 'none' }, 0)
      .to('.hero__stripes', { yPercent: -30, rotate: -6, ease: 'none' }, 0);
    // without WebGL, still pour the chocolate: tint the hero as it scrolls out
    if (!canGL) gsap.to('.hero__sticky', { backgroundColor: '#33202a', ease: 'none', scrollTrigger: { trigger: heroEl, start: '40% top', end: 'bottom bottom', scrub: true } });
  }
}

/* ------------------------------------------------------------------ dipped headings */
$$('[data-dip]').forEach((el) => {
  const inner = document.createElement('span');
  inner.className = 'dip__in';
  while (el.firstChild) inner.appendChild(el.firstChild);
  el.appendChild(inner);
  if (!reduced && hasGsap) {
    el.classList.add('is-dry');
    ScrollTrigger.create({ trigger: el, start: 'top 82%', once: true, onEnter: () => el.classList.remove('is-dry') });
  }
});

/* ------------------------------------------------------------------ story: words light up as you read */
const statement = $('[data-scrub-words]');
if (statement) {
  const words = statement.textContent.trim().split(/\s+/);
  statement.innerHTML = words.map((w) => `<span class="w">${w}</span>`).join(' ');
  const spans = $$('.w', statement);
  if (reduced || !hasGsap) spans.forEach((s) => s.classList.add('on'));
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

/* ------------------------------------------------------------------ bakes: list, hover photo, drawer */
const bakes = $$('.bake');
const float = $('.bakes__float');
const floatInner = $('.bakes__float-inner');
const floatImgs = {};
bakes.forEach((li) => {
  const cat = li.dataset.cat;
  const first = PHOTOS[cat]?.[0];
  if (!first) return;
  // phones: a small photo in each row instead of the floating one
  const t = document.createElement('img');
  t.className = 'bake__thumb'; t.alt = ''; t.loading = 'lazy'; t.src = img(first.f, true);
  li.querySelector('.bake__row').appendChild(t);
  if (finePointer && float) {
    const im = new Image(); im.alt = ''; im.decoding = 'async'; im.src = img(first.f, true);
    floatInner.appendChild(im); floatImgs[cat] = im;
  }
});
if (finePointer && float && hasGsap && !reduced) {
  const pos = { x: innerWidth / 2, y: innerHeight / 2 }, cur = { x: pos.x, y: pos.y };
  let visible = false, rot = 0;
  window.addEventListener('pointermove', (e) => { pos.x = e.clientX; pos.y = e.clientY; }, { passive: true });
  gsap.ticker.add(() => {
    const dx = pos.x - cur.x;
    cur.x += dx * 0.14; cur.y += (pos.y - cur.y) * 0.14;
    rot += (gsap.utils.clamp(-14, 14, dx * 0.12) - rot) * 0.12;
    float.style.transform = `translate3d(${cur.x + 28}px, ${cur.y - float.offsetHeight / 2}px, 0) rotate(${rot}deg)`;
  });
  const list = $('#bakes-list');
  bakes.forEach((li) => {
    li.querySelector('.bake__row').addEventListener('pointerenter', () => {
      Object.entries(floatImgs).forEach(([k, im]) => im.classList.toggle('is-on', k === li.dataset.cat));
      if (!visible) { visible = true; gsap.to(float, { opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out', overwrite: true }); }
    });
  });
  list.addEventListener('pointerleave', () => { visible = false; gsap.to(float, { opacity: 0, scale: 0.85, duration: 0.4, ease: 'power2.out', overwrite: true }); });
}

const drawer = $('#drawer');
const ITEM_FOR = { theme: 'Theme / birthday cake', classic: 'Flavour cake', chocolate: 'Chocolate cake', floral: 'Anniversary / wedding cake', tea: 'Tea-time cakes', cookies: 'Cookies / nankhatai', brownies: 'Brownies', cupcakes: 'Cupcakes / cake pops / bouquet', granola: 'Granola / granola bars', hampers: 'Hamper / gifting' };
let drawerCat = null, lastFocus = null;
function openDialog(d) {
  lastFocus = document.activeElement;
  d.showModal();
  lenis?.stop();
  document.documentElement.style.overflow = 'hidden';
}
function closeDialog(d) {
  if (!d.open) return;
  d.close();
}
$$('dialog').forEach((d) => {
  d.addEventListener('close', () => { lenis?.start(); document.documentElement.style.overflow = ''; lastFocus?.focus?.({ preventScroll: true }); });
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) closeDialog(d); });
});
bakes.forEach((li) => {
  li.querySelector('.bake__row').addEventListener('click', () => {
    const cat = li.dataset.cat; drawerCat = cat;
    $('#drawer-title').textContent = li.querySelector('.bake__name').textContent;
    $('#drawer-text').innerHTML = li.querySelector('.bake__detail').innerHTML;
    const media = $('#drawer-media');
    media.innerHTML = '';
    (PHOTOS[cat] || []).slice(0, 5).forEach((p, i) => {
      const im = new Image();
      im.src = img(p.f, i > 0); im.alt = `${LABELS[cat] || 'A bake'} by Chocorox`; im.width = p.w; im.height = p.h;
      im.decoding = 'async';
      media.appendChild(im);
    });
    openDialog(drawer);
    $('.drawer__panel', drawer).scrollTop = 0;
  });
});
$('#drawer-ask').addEventListener('click', (e) => {
  e.preventDefault();
  closeDialog(drawer);
  const sel = $('#f-item');
  if (drawerCat && ITEM_FOR[drawerCat]) { sel.value = ITEM_FOR[drawerCat]; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  setTimeout(() => {
    scrollToTarget('#order', { offset: -20 });
    setTimeout(() => $('#f-name').focus({ preventScroll: true }), lenis ? 1300 : 400);
  }, 60);
});

/* ------------------------------------------------------------------ meetu */
if (hasGsap && !reduced) {
  gsap.fromTo('.meetu__mask', { clipPath: 'circle(8% at 50% 50%)' }, {
    clipPath: 'circle(50% at 50% 50%)', ease: 'none',
    scrollTrigger: { trigger: '.meetu', start: 'top 85%', end: 'top 25%', scrub: true },
  });
  gsap.fromTo('.meetu__mask img', { scale: 1.35, yPercent: -6 }, { scale: 1, yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.meetu', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.from('.meetu__photo figcaption', { x: -30, opacity: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: '.meetu__photo', start: 'top 60%', once: true } });
}

/* ------------------------------------------------------------------ gallery */
const lightbox = $('#lightbox');
const galleryPhotos = GALLERY.map((f) => {
  const cat = f.split('-')[0];
  const p = (PHOTOS[cat] || []).find((x) => x.f === f);
  return { f, cat, w: p?.w || 1000, h: p?.h || 1250, small: img(f, true), large: img(f, false) };
});
function openPhoto(i) {
  const p = galleryPhotos[i]; if (!p) return;
  const li = $('#lightbox-img');
  li.src = p.large; li.alt = `${LABELS[p.cat] || 'A bake'} by Chocorox`;
  openDialog(lightbox);
}
// always build the plain list (used without WebGL, and readable by screen readers)
$('#gallery-list').innerHTML = galleryPhotos.map((p, i) => `<li><button type="button" data-photo="${i}" aria-label="Open photo ${i + 1}" style="all:unset;cursor:pointer;display:block"><img src="${p.small}" alt="${LABELS[p.cat] || 'A bake'} by Chocorox" loading="lazy" width="560" height="700"></button></li>`).join('');
$('#gallery-list').addEventListener('click', (e) => { const b = e.target.closest('[data-photo]'); if (b) openPhoto(+b.dataset.photo); });
let gallery = null;
if (canGL) {
  import('./gallery.js').then(({ createGallery }) => {
    try {
      gallery = createGallery({ canvas: $('#gallery-gl'), stage: $('.gallery__stage'), photos: galleryPhotos, onOpen: openPhoto, isMobile, reducedMotion: reduced });
      if (hasGsap) {
        ScrollTrigger.create({ trigger: '.gallery', start: 'top bottom', end: 'bottom top', onToggle: (s) => { galleryActive = s.isActive; s.isActive ? gallery.start() : gallery.stop(); } });
        if (ScrollTrigger.isInViewport($('.gallery'))) { galleryActive = true; gallery.start(); }
      } else gallery.start();
      lenis?.on('scroll', ({ velocity }) => gallery?.addScroll(velocity));
    } catch (err) {
      console.warn('3D gallery unavailable', err);
      document.documentElement.classList.add('no-webgl');
    }
  });
}

/* ------------------------------------------------------------------ reviews: a deck you can flick */
const deck = $('#deck');
const cards = $$('.card-review', deck);
let order = cards.map((_, i) => i);
const deckIndex = $('#deck-index');
$('#deck-total').textContent = String(cards.length);
function layoutDeck(animate = true) {
  order.forEach((ci, depth) => {
    const c = cards[ci];
    const v = Math.min(depth, 3);
    const props = { x: 0, y: v * 14, rotate: depth === 0 ? 0 : (ci % 2 ? 1 : -1) * (2 + v * 1.4), scale: 1 - v * 0.04, zIndex: cards.length - depth, opacity: depth > 3 ? 0 : 1 };
    c.setAttribute('aria-hidden', depth === 0 ? 'false' : 'true');
    if (hasGsap) gsap.to(c, { ...props, duration: animate && !reduced ? 0.6 : 0, ease: 'power3.out' });
    else Object.assign(c.style, { zIndex: props.zIndex, transform: `translateY(${props.y}px) rotate(${props.rotate}deg) scale(${props.scale})`, opacity: props.opacity });
  });
  deckIndex.textContent = String(order[0] + 1);
}
function deckNext(dir = 1) {
  const top = cards[order[0]];
  const finish = () => { order.push(order.shift()); layoutDeck(); };
  if (hasGsap && !reduced) gsap.to(top, { x: dir * 520, rotate: dir * 18, opacity: 0, duration: 0.45, ease: 'power2.in', onComplete: () => { gsap.set(top, { x: 0, opacity: 1 }); finish(); } });
  else finish();
}
function deckPrev() { order.unshift(order.pop()); layoutDeck(); }
deck.classList.add('is-ready');
layoutDeck(false);
deck.addEventListener('click', (e) => {
  const b = e.target.closest('[data-deck]');
  if (!b) return;
  b.dataset.deck === 'next' ? deckNext(1) : deckPrev();
});
// drag / flick the top card
let drag = null;
cards.forEach((c) => {
  c.addEventListener('pointerdown', (e) => {
    if (c !== cards[order[0]]) return;
    drag = { c, x0: e.clientX, y0: e.clientY, dx: 0, t: performance.now() };
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', (e) => {
    if (!drag || drag.c !== c) return;
    drag.dx = e.clientX - drag.x0;
    if (hasGsap) gsap.set(c, { x: drag.dx, rotate: drag.dx * 0.05 });
  });
  const up = () => {
    if (!drag || drag.c !== c) return;
    const v = Math.abs(drag.dx) / Math.max(performance.now() - drag.t, 1);
    if (Math.abs(drag.dx) > 110 || (v > 0.6 && Math.abs(drag.dx) > 30)) deckNext(Math.sign(drag.dx) || 1);
    else if (hasGsap) gsap.to(c, { x: 0, rotate: 0, duration: 0.5, ease: 'elastic.out(1, 0.6)' });
    drag = null;
  };
  c.addEventListener('pointerup', up);
  c.addEventListener('pointercancel', up);
});
deck.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') deckNext(1); if (e.key === 'ArrowLeft') deckPrev(); });
if (hasGsap && !reduced) {
  gsap.from('.reviews__stars i', { scale: 0, rotate: -90, stagger: 0.09, duration: 0.7, ease: 'back.out(2.2)', scrollTrigger: { trigger: '.reviews__stars', start: 'top 85%', once: true } });
  gsap.from('.deck__cards', { y: 80, rotate: 6, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: deck, start: 'top 80%', once: true } });
}

/* ------------------------------------------------------------------ how: ring icons draw in */
if (hasGsap && !reduced) {
  $$('.step__icon path').forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L; });
  ScrollTrigger.batch('.step', {
    start: 'top 85%', once: true,
    onEnter: (els) => {
      gsap.from(els, { y: 60, opacity: 0, stagger: 0.12, duration: 0.9, ease: 'power3.out' });
      els.forEach((el, i) => gsap.to($('path', el), { strokeDashoffset: 0, duration: 1.2, delay: 0.2 + i * 0.12, ease: 'power2.inOut' }));
    },
  });
  gsap.from('.care__tips li', { y: 24, opacity: 0, stagger: 0.07, duration: 0.7, ease: 'power3.out', scrollTrigger: { trigger: '.care__tips', start: 'top 80%', once: true } });
  gsap.from('.care__card', { rotate: -2.5, y: 80, duration: 1.2, ease: 'power3.out', scrollTrigger: { trigger: '.care', start: 'top 85%', once: true } });
  gsap.from('.footer__card', { yPercent: 18, scale: 0.94, ease: 'none', scrollTrigger: { trigger: '.footer__card', start: 'top bottom', end: 'bottom bottom', scrub: true } });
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
function validate() {
  let first = null;
  const fail = (n, m) => { setError(n, m); first = first || F(n); };
  if (F('name').value.trim().length < 2) fail('name', 'Please add your name so Meetu knows who it’s for.'); else setError('name');
  if (!F('product').value) fail('product', 'Choose what you’d like to order.'); else setError('product');
  if (!F('date').value) fail('date', 'Pick the date you need it.');
  else if (F('date').value < iso(new Date())) fail('date', 'That date has already passed. Pick today or later.');
  else setError('date');
  const ppl = F('people').value;
  if (ppl && (+ppl < 1 || +ppl > 500)) fail('people', 'Enter a number between 1 and 500.'); else setError('people');
  return first;
}
form.addEventListener('input', (e) => {
  renderPreview();
  if (e.target.closest('.field')?.classList.contains('is-invalid')) validate();
});
form.addEventListener('change', () => { syncDelivery(); renderPreview(); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const bad = validate();
  const status = $('#form-status');
  if (bad) { bad.focus(); status.textContent = 'A couple of things need filling in first.'; return; }
  const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(buildMessage())}`;
  const win = window.open(url, '_blank', 'noopener');
  status.innerHTML = `Opening WhatsApp… If nothing happened, <a href="${url}" target="_blank" rel="noopener">tap here to open it</a>.`;
  if (!win) setTimeout(() => { location.href = url; }, 300);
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
if (finePointer && !reduced && hasGsap) {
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
    const el = e.target.closest?.('[data-cursor], a, button, label.choice, .gallery__gl, .hero__gl, .card-review');
    let t = '';
    if (el) {
      if (el.dataset.cursor) t = el.dataset.cursor;
      else if (el.classList.contains('gallery__gl')) t = el.dataset.hover ? 'Open' : 'Drag';
      else if (el.classList.contains('hero__gl')) t = el.style.cursor === 'pointer' ? 'Poke' : '';
      else if (el.classList.contains('card-review')) t = 'Flick';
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
  if (document.hidden) { hero?.stop(); gallery?.stop(); return; }
  // back on the tab: resume whichever 3D scene is on screen
  if (hero && (heroActive || !hasGsap)) hero.start();
  if (gallery && (galleryActive || !hasGsap)) gallery.start();
});
window.addEventListener('load', () => ScrollTrigger?.refresh());

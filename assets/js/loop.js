// One heartbeat for the whole site.
// Every scene runs inside the same frame, in a fixed order, right after smooth scroll and
// the scroll animations have updated, so nothing ever lags a frame behind the page.
// It also watches the frame rate and quietly lowers or raises 3D resolution to keep it smooth.
const subs = [];
let started = false;

function tick(time, dtMs) {
  govern(dtMs);
  for (let i = 0; i < subs.length; i++) subs[i].fn(time, dtMs);
}

function ensure() {
  if (started) return; started = true;
  const g = window.gsap;
  if (g && g.ticker) g.ticker.add(tick);
  else {
    let last = performance.now();
    const raf = (now) => { requestAnimationFrame(raf); const d = now - last; last = now; tick(now / 1000, d); };
    requestAnimationFrame(raf);
  }
}

/** Run fn every frame (lower order runs first). Returns a function that stops it. */
export function addLoop(fn, order = 0) {
  ensure();
  const s = { fn, order };
  subs.push(s); subs.sort((a, b) => a.order - b.order);
  return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); };
}

// ---------- adaptive resolution ----------
const renderers = new Set();
let scale = 1, ema = 16.7, frames = 0, warm = 0;
const MIN = 0.55;
/** Let the governor adjust this renderer's pixel ratio. base = the ideal pixel ratio. */
export function governRenderer(renderer, base) {
  const r = { renderer, base };
  renderers.add(r);
  apply(r);
  return () => renderers.delete(r);
}
function apply(r) {
  const pr = Math.max(0.75, r.base * scale);
  if (Math.abs(r.renderer.getPixelRatio() - pr) < 0.01) return;
  const c = r.renderer.domElement;
  r.renderer.setPixelRatio(pr);
  r.renderer.setSize(c.clientWidth || 1, c.clientHeight || 1, false);
}
function govern(dtMs) {
  // ignore the first few seconds (shaders compiling) and stalls from hidden tabs
  if (warm < 150) { warm++; return; }
  if (dtMs > 100 || dtMs <= 0) return;
  ema += (dtMs - ema) * 0.06;
  if (++frames < 40) return;
  frames = 0;
  let next = scale;
  if (ema > 21) next = Math.max(MIN, scale * 0.86);        // under ~48 fps: step down
  else if (ema < 17.6 && scale < 1) next = Math.min(1, scale * 1.07); // steady 57+ fps: step back up
  if (next !== scale) { scale = next; renderers.forEach(apply); }
}
export const quality = () => scale;

// Chocorox sound design: tiny sounds made in the browser (no audio files).
// Off until the visitor turns it on; the choice is remembered on their device.
let ctx = null, master = null, on = false, lastTick = 0;

function ensure() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  // a gentle compressor keeps everything soft and even
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  return true;
}
const now = () => ctx.currentTime;
function env(g, t, a, d, peak) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function noiseBuffer(sec = 0.4) {
  const len = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
let nb = null;

const S = {
  get enabled() { return on; },
  // a soft, wooden "tock" for hovers
  tick() {
    if (!on) return;
    const t = now(); if (t - lastTick < 0.06) return; lastTick = t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.05);
    env(g, t, 0.003, 0.06, 0.07); o.connect(g).connect(master); o.start(t); o.stop(t + 0.1);
  },
  // a round "pop" (poking a letter, finishing a step)
  pop(pitch = 1) {
    if (!on) return;
    const t = now();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(520 * pitch, t); o.frequency.exponentialRampToValueAtTime(160 * pitch, t + 0.16);
    env(g, t, 0.004, 0.2, 0.32); o.connect(g).connect(master); o.start(t); o.stop(t + 0.25);
  },
  // crumbs: a burst of tiny filtered clicks
  crunch(amount = 1) {
    if (!on) return;
    nb = nb || noiseBuffer(0.6);
    const t = now();
    const n = Math.round(10 + 14 * amount);
    for (let i = 0; i < n; i++) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = nb; f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 4200; f.Q.value = 6;
      const st = t + Math.random() * 0.35 * amount;
      env(g, st, 0.002, 0.03 + Math.random() * 0.04, 0.16 + Math.random() * 0.16);
      s.connect(f).connect(g).connect(master); s.start(st, Math.random() * 0.4, 0.09); s.stop(st + 0.1);
    }
  },
  // a velvety whoosh (chapter jumps, the flood)
  whoosh(len = 0.7) {
    if (!on) return;
    nb = nb || noiseBuffer(0.6);
    const t = now();
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = nb; s.loop = true; f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + len * 0.45); f.frequency.exponentialRampToValueAtTime(260, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + len * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + len + 0.05);
  },
  // a drop of melted chocolate landing (the seams between chapters)
  drip() {
    if (!on) return;
    const t = now();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(1250, t + 0.045);
    env(g, t, 0.003, 0.09, 0.16); o.connect(g).connect(master); o.start(t); o.stop(t + 0.14);
  },
  // crumbs regrouping into a new shape: a faint sparkle
  shimmer() {
    if (!on) return;
    const t = now();
    for (let i = 0; i < 7; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const st = t + i * 0.045 + Math.random() * 0.03;
      o.type = 'sine'; o.frequency.value = 2200 + Math.random() * 2600;
      env(g, st, 0.002, 0.07, 0.035); o.connect(g).connect(master); o.start(st); o.stop(st + 0.1);
    }
  },
  // a small two-note chime (the smiley completes, an order is sent)
  chime() {
    if (!on) return;
    const t = now();
    [784, 1175].forEach((fq, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = fq;
      env(g, t + i * 0.09, 0.006, 0.55, 0.13); o.connect(g).connect(master); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.7);
    });
  },
  setOn(v) {
    if (v && !ensure()) return false;
    on = !!v;
    if (on && ctx.state === 'suspended') ctx.resume();
    try { localStorage.setItem('chx-sound', on ? '1' : '0'); } catch { /* storage blocked: fine */ }
    if (on) S.pop(1.2);
    return on;
  },
  wanted() { try { return localStorage.getItem('chx-sound') === '1'; } catch { return false; } },
};
window.chxSound = S;
export default S;

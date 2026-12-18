import { addLoop } from './loop.js';
// "Stir the chocolate": a small real-time fluid simulation (WebGL2, stable fluids).
// Moving the mouse or a finger over the section swirls chocolate, magenta and milk.
export function createFluid({ canvas, area, isMobile = false }) {
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl) throw new Error('no webgl2');
  // phones can take the graphics away under memory pressure: show the moving-chocolate fallback instead of a blank box
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); document.documentElement.classList.add('no-fluid'); });
  // rendering into half-float textures needs one of these; iPhones and Android phones expose one or the other
  const hasFloat = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  if (!hasFloat) throw new Error('no float render targets');
  // check which half-float formats can actually be drawn into on this device, and fall back to RGBA where needed
  const renderable = (ifmt, fmt) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, 4, 4, 0, fmt, gl.HALF_FLOAT, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.deleteFramebuffer(f); gl.deleteTexture(t); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok;
  };
  const FMT = {
    rgba: [gl.RGBA16F, gl.RGBA],
    rg: renderable(gl.RG16F, gl.RG) ? [gl.RG16F, gl.RG] : [gl.RGBA16F, gl.RGBA],
    r: renderable(gl.R16F, gl.RED) ? [gl.R16F, gl.RED] : [gl.RGBA16F, gl.RGBA],
  };
  if (!renderable(gl.RGBA16F, gl.RGBA)) throw new Error('half-float targets not renderable');

  const SIM = isMobile ? 96 : 128, DYE = isMobile ? 512 : 1024;
  const CFG = { velDiss: 0.985, dyeDiss: 0.975, pressureIters: 18, curl: 22, radius: isMobile ? 0.5 : 0.28, force: 5200 };

  // ---------- shaders ----------
  const vs = `#version 300 es
    precision highp float;
    in vec2 aPos; uniform vec2 texel;
    out vec2 vUv, vL, vR, vT, vB;
    void main(){ vUv = aPos * .5 + .5; vL = vUv - vec2(texel.x,0.); vR = vUv + vec2(texel.x,0.); vT = vUv + vec2(0.,texel.y); vB = vUv - vec2(0.,texel.y); gl_Position = vec4(aPos,0.,1.); }`;
  const F = (body) => `#version 300 es
    precision highp float; precision highp sampler2D;
    in vec2 vUv, vL, vR, vT, vB; out vec4 o;
    ${body}`;
  const progs = {
    splat: F(`uniform sampler2D uTarget; uniform float aspect, radius; uniform vec3 color; uniform vec2 point;
      void main(){ vec2 p = vUv - point; p.x *= aspect; vec3 s = exp(-dot(p,p)/radius) * color; o = vec4(texture(uTarget, vUv).xyz + s, 1.); }`),
    advect: F(`uniform sampler2D uVel, uSrc; uniform vec2 texel; uniform float dt, diss;
      void main(){ vec2 c = vUv - dt * texture(uVel, vUv).xy * texel; o = diss * texture(uSrc, c); o.a = 1.; }`),
    divergence: F(`uniform sampler2D uVel;
      void main(){ float L = texture(uVel,vL).x, R = texture(uVel,vR).x, T = texture(uVel,vT).y, B = texture(uVel,vB).y;
        vec2 C = texture(uVel,vUv).xy; if(vL.x<0.)L=-C.x; if(vR.x>1.)R=-C.x; if(vT.y>1.)T=-C.y; if(vB.y<0.)B=-C.y;
        o = vec4(.5*(R-L+T-B),0.,0.,1.); }`),
    curl: F(`uniform sampler2D uVel;
      void main(){ float L = texture(uVel,vL).y, R = texture(uVel,vR).y, T = texture(uVel,vT).x, B = texture(uVel,vB).x; o = vec4(.5*(R-L-T+B),0.,0.,1.); }`),
    vorticity: F(`uniform sampler2D uVel, uCurl; uniform float curl, dt;
      void main(){ float L = texture(uCurl,vL).x, R = texture(uCurl,vR).x, T = texture(uCurl,vT).x, B = texture(uCurl,vB).x, C = texture(uCurl,vUv).x;
        vec2 f = .5*vec2(abs(T)-abs(B), abs(R)-abs(L)); f /= length(f)+1e-4; f *= curl*C; f.y *= -1.;
        vec2 v = texture(uVel,vUv).xy + f*dt; o = vec4(clamp(v,-1000.,1000.),0.,1.); }`),
    pressure: F(`uniform sampler2D uP, uDiv;
      void main(){ float L = texture(uP,vL).x, R = texture(uP,vR).x, T = texture(uP,vT).x, B = texture(uP,vB).x; o = vec4((L+R+B+T-texture(uDiv,vUv).x)*.25,0.,0.,1.); }`),
    gradient: F(`uniform sampler2D uP, uVel;
      void main(){ float L = texture(uP,vL).x, R = texture(uP,vR).x, T = texture(uP,vT).x, B = texture(uP,vB).x; vec2 v = texture(uVel,vUv).xy - vec2(R-L,T-B); o = vec4(v,0.,1.); }`),
    scale: F(`uniform sampler2D uT; uniform float k; void main(){ o = k * texture(uT, vUv); }`),
    display: F(`uniform sampler2D uDye; uniform vec3 bg;
      void main(){ vec3 d = texture(uDye, vUv).rgb;
        // a soft sheen where the dye is thick, like the surface of melted chocolate
        float l = length(d); vec3 c = bg + d;
        float sh = texture(uDye, vUv + vec2(.002)).r - texture(uDye, vUv - vec2(.002)).r;
        c += sh * .35;
        o = vec4(c, 1.); }`),
  };
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const V = compile(gl.VERTEX_SHADER, vs);
  const P = {};
  for (const [k, src] of Object.entries(progs)) {
    const p = gl.createProgram(); gl.attachShader(p, V); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, src)); gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    P[k] = { p, u };
  }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // ---------- render targets ----------
  function fbo(w, h, ifmt, fmt) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, gl.HALF_FLOAT, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h, tx: [1 / w, 1 / h] };
  }
  const dbl = (w, h, i, f) => { let a = fbo(w, h, i, f), b = fbo(w, h, i, f); return { get r() { return a; }, get w() { return b; }, swap() { [a, b] = [b, a]; }, all: () => [a, b] }; };
  // free the old buffers when the section is resized, so memory never piles up (phones have little to spare)
  const free = (...xs) => xs.forEach((x) => { if (!x) return; (x.all ? x.all() : [x]).forEach((o) => { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }); });
  let vel, dye, prs, div, crl, aspect = 1;
  function size() {
    const r = area.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(2, Math.round(r.width * dpr)); canvas.height = Math.max(2, Math.round(r.height * dpr));
    aspect = canvas.width / canvas.height;
    const res = (n) => aspect > 1 ? [Math.round(n * aspect), n] : [n, Math.round(n / aspect)];
    const [sw, sh] = res(SIM), [dw, dh] = res(DYE);
    free(vel, dye, prs, div, crl);
    vel = dbl(sw, sh, ...FMT.rg); dye = dbl(dw, dh, ...FMT.rgba); prs = dbl(sw, sh, ...FMT.r);
    div = fbo(sw, sh, ...FMT.r); crl = fbo(sw, sh, ...FMT.r);
  }
  size();
  let resizeT = 0;
  let lastW = 0, lastH = 0;
  new ResizeObserver(() => {
    const r = area.getBoundingClientRect();
    if (Math.abs(r.width - lastW) < 2 && Math.abs(r.height - lastH) < 40) return;
    lastW = r.width; lastH = r.height;
    clearTimeout(resizeT); resizeT = setTimeout(size, 150);
  }).observe(area);

  const use = (k) => { gl.useProgram(P[k].p); return P[k].u; };
  const tex = (u, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  const blit = (target) => {
    if (target) { gl.viewport(0, 0, target.w, target.h); gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); }
    else { gl.viewport(0, 0, canvas.width, canvas.height); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // ---------- splats ----------
  const palette = [[0.8, 0.35, 0.57], [0.33, 0.2, 0.25], [0.97, 0.93, 0.95], [0.79, 0.75, 0.27], [0.55, 0.3, 0.2]];
  function splat(x, y, dx, dy, col) {
    let u = use('splat');
    gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]);
    tex(u.uTarget, 0, vel.r.t); gl.uniform1f(u.aspect, aspect); gl.uniform2f(u.point, x, y);
    gl.uniform3f(u.color, dx, dy, 0); gl.uniform1f(u.radius, CFG.radius / 100); blit(vel.w); vel.swap();
    u = use('splat');
    tex(u.uTarget, 0, dye.r.t); gl.uniform3f(u.color, col[0], col[1], col[2]); gl.uniform1f(u.radius, CFG.radius / 100); blit(dye.w); dye.swap();
  }
  let ci = 0;
  const pick = (k = 0.16) => { ci = (ci + 1) % palette.length; return palette[ci].map((c) => c * k); };
  const ptr = { x: 0, y: 0, px: 0, py: 0, moved: false, down: false };
  const toUv = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]; };
  area.addEventListener('pointermove', (e) => {
    const [x, y] = toUv(e);
    if (!ptr.init) { ptr.px = x; ptr.py = y; ptr.init = true; }
    ptr.x = x; ptr.y = y; ptr.moved = true;
  }, { passive: true });
  area.addEventListener('pointerleave', () => { ptr.init = false; });

  // ---------- step ----------
  let last = performance.now(), running = false, idle = 0, unloop = null;
  function step(dt) {
    gl.disable(gl.BLEND);
    let u = use('curl'); gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]); tex(u.uVel, 0, vel.r.t); blit(crl);
    u = use('vorticity'); gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]); tex(u.uVel, 0, vel.r.t); tex(u.uCurl, 1, crl.t); gl.uniform1f(u.curl, CFG.curl); gl.uniform1f(u.dt, dt); blit(vel.w); vel.swap();
    u = use('divergence'); gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]); tex(u.uVel, 0, vel.r.t); blit(div);
    u = use('scale'); gl.uniform2f(u.texel, prs.r.tx[0], prs.r.tx[1]); tex(u.uT, 0, prs.r.t); gl.uniform1f(u.k, 0.8); blit(prs.w); prs.swap();
    u = use('pressure'); gl.uniform2f(u.texel, prs.r.tx[0], prs.r.tx[1]); tex(u.uDiv, 1, div.t);
    for (let i = 0; i < CFG.pressureIters; i++) { tex(u.uP, 0, prs.r.t); blit(prs.w); prs.swap(); }
    u = use('gradient'); gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]); tex(u.uP, 0, prs.r.t); tex(u.uVel, 1, vel.r.t); blit(vel.w); vel.swap();
    u = use('advect'); gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]); tex(u.uVel, 0, vel.r.t); tex(u.uSrc, 0, vel.r.t); gl.uniform1f(u.dt, dt); gl.uniform1f(u.diss, CFG.velDiss); blit(vel.w); vel.swap();
    u = use('advect'); gl.uniform2f(u.texel, vel.r.tx[0], vel.r.tx[1]); tex(u.uVel, 0, vel.r.t); tex(u.uSrc, 1, dye.r.t); gl.uniform1f(u.diss, CFG.dyeDiss); blit(dye.w); dye.swap();
  }
  function render() {
    const u = use('display'); gl.uniform2f(u.texel, 1 / canvas.width, 1 / canvas.height);
    tex(u.uDye, 0, dye.r.t); gl.uniform3f(u.bg, 0.2, 0.125, 0.165); blit(null);
  }
  function frame() {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
    if (ptr.moved && ptr.init) {
      const dx = (ptr.x - ptr.px) * CFG.force * (aspect > 1 ? aspect : 1), dy = (ptr.y - ptr.py) * CFG.force;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) splat(ptr.x, ptr.y, dx, dy, pick());
      ptr.px = ptr.x; ptr.py = ptr.y; ptr.moved = false; idle = 0;
    } else {
      // when nobody stirs, the chocolate keeps slowly folding on its own
      idle += dt;
      if (idle > 2.2) { idle = 0; const a = Math.random() * Math.PI * 2; splat(0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.6, Math.cos(a) * 260, Math.sin(a) * 260, pick(0.1)); }
    }
    step(dt);
    render();
  }
  // a few opening swirls so it never starts blank
  for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; splat(Math.random(), Math.random(), Math.cos(a) * 400, Math.sin(a) * 400, pick(0.14)); }
  return {
    start() { if (running) return; running = true; last = performance.now(); unloop = addLoop(frame, 5); },
    stop() { running = false; unloop?.(); unloop = null; },
  };
}

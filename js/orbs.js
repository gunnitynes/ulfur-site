/* ════════════════════════════════════════════════════════════════════
   ORBS — the navigation is made of lenses.
   Each page is a small glass sphere holding its own picture, folded
   into its own number of mirrors. No words until you come close: then
   the lens swells and says what it is.
   · home:  the lenses orbit the floating harp like magnets around a
            core; the cursor pulls them, they push each other apart.
   · pages: they dock in a column on the left (a row on a phone).
   · enter: the lens you choose swells until it is the whole screen,
            and the page is on the other side of it.
   One WebGL2 canvas over everything, pointer events read from window.
   ════════════════════════════════════════════════════════════════════ */

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const MAX = 6;
const FS = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 u_res; uniform float u_time, u_dpr;
uniform vec4 u_o[${MAX}];      // x, y (px, y up), R (px), hover 0…1
uniform vec4 u_k[${MAX}];      // slices, phase, zoom, alpha
${Array.from({ length: MAX }, (_, i) => `uniform sampler2D u_t${i};`).join(' ')}
const float TAU = 6.2831853;
vec3 kal(sampler2D T, vec2 q, vec4 k, float spin){
  float r = length(q), a = atan(q.y, q.x) + k.y + spin;
  float seg = TAU / (2. * k.x);
  a = mod(a, 2.*seg); a = abs(a - seg);
  vec2 uv = vec2(cos(a), sin(a)) * r * .5 * k.z + vec2(.5 + .12*sin(k.y*.7), .5 + .12*cos(k.y*.5));
  uv = abs(mod(uv + 1., 2.) - 1.);
  return texture(T, vec2(uv.x, 1. - uv.y)).rgb;
}
vec4 orb(sampler2D T, vec4 O, vec4 K){
  vec2 f = gl_FragCoord.xy;
  vec2 p = (f - O.xy) / O.z; float r = length(p);
  float aa = 1.5 * u_dpr / O.z;
  // shadow and halo outside the sphere
  float halo = exp(-max(r - 1., 0.) * 7.) * (1. - smoothstep(1. - aa, 1. + aa, r) * 0.) * .0;
  vec4 outside = vec4(0., 0., 0., .35 * exp(-pow(max(r - .96, 0.) * 3.2, 2.)) * smoothstep(1. - aa, 1. + aa, r));
  outside.rgb += vec3(.75, .88, 1.) * O.w * .5 * exp(-max(r - 1., 0.) * 9.) * smoothstep(1. - aa, 1. + aa, r);
  outside.a += O.w * .35 * exp(-max(r - 1., 0.) * 9.) * smoothstep(1. - aa, 1. + aa, r);
  if (r > 1. + aa) return outside * K.w;
  float z = sqrt(max(1. - r*r, 0.));
  // a glass sphere bends the picture toward its rim (fisheye), and splits colour there
  vec2 q = p / (.42 + .58 * z);
  float spin = u_time * (.05 + O.w * .5);
  float ch = pow(1. - z, 2.) * .09;
  vec3 col = vec3(kal(T, q * (1. + ch), K, spin).r, kal(T, q, K, spin).g, kal(T, q * (1. - ch), K, spin).b);
  col = col * (.92 + .36 * z) + .025;
  vec3 n = normalize(vec3(p, z));
  float spec = pow(max(dot(reflect(vec3(0., 0., -1.), n), normalize(vec3(-.5, .6, .62))), 0.), 28.);
  float fres = pow(1. - z, 3.);
  col += spec * .9 + fres * vec3(.55, .7, .9) * (.35 + .5 * O.w);
  col += vec3(.7, .85, 1.) * smoothstep(1. - aa * 2.5, 1., r) * .35;   // the rim of the glass
  float a = 1. - smoothstep(1. - aa, 1. + aa, r);
  return vec4(col * a, a) * K.w + outside * (1. - a) * K.w;
}
void main(){
  vec4 c = vec4(0.);
  ${Array.from({ length: MAX }, (_, i) => `{ vec4 s = orb(u_t${i}, u_o[${i}], u_k[${i}]); c = s + c * (1. - s.a); }`).join('\n  ')}
  o = c;
}`;

export class Orbs {
  constructor(canvas, { onEnter, onHover } = {}) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
    this.ok = !!this.gl;
    this.items = []; this.mode = 'home'; this.hover = -1; this.portal = null;
    this.onEnter = onEnter; this.onHover = onHover;
    this.mouse = [-1e4, -1e4]; this.touchArmed = -1;
    this.labels = document.createElement('div'); this.labels.className = 'orblabels'; this.labels.setAttribute('aria-hidden', 'true');
    canvas.after(this.labels);
    if (!this.ok) return;
    const gl = this.gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(x)); return x; };
    const P = this.p = gl.createProgram();
    gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P);
    gl.useProgram(P);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.loc = n => gl.getUniformLocation(P, n);
    for (let i = 0; i < MAX; i++) gl.uniform1i(this.loc('u_t' + i), i);
    this.blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 22, 30, 255]));
    addEventListener('pointermove', e => { this.mouse = [e.clientX, e.clientY]; this.ptype = e.pointerType; this._hit(); }, { passive: true });
    addEventListener('pointerdown', e => { this.mouse = [e.clientX, e.clientY]; this.ptype = e.pointerType; this._hit(); }, { passive: true, capture: true });
    document.addEventListener('pointerleave', () => { this.mouse = [-1e4, -1e4]; this._hit(); });
    addEventListener('click', e => this._click(e), { capture: true });
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  /** items: [{ label, blurb, image, slices, slug, here }] */
  set(items) {
    const old = new Map(this.items.map(i => [i.slug, i]));
    this.items = items.slice(0, MAX).map((it, i) => {
      const o = old.get(it.slug) || { x: innerWidth / 2, y: innerHeight / 2, R: 0, h: 0, vx: 0, vy: 0, ph: Math.random() * 7 };
      Object.assign(o, it, { i });
      if (!o.tex) this._load(o);
      return o;
    });
    this.labels.replaceChildren(...this.items.map(o => {
      const l = document.createElement('div'); l.className = 'orblabel';
      l.innerHTML = `<b></b><span></span>`; l.querySelector('b').textContent = o.label; l.querySelector('span').textContent = o.blurb || '';
      o.el = l; return l;
    }));
  }
  setMode(mode) { this.mode = mode; this.labels.dataset.mode = mode; this.canvas.dataset.mode = mode; }

  _load(o) {
    const gl = this.gl, im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      // a square middle crop, small: a lens only needs a few hundred pixels
      const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d'), m = Math.min(im.naturalWidth, im.naturalHeight);
      g.drawImage(im, (im.naturalWidth - m) / 2, (im.naturalHeight - m) / 2, m, m, 0, 0, S, S);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      o.tex = t;
    };
    im.src = o.image;
  }

  _phone() { return innerWidth < 760; }
  /** where each lens wants to be, and how big */
  _targets(t) {
    const W = innerWidth, H = innerHeight, n = this.items.length, m = Math.min(W, H), ph = this._phone();
    if (this.mode === 'home') {
      const cx = W / 2, cy = H / 2;
      return this.items.map((o, i) => {
        const a = t * 0.05 + i * Math.PI * 2 / n + 0.12 * Math.sin(t * 0.09 + i * 1.9);
        const rx = ph ? 0.39 * W : Math.min(0.56 * m, 0.36 * W);
        const ry = ph ? 0.25 * H : 0.37 * m;
        const depth = Math.sin(a);                           // a tilted orbit: near lenses are bigger
        const R = (ph ? 0.095 : 0.074) * m * (0.9 + 0.22 * ((i * 7) % 3) / 2) * (0.8 + 0.25 * depth);
        return [cx + Math.cos(a) * rx, cy + depth * ry, R];
      });
    }
    // docked
    return this.items.map((o, i) => ph
      ? [64 + i * 34, 34, o.here ? 14 : 11]
      : [44, 118 + i * 58, o.here ? 22 : 17]);
  }

  _hit() {
    let best = -1, bd = 1e9;
    this.items.forEach((o, i) => {
      const d = Math.hypot(this.mouse[0] - o.x, this.mouse[1] - o.y);
      if (d < o.R * 1.15 + (this.mode === 'home' ? 6 : 10) && d < bd) { bd = d; best = i; }
    });
    if (best !== this.hover) {
      const prev = this.items[this.hover];
      this.hover = best;
      document.documentElement.classList.toggle('on-orb', best >= 0);
      this.onHover?.(best >= 0 ? this.items[best] : null, prev || null);
    }
  }
  _click(e) {
    if (this.hover < 0 || this.portal) return;
    const o = this.items[this.hover];
    e.preventDefault(); e.stopPropagation();
    // on touch, the first tap opens the lens and says what it is; the second enters
    if (this.ptype !== 'mouse' && this.mode === 'home' && this.touchArmed !== o.i) { this.touchArmed = o.i; return; }
    this.touchArmed = -1;
    if (o.here) return;
    this.enter(o);
  }
  /** swell the lens until it is the screen, then go through */
  enter(o) {
    this.portal = { o, t0: performance.now(), went: false };
  }

  _frame(now) {
    requestAnimationFrame(this._frame);
    if (!this.ok || document.hidden) return;
    const gl = this.gl, c = this.canvas, dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const dt = Math.min(0.05, (now - (this._last || now)) / 1000); this._last = now;
    const t = now / 1000;
    const T = this._targets(t);
    const home = this.mode === 'home';
    if (!this.portal) this._hit();
    this.items.forEach((o, i) => {
      const [tx, ty, tR] = T[i];
      const hov = i === this.hover || i === this.touchArmed;
      o.h += ((hov ? 1 : 0) - o.h) * (1 - Math.exp(-dt * 9));
      // spring toward the orbit, a magnetic pull toward the cursor, and the others pushing away
      let fx = (tx - o.x) * 7, fy = (ty - o.y) * 7;
      if (home) {
        const dx = this.mouse[0] - o.x, dy = this.mouse[1] - o.y, d = Math.hypot(dx, dy) + 1;
        const pull = Math.min(900, 9e6 / (d * d)) * (hov ? 0.2 : 1);
        fx += dx / d * pull; fy += dy / d * pull;
        this.items.forEach((p, j) => {
          if (j === i) return;
          const ex = o.x - p.x, ey = o.y - p.y, e = Math.hypot(ex, ey) + 1, min = (o.R + p.R) * 1.35;
          if (e < min) { fx += ex / e * (min - e) * 30; fy += ey / e * (min - e) * 30; }
        });
      }
      o.vx = (o.vx + fx * dt) * Math.exp(-dt * 5.5); o.vy = (o.vy + fy * dt) * Math.exp(-dt * 5.5);
      o.x += o.vx * dt; o.y += o.vy * dt;
      if (!o.R) { o.x = tx; o.y = ty; }
      const wantR = tR * (1 + o.h * (home ? 0.75 : 0.35));
      o.R += (wantR - o.R) * (1 - Math.exp(-dt * 8));
    });
    // the portal
    let P = null;
    if (this.portal) {
      const p = this.portal, k = Math.min(1, (now - p.t0) / 900), e = k * k * k;
      const o = p.o;
      P = { i: o.i, R: o.R + e * Math.hypot(innerWidth, innerHeight) * 1.1, x: o.x + (innerWidth / 2 - o.x) * e * 0.4, y: o.y + (innerHeight / 2 - o.y) * e * 0.4, a: 1 };
      if (k >= 0.72 && !p.went) { p.went = true; this.onEnter?.(o); }
      if (k >= 1) {
        const fade = Math.min(1, (now - p.t0 - 900) / 500);
        P.a = 1 - fade;
        if (fade >= 1) this.portal = null;
      }
    }
    // labels
    this.items.forEach(o => {
      if (!o.el) return;
      const show = o.h > 0.02 && !this.portal;
      o.el.style.opacity = show ? Math.min(1, o.h * 1.4) : 0;
      if (show) {
        let lx, ly, side;
        if (home) {
          const cx = innerWidth / 2; side = o.x < cx ? -1 : 1;
          lx = o.x + side * (o.R + 22); ly = o.y;
        } else if (this._phone()) { side = 1; lx = o.x - 12; ly = o.y + o.R + 16; }
        else { side = 1; lx = o.x + o.R + 16; ly = o.y; }
        o.el.dataset.side = side < 0 ? 'l' : 'r';
        o.el.style.transform = `translate(${lx}px, ${ly}px)`;
      }
    });
    // draw
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.p);
    gl.uniform2f(this.loc('u_res'), w, h);
    gl.uniform1f(this.loc('u_time'), t % 1000);
    gl.uniform1f(this.loc('u_dpr'), dpr);
    // draw order: small first, the hovered and the portal last (on top) — the shader composites 0…5 back to front
    const order = this.items.map((o, i) => i).sort((a, b) => (this.items[a].R + this.items[a].h * 1e3 + (P?.i === a ? 1e6 : 0)) - (this.items[b].R + this.items[b].h * 1e3 + (P?.i === b ? 1e6 : 0)));
    const O = new Float32Array(MAX * 4), K = new Float32Array(MAX * 4);
    for (let s = 0; s < MAX; s++) {
      const i = order[s], o = this.items[i];
      gl.activeTexture(gl.TEXTURE0 + s);
      if (!o) { gl.bindTexture(gl.TEXTURE_2D, this.blank); O.set([-1e5, -1e5, 1, 0], s * 4); K.set([3, 0, 1, 0], s * 4); continue; }
      gl.bindTexture(gl.TEXTURE_2D, o.tex || this.blank);
      const p = P && P.i === i ? P : null;
      const x = p ? p.x : o.x, y = p ? p.y : o.y, R = p ? p.R : o.R;
      O.set([x * dpr, h - y * dpr, Math.max(1, R * dpr), p ? 1 : o.h], s * 4);
      const slices = (o.slices || 6) + o.h * 2;
      K.set([slices, o.ph + t * 0.08 * (i % 2 ? 1 : -1), 1.15 - o.h * 0.25, p ? p.a : (this.portal ? 1 - Math.min(1, (now - this.portal.t0) / 400) : 1)], s * 4);
    }
    gl.uniform4fv(this.loc('u_o'), O); gl.uniform4fv(this.loc('u_k'), K);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

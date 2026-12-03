/* ════════════════════════════════════════════════════════════════════
   FIELDS — the backdrops. One WebGL2 canvas behind every page.
   Each backdrop is a fragment shader that can read the harp:
     u_str[25]  energy of each string (0…1)   u_level  overall level
   Types: kaleidoscope · ripple · parallax · field · shader (your own GLSL,
   Shadertoy style) · none.  Parameters live in data/site.json → page.backdrop.
   ════════════════════════════════════════════════════════════════════ */

import { HARP, STRINGS } from './harp.js';

const HEAD = `#version 300 es
precision highp float;
uniform vec2 u_res; uniform float u_time; uniform vec2 u_mouse; uniform float u_down;
uniform sampler2D u_tex; uniform vec2 u_texRes; uniform float u_hasTex;
uniform float u_str[25]; uniform float u_level; uniform float u_scroll; uniform float u_fade;
out vec4 outColor;
#define PI 3.14159265
vec2 cover(vec2 uv){ // uv 0..1 of screen -> texture uv, like CSS background-size:cover
  float rs=u_res.x/u_res.y, rt=u_texRes.x/max(1.,u_texRes.y);
  vec2 s = rs>rt ? vec2(1., rt/rs) : vec2(rs/rt, 1.);
  return (uv-.5)*s+.5;
}
float str(int i){ return u_str[i]; }
`;

/* Parameter specs drive both the shaders and the studio's sliders. */
export const BACKDROPS = {
  none: { label: 'None (plain colour)', params: {} },

  kaleidoscope: {
    label: 'Kaleidoscope',
    params: {
      slices:        { min: 2, max: 64, step: 1, def: 24, label: 'Slices' },
      zoom:          { min: 20, max: 600, step: 1, def: 217, label: 'Zoom %' },
      baseRotation1: { min: -180, max: 180, step: 1, def: 0, label: 'Rotation A' },
      rotationSpeed1:{ min: -20, max: 20, step: 0.1, def: -3, label: 'Speed A' },
      baseRotation2: { min: -180, max: 180, step: 1, def: -148, label: 'Rotation B' },
      rotationSpeed2:{ min: -20, max: 20, step: 0.1, def: 3, label: 'Speed B' },
      rotationCenterX:{ min: 0, max: 100, step: 1, def: 21, label: 'Centre X %' },
      rotationCenterY:{ min: 0, max: 100, step: 1, def: 66, label: 'Centre Y %' },
      mirrorSlices:  { type: 'bool', def: true, label: 'Mirror slices' },
      hasMouseInteraction: { type: 'bool', def: true, label: 'Follows the mouse' },
      listen:        { min: 0, max: 1, step: 0.01, def: 0.6, label: 'Listens to the harp' },
    },
    frag: `
uniform float slices, zoom, baseRotation1, rotationSpeed1, baseRotation2, rotationSpeed2,
  rotationCenterX, rotationCenterY, mirrorSlices, hasMouseInteraction, listen;
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
void main(){
  vec2 p = (gl_FragCoord.xy - .5*u_res)/min(u_res.x,u_res.y);
  vec2 m = (u_mouse-.5) * hasMouseInteraction;
  float t = u_time;
  float r = length(p);
  float a = atan(p.y,p.x) + radians(baseRotation1 + rotationSpeed1*t) + m.x*.6;
  float seg = 2.*PI/max(2.,floor(slices));
  float k = floor(a/seg);
  a = mod(a, seg);
  if (mirrorSlices > .5) a = abs(a - seg*.5);
  float z = zoom/100. * (1. - u_level*.10*listen);
  vec2 q = r*vec2(cos(a),sin(a)) / z;
  q = rot(radians(baseRotation2 + rotationSpeed2*t) + m.y*.4) * q;
  vec2 c = vec2(rotationCenterX, rotationCenterY)/100. + m*.08;
  vec2 uv = c + q; // texture treated as square, as on the original site
  vec3 col = texture(u_tex, uv).rgb;
  // each wedge belongs to a string; a ringing string lights its wedges
  int si = int(mod(mod(k, 25.) + 25., 25.));
  float e = str(si);
  col *= 1. + listen*(e*.55 + u_level*.25*smoothstep(.5,0.,r));
  col += listen*e*.12*vec3(.85,.95,1.);
  outColor = vec4(col, u_fade);
}` },

  ripple: {
    label: 'Ripple (water)',
    params: {
      scaleX:   { min: 10, max: 300, step: 1, def: 100, label: 'Scale X %' },
      scaleY:   { min: 10, max: 300, step: 1, def: 100, label: 'Scale Y %' },
      target_speed: { min: 0, max: 20, step: 0.1, def: 2, label: 'Speed' },
      direction:{ min: 0, max: 360, step: 1, def: 102, label: 'Direction°' },
      waves:    { min: 0, max: 3, step: 0.01, def: 1, label: 'Wave height' },
      mouse_sensitivity: { min: 0, max: 100, step: 1, def: 30, label: 'Mouse ripples' },
      tint:     { type: 'color', def: '#000000', label: 'Tint' },
      tintAlpha:{ min: 0, max: 1, step: 0.01, def: 0, label: 'Tint amount' },
      listen:   { min: 0, max: 1, step: 0.01, def: 0.7, label: 'Listens to the harp' },
    },
    frag: `
uniform float scaleX, scaleY, target_speed, direction, waves, mouse_sensitivity, tintAlpha, listen;
uniform vec3 tint;
uniform vec4 u_drops[16];
void main(){
  vec2 uv = gl_FragCoord.xy/u_res;
  vec2 asp = vec2(u_res.x/u_res.y, 1.);
  vec2 d = vec2(cos(radians(direction)), sin(radians(direction)));
  vec2 sc = vec2(scaleX, scaleY)/100.;
  float t = u_time*target_speed*.35;
  vec2 w = uv*asp/sc*7.;
  vec2 off = vec2(0.);
  off += d * sin(dot(w,d)*1.3 - t*3.)*.006;
  off += vec2(-d.y,d.x) * sin(dot(w,vec2(-d.y,d.x))*.9 + t*2.1 + sin(w.x*.3))*.004;
  off += sin(w.yx*2.3 + t*1.7)*.0018;
  off *= waves * (1. + u_level*listen*2.5);
  // drops: mouse + strings
  float lit = 0.;
  for (int i=0;i<16;i++){
    vec4 dr = u_drops[i]; if (dr.w <= 0.) continue;
    float age = u_time - dr.z; if (age < 0. || age > 6.) continue;
    vec2 v = (uv - dr.xy)*asp; float r = length(v);
    float front = age*.32;
    float ring = sin((r-front)*60.) * exp(-abs(r-front)*18.) * exp(-age*.9) * dr.w;
    off += normalize(v+1e-5) * ring * .018;
    lit += ring;
  }
  vec3 col = texture(u_tex, cover(uv+off)).rgb;
  col *= 1. + lit*.15;
  col = mix(col, tint, tintAlpha);
  outColor = vec4(col, u_fade);
}` },

  parallax: {
    label: 'Parallax image',
    params: {
      depth:  { min: 0, max: 1, step: 0.01, def: 0.35, label: 'Scroll depth' },
      tilt:   { min: 0, max: 0.2, step: 0.001, def: 0.03, label: 'Mouse tilt' },
      dim:    { min: 0, max: 1, step: 0.01, def: 0.35, label: 'Darken' },
      blur:   { min: 0, max: 1, step: 0.01, def: 0, label: 'Breath (zoom with sound)' },
    },
    frag: `
uniform float depth, tilt, dim, blur;
void main(){
  vec2 uv = gl_FragCoord.xy/u_res;
  uv.y += u_scroll*depth/u_res.y;
  uv += (u_mouse-.5)*tilt;
  uv = (uv-.5)/(1.+u_level*blur*.08)+.5;
  vec3 col = u_hasTex>.5 ? texture(u_tex, cover(uv)).rgb : vec3(.03);
  outColor = vec4(col*(1.-dim), u_fade);
}` },

  field: {
    label: 'Magnetic field (new)',
    params: {
      lines:   { min: 4, max: 80, step: 1, def: 26, label: 'Field lines' },
      radius:  { min: 0.05, max: 1.2, step: 0.01, def: 0.42, label: 'Ring size' },
      thickness:{ min: 0.2, max: 4, step: 0.05, def: 1.1, label: 'Line weight' },
      idle:    { min: 0, max: 1, step: 0.01, def: 0.18, label: 'Strength at rest' },
      drift:   { min: 0, max: 2, step: 0.01, def: 0.3, label: 'Drift' },
      color:   { type: 'color', def: '#dff3ff', label: 'Line colour' },
      bg:      { type: 'color', def: '#05060a', label: 'Ground' },
      image:   { min: 0, max: 1, step: 0.01, def: 0.25, label: 'Image showing through' },
    },
    frag: `
uniform float lines, radius, thickness, idle, drift, image;
uniform vec3 color, bg;
void main(){
  vec2 p = (gl_FragCoord.xy - .5*u_res)/min(u_res.x,u_res.y);
  p += (u_mouse-.5)*.06;
  float psi = 0.;   // stream function of 25 electromagnets: contours = field lines
  float pot = 0.;
  for (int i=0;i<25;i++){
    float a = float(i)/25.*2.*PI + u_time*.03*drift;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 c = radius*dir;
    float q = idle + u_str[i]*1.6;
    vec2 v1 = p - (c + dir*.035), v2 = p - (c - dir*.035);
    psi += q*atan(v1.x*v2.y - v1.y*v2.x, dot(v1,v2));
    pot += q*(log(length(v1)+1e-3) - log(length(v2)+1e-3));
  }
  float f = psi*lines/(2.*PI) + u_time*drift*.2;
  float w = fwidth(f)*thickness;
  float line = smoothstep(1.-w*2., 1., 1.-abs(fract(f)-.5)*2.);
  float glow = clamp(.015/abs(pot+1e-3),0.,1.)*u_level;
  vec3 base = bg;
  if (u_hasTex>.5) base = mix(bg, texture(u_tex, cover(gl_FragCoord.xy/u_res)).rgb*.8, image);
  vec3 col = base + color*line*(.35+u_level*.9) + color*glow*.3;
  outColor = vec4(col, u_fade);
}` },

  shader: {
    label: 'Your own shader (GLSL)',
    params: {},
    // Shadertoy-compatible: write mainImage(); iTime, iResolution, iMouse, iChannel0
    wrap: code => `
#define iTime u_time
#define iResolution vec3(u_res,1.)
#define iMouse vec4(u_mouse*u_res, u_down, 0.)
#define iChannel0 u_tex
#define iLevel u_level
#define iString(i) u_str[i]
${code}
void main(){ vec4 c=vec4(0.); mainImage(c, gl_FragCoord.xy); outColor=vec4(c.rgb, u_fade); }`,
  },
};

export const SHADER_TEMPLATE = `// Shadertoy-style. Available:
//   iTime  iResolution  iMouse  iChannel0 (the page image)
//   iLevel (0..1 how loud the harp is)  iString(i) (0..1 energy of string i, 0..24)
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 uv = fragCoord/iResolution.xy;
  vec2 p = (fragCoord-.5*iResolution.xy)/iResolution.y;
  float a = atan(p.y,p.x), r = length(p);
  int s = int(mod(floor((a+3.14159)/6.28318*25.), 25.));
  float e = iString(s);
  vec3 img = texture(iChannel0, uv).rgb;
  float ring = smoothstep(.006,.0, abs(r-.3-e*.08));
  fragColor = vec4(img*.35 + ring*(.25+e), 1.);
}`;

/* ── renderer ─────────────────────────────────────────────────────── */
export class Fields {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    this.ok = !!this.gl;
    this.mouse = [0.5, 0.5]; this.mouseT = [0.5, 0.5]; this.down = 0;
    this.drops = new Float32Array(64); this.dropI = 0;
    this.scroll = 0; this.fade = 1;
    this.t0 = performance.now();
    this.prev = new Float32Array(STRINGS);
    this.texCache = new Map();
    this.onError = null;
    if (!this.ok) return;
    const gl = this.gl;
    this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vs = this._sh(gl.VERTEX_SHADER, `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`);
    this.blank = this._blankTex();
    addEventListener('pointermove', e => { this.mouseT = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; this._moveDrop(e); }, { passive: true });
    addEventListener('pointerdown', e => { this.down = 1; this.drop(e.clientX / innerWidth, 1 - e.clientY / innerHeight, 1); });
    addEventListener('pointerup', () => { this.down = 0; });
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  _sh(type, src) {
    const gl = this.gl, s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log); }
    return s;
  }

  /** Compile a backdrop. Returns null on success or the error text. */
  compile(type, code) {
    if (!this.ok) return 'WebGL2 not available';
    const def = BACKDROPS[type] || BACKDROPS.none;
    let body = def.frag;
    if (type === 'shader') body = def.wrap(code || SHADER_TEMPLATE);
    if (!body) body = `void main(){ outColor = vec4(0.,0.,0.,u_fade); }`;
    const gl = this.gl;
    try {
      const fs = this._sh(gl.FRAGMENT_SHADER, HEAD + body);
      const p = gl.createProgram(); gl.attachShader(p, this.vs); gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      if (this.prog) gl.deleteProgram(this.prog);
      this.prog = p; this.type = type;
      this.loc = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); const name = u.name.replace(/\[0\]$/, ''); this.loc[name] = gl.getUniformLocation(p, u.name); }
      return null;
    } catch (e) {
      const msg = String(e.message || e).replace(/ERROR: 0:(\d+):/g, (_, l) => `line ${l - HEAD.split('\n').length - (type === 'shader' ? 6 : 0)}:`);
      this.onError && this.onError(msg);
      return msg;
    }
  }

  /** Show a backdrop: {type, image, params, code}. */
  async set(bd = {}) {
    if (!this.ok) { this._cssFallback(bd); return null; }
    const key = JSON.stringify([bd.type, bd.code]);
    let err = null;
    if (key !== this._key) {
      err = this.compile(bd.type || 'none', bd.code);
      if (!err) this._key = key;
    }
    this.params = bd.params || {};
    this.bgColor = bd.color || '#05060a';
    const img = bd.image || '';
    if (img !== this._img) {
      this._img = img;
      this.tex = img ? await this._tex(img) : null;
    }
    return err;
  }

  _cssFallback(bd) {
    document.documentElement.style.background = bd.image ? `#000 url(${bd.image}) center/cover fixed` : '#05060a';
  }

  _blankTex() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 9, 14, 255]));
    return { t, w: 1, h: 1 };
  }

  _tex(src) {
    if (this.texCache.has(src)) return this.texCache.get(src);
    const p = new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => {
        const gl = this.gl, t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        res({ t, w: im.naturalWidth, h: im.naturalHeight });
      };
      im.onerror = () => res(null);
      im.src = src;
    });
    this.texCache.set(src, p);
    return p;
  }

  drop(x, y, amt = 1) {
    const i = (this.dropI++ % 16) * 4;
    this.drops.set([x, y, (performance.now() - this.t0) / 1000, amt], i);
  }
  _moveDrop(e) {
    const s = (this.params?.mouse_sensitivity ?? 30) / 100;
    if (!s || this.type !== 'ripple') return;
    const now = performance.now();
    if (now - (this._lastDrop || 0) < 140 - s * 90) return;
    this._lastDrop = now;
    this.drop(e.clientX / innerWidth, 1 - e.clientY / innerHeight, 0.25 + s * 0.4);
  }

  _frame(now) {
    requestAnimationFrame(this._frame);
    if (document.hidden || !this.prog) return;
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(devicePixelRatio || 1, this.type === 'field' || this.type === 'shader' ? 1.5 : 2) * (this.quality || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    this.mouse[0] += (this.mouseT[0] - this.mouse[0]) * 0.06;
    this.mouse[1] += (this.mouseT[1] - this.mouse[1]) * 0.06;
    const t = (now - this.t0) / 1000;

    // strings that just rose make drops in the water, placed around a ring
    const g = HARP.glow;
    if (this.type === 'ripple') for (let s = 0; s < STRINGS; s++) {
      if (g[s] - this.prev[s] > 0.08) {
        const a = s / STRINGS * Math.PI * 2 - Math.PI / 2;
        this.drop(0.5 + Math.cos(a) * 0.28 * innerHeight / innerWidth, 0.5 + Math.sin(a) * 0.28, 0.6 + g[s]);
      }
    }
    this.prev.set(g);

    gl.useProgram(this.prog);
    const L = this.loc, u1 = (n, v) => L[n] && gl.uniform1f(L[n], v);
    gl.uniform2f(L.u_res, w, h);
    u1('u_time', t);
    L.u_mouse && gl.uniform2f(L.u_mouse, this.mouse[0], this.mouse[1]);
    u1('u_down', this.down);
    u1('u_level', HARP.level);
    u1('u_scroll', this.scroll * dpr);
    u1('u_fade', 1);
    L.u_str && gl.uniform1fv(L.u_str, g);
    L.u_drops && gl.uniform4fv(L.u_drops, this.drops);
    const tex = this.tex || this.blank;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.t);
    L.u_tex && gl.uniform1i(L.u_tex, 0);
    L.u_texRes && gl.uniform2f(L.u_texRes, tex.w, tex.h);
    u1('u_hasTex', this.tex ? 1 : 0);
    const spec = (BACKDROPS[this.type] || {}).params || {};
    for (const [k, s] of Object.entries(spec)) {
      if (!L[k]) continue;
      const v = this.params[k] ?? s.def;
      if (s.type === 'color') { const [r, gg, b] = hex(v); gl.uniform3f(L[k], r, gg, b); }
      else gl.uniform1f(L[k], s.type === 'bool' ? (v ? 1 : 0) : +v);
    }
    if (this.type === 'none') { const [r, gg, b] = hex(this.bgColor); gl.clearColor(r, gg, b, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

function hex(h = '#000') {
  const m = String(h).replace('#', '');
  const n = parseInt(m.length === 3 ? m.replace(/./g, c => c + c) : m, 16) || 0;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

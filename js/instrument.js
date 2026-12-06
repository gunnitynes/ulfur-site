/* ════════════════════════════════════════════════════════════════════
   THE INSTRUMENT — the Segulharpa seen from above, playable.
   A walnut disc with inlaid circles and a sound hole; at the front the
   25 sensors in two rows, silver and copper, like keys. Many fingers at
   once. On a sensor: touch to wake the magnet, slide up (or hold, or
   press harder) to climb the harmonics, slide sideways to glide to the
   next string, tap quickly for a kiss. The sound hole is a brake.
   X-RAY shows what is under the wood: the strings, vibrating in the
   harmonic their magnet chose, and the red lights of the drivers.
   ════════════════════════════════════════════════════════════════════ */

import { HARP, STRINGS, TUNINGS } from './harp.js?v=20261206105049';
import { Phrase, Tape, Dream, Midi } from './play.js?v=20261206105049';

const TAU = Math.PI * 2;

/* The real instrument, photographed in the quarry (images/quarry.jpg).
   FACE is its disc cut out of that photo; the 25 sensors are where the
   photo's dots are (disc units, y down, left to right), and DISC is where
   the disc sits in the full photo, so the playable one can sit exactly on it. */
export const FACE = {
  src: 'images/segulharpa-face.jpg',
  sensors: [[-0.5812, 0.4889, 0], [-0.4988, 0.4789, 1], [-0.5114, 0.5645, 0], [-0.4311, 0.5451, 1], [-0.4378, 0.6285, 0], [-0.354, 0.6018, 1], [-0.3505, 0.6809, 0], [-0.2614, 0.7274, 0], [-0.1963, 0.6769, 1], [-0.1644, 0.7584, 0], [-0.1049, 0.7002, 1], [-0.0675, 0.7778, 0], [0.0353, 0.7875, 0], [0.0766, 0.7089, 1], [0.1361, 0.7759, 0], [0.1705, 0.6967, 1], [0.235, 0.7545, 0], [0.2615, 0.6703, 1], [0.33, 0.7216, 0], [0.4211, 0.6809, 0], [0.4202, 0.5881, 1], [0.5044, 0.6227, 0], [0.4954, 0.5293, 1], [0.582, 0.5548, 0], [0.6479, 0.4792, 0]],   // x, y, silver
  hole: { x: 0.033, y: -0.05, r: 0.075 },
};
export const DISC = { photo: 'images/quarry.jpg', w: 2400, h: 1598, cx: 1204.4, cy: 833.9, r: 257.9 };

export class Instrument {
  constructor(host, opts = {}) {
    this.host = host; this.o = opts;
    this.xray = opts.xray ?? 0.12;
    this.pointers = new Map();
    this.hover = -1; this.last = -1;
    this.cv = document.createElement('canvas');
    this.cv.className = 'surface';
    this.cv.setAttribute('aria-label', 'The Segulharpa: 25 sensors. Touch, hold and slide up to play.');
    host.append(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.readout = document.createElement('div'); this.readout.className = 'readout';
    host.append(this.readout);
    this.geo();
    if (opts.photo) {                       // the photographed disc, exactly
      this.photo = new Image(); this.photo.src = FACE.src;
      this.sensors = FACE.sensors.map(([x, y, sv]) => ({ x, y, silver: !!sv, a: Math.atan2(y, x) }));
      this.hole = FACE.hole;
    }
    new ResizeObserver(() => this.resize()).observe(this.cv);
    const c = this.cv;
    c.addEventListener('pointerdown', e => this.down(e));
    c.addEventListener('pointermove', e => this.move(e));
    c.addEventListener('pointerup', e => this.up(e));
    c.addEventListener('pointercancel', e => this.up(e));
    c.addEventListener('pointerleave', e => { this.hover = -1; if (e.pointerType === 'mouse') this.up(e); });
    c.addEventListener('contextmenu', e => e.preventDefault());
    this.t0 = performance.now();
  }

  /* geometry in disc units: radius 1, y down */
  geo() {
    this.sensors = [];
    for (let s = 0; s < STRINGS; s++) {
      const a = (90 + 63 - s / (STRINGS - 1) * 126) * Math.PI / 180;
      const silver = s % 2 === 0, r = silver ? 0.705 : 0.815;
      this.sensors.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, a, silver });
    }
    // strings fan from under the sensors to the far rim (hidden inside the body)
    this.strings = this.sensors.map((p, s) => {
      const a0 = p.a, a1 = -Math.PI / 2 + (a0 - Math.PI / 2) * -0.62;
      return { x0: Math.cos(a0) * 0.9, y0: Math.sin(a0) * 0.9, x1: Math.cos(a1) * 0.9, y1: Math.sin(a1) * 0.9, ph: s * 1.7 };
    });
  }

  resize() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (!W || !H || (W === this.W && H === this.H)) return;
    this.cv.width = this.W = W; this.cv.height = this.H = H; this.dpr = dpr;
    this.R = Math.min(W, H) * (this.photo ? 0.5 : 0.47); this.cx = W / 2; this.cy = H / 2;
    this.wood = woodTexture(Math.round(this.R * 2));
  }

  P(x, y) { return [this.cx + x * this.R, this.cy + y * this.R]; }
  local(e) {
    const r = this.cv.getBoundingClientRect();
    return [((e.clientX - r.left) * this.dpr - this.cx) / this.R, ((e.clientY - r.top) * this.dpr - this.cy) / this.R];
  }
  hit(x, y, slack = 1.7) {
    let best = -1, bd = (this.photo ? 0.034 : 0.055) * slack;      // the photo's dots sit close together
    this.sensors.forEach((p, s) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = s; } });
    return best;
  }

  /* ── hands ── */
  async down(e) {
    e.preventDefault();
    this.cv.setPointerCapture?.(e.pointerId);
    Dream.human();
    const [x, y] = this.local(e);
    const H = this.hole || { x: 0, y: -0.12, r: 0.075 };
    const hole = Math.hypot(x - H.x, y - H.y) < H.r, s0 = this.hit(x, y);
    if (!hole && s0 < 0) return;                            // bare wood: nothing to play
    if (!HARP.on) await this.o.soundOn?.();
    if (hole) {                                             // the sound hole: brake
      for (let s = 0; s < STRINGS; s++) HARP.damp(s);
      this.flash = performance.now();
      return;
    }
    const s = this.hit(x, y);
    if (s < 0) return;
    const p = { s, t0: performance.now(), y0: y, x0: x, moved: false, force: forceOf(e) };
    this.pointers.set(e.pointerId, p);
    HARP.touch(s, this.pressure(p, y));
    this.last = s;
  }
  pressure(p, y) {
    const held = (performance.now() - p.t0) / 1000;
    return Math.max(0.08, Math.min(1, 0.22 + (p.y0 - y) * 1.15 + held * 0.05 + p.force * 0.5));
  }
  move(e) {
    const [x, y] = this.local(e);
    const p = this.pointers.get(e.pointerId);
    if (!p) { this.hover = this.hit(x, y); return; }
    p.force = forceOf(e);
    if (Math.hypot(x - p.x0, y - p.y0) > 0.02) p.moved = true;
    // glide sideways onto a neighbour (only along the row, not when sliding up)
    const s2 = this.hit(x, y, 1.2);
    if (s2 >= 0 && s2 !== p.s && Math.abs(y - p.y0) < 0.12) {
      HARP.release(p.s); p.s = s2; p.t0 = performance.now(); p.y0 = y; p.x0 = x; this.last = s2;
    }
    HARP.touch(p.s, this.pressure(p, y));
  }
  up(e) {
    const p = this.pointers.get(e.pointerId); if (!p) return;
    this.pointers.delete(e.pointerId);
    const quick = performance.now() - p.t0 < 170 && !p.moved;
    if ([...this.pointers.values()].some(q => q.s === p.s)) return;  // another finger still holds it
    HARP.release(p.s);
    if (quick) HARP.strike(p.s, 0.55);
  }

  /* ── drawing ── */
  draw() {
    if (!this.W) this.resize();
    if (!this.W) return;
    const g = this.ctx, R = this.R, t = (performance.now() - this.t0) / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    const E = HARP.glow, X = Math.min(1, this.xray + HARP.level * 0.45);

    if (this.photo) return this.drawPhoto(g, R, t, E, 0);   // the photographed harp never turns to x-ray
    // shadow under the disc
    g.save(); g.translate(this.cx, this.cy);
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = R * 0.12; g.shadowOffsetY = R * 0.05;
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fillStyle = '#120a06'; g.fill();
    g.restore();

    // wood (fades in x-ray)
    g.save(); g.translate(this.cx, this.cy);
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
    g.globalAlpha = 1 - X * 0.85;
    g.drawImage(this.wood, -R, -R, R * 2, R * 2);
    g.globalAlpha = 1;

    // inside: strings + drivers
    if (X > 0.02) {
      g.globalCompositeOperation = 'lighter';
      this.strings.forEach((st, s) => {
        const e = Math.min(1, E[s]), h = HARP.harm[s] || 1;
        const dx = st.x1 - st.x0, dy = st.y1 - st.y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
        const w = (1.2 + s * 0.18) * TAU;
        const A = e * 0.028 * Math.cos(t * w + st.ph);
        g.beginPath();
        for (let k = 0; k <= 48; k++) {
          const u = k / 48, d = A * Math.sin(Math.PI * h * u);
          const [px, py] = [(st.x0 + dx * u + nx * d) * R, (st.y0 + dy * u + ny * d) * R];
          k ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.strokeStyle = `rgba(220,235,255,${X * (0.16 + e * 0.8)})`;
        g.lineWidth = (0.6 + e * 1.6) * this.dpr;
        g.stroke();
        // the driver board and its red light
        const bx = st.x0 * 0.97 * R, by = st.y0 * 0.97 * R, drv = Math.min(1, HARP.press[s] + e * 0.4);
        g.fillStyle = `rgba(40,60,50,${X * 0.5})`; g.beginPath(); g.arc(bx, by, R * 0.022, 0, TAU); g.fill();
        const rg = g.createRadialGradient(bx, by, 0, bx, by, R * 0.05);
        rg.addColorStop(0, `rgba(255,40,70,${X * (0.35 + drv * 0.65)})`); rg.addColorStop(1, 'rgba(255,40,70,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(bx, by, R * 0.05, 0, TAU); g.fill();
      });
      g.globalCompositeOperation = 'source-over';
    }

    // inlays
    g.strokeStyle = 'rgba(226,196,150,.78)'; g.lineWidth = Math.max(1, R * 0.0045);
    const ring = (x, y, r) => { g.beginPath(); g.arc(x * R, y * R, r * R, 0, TAU); g.stroke(); };
    ring(0, 0, 0.965); ring(0, 0, 0.93); ring(0.01, -0.06, 0.66); ring(-0.03, -0.02, 0.4); ring(0.09, -0.04, 0.31);
    // sound hole
    g.fillStyle = '#000'; g.beginPath(); g.ellipse(0, -0.12 * R, 0.055 * R, 0.045 * R, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(226,196,150,.6)'; g.stroke();
    if (this.flash && performance.now() - this.flash < 400) { g.fillStyle = `rgba(255,255,255,${0.25 * (1 - (performance.now() - this.flash) / 400)})`; g.beginPath(); g.arc(0, -0.12 * R, 0.09 * R, 0, TAU); g.fill(); }

    // sensors
    const held = new Map(); for (const p of this.pointers.values()) held.set(p.s, p);
    this.sensors.forEach((p, s) => {
      const x = p.x * R, y = p.y * R, r = 0.043 * R, e = Math.min(1, E[s]);
      const on = held.has(s) || HARP.press[s] > 0;
      const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      if (p.silver) { gr.addColorStop(0, '#f1f3f4'); gr.addColorStop(1, '#8d9399'); }
      else { gr.addColorStop(0, '#f0b58f'); gr.addColorStop(1, '#8a4a2c'); }
      g.fillStyle = gr; g.beginPath(); g.arc(x, y + (on ? r * 0.06 : 0), r * (on ? 0.95 : 1), 0, TAU); g.fill();
      if (s === this.hover && !on) { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = this.dpr; g.stroke(); }
      // the little LED beside each sensor
      const lx = x + Math.cos(p.a - Math.PI / 2) * r * 1.6, ly = y + Math.sin(p.a - Math.PI / 2) * r * 1.6;
      const lg = g.createRadialGradient(lx, ly, 0, lx, ly, r * (0.5 + e * 1.4));
      lg.addColorStop(0, `rgba(190,225,255,${0.25 + e * 0.75})`); lg.addColorStop(1, 'rgba(190,225,255,0)');
      g.fillStyle = lg; g.beginPath(); g.arc(lx, ly, r * (0.5 + e * 1.4), 0, TAU); g.fill();
      // harmonic marks: one tick per harmonic the magnet has climbed
      if (on) {
        const h = HARP.harm[s] || 1;
        g.strokeStyle = 'rgba(223,243,255,.9)'; g.lineWidth = 1.4 * this.dpr;
        for (let k = 0; k < h; k++) {
          const aa = -Math.PI / 2 + (k - (h - 1) / 2) * 0.32;
          g.beginPath(); g.arc(x, y, r * 1.45, aa - 0.11, aa + 0.11); g.stroke();
        }
      }
    });
    g.restore();

    // readout
    const s = this.last;
    if (s >= 0) {
      const h = HARP.harm[s] || 1, f = HARP.freqs[s] * h;
      const txt = `string ${String(s + 1).padStart(2, '0')} · ${HARP.freqs[s].toFixed(1)} Hz · harmonic ${h} → ${f.toFixed(0)} Hz`;
      if (txt !== this._rt) { this.readout.textContent = txt; this._rt = txt; }
    }
  }
}

/* the photographed face: the wood is the photo itself; what is drawn on top
   is only light: the glow of a sounding sensor, a ring under a finger, the
   harmonics climbed, and (in x-ray) the strings inside */
Instrument.prototype.drawPhoto = function (g, R, t, E, X) {
  g.save(); g.translate(this.cx, this.cy);
  g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
  if (this.photo.complete && this.photo.naturalWidth) {
    g.globalAlpha = 1 - X * 0.8; g.drawImage(this.photo, -R, -R, R * 2, R * 2); g.globalAlpha = 1;
  }
  if (X > 0.02) {
    g.globalCompositeOperation = 'lighter';
    this.sensors.forEach((p, s) => {
      const e = Math.min(1, E[s]), h = HARP.harm[s] || 1;
      const x0 = p.x * R, y0 = p.y * R, x1 = p.x * -0.2 * R, y1 = -0.92 * R;   // up through the body to the far rim
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
      const A = e * 0.028 * R * Math.cos(t * (1.2 + s * 0.18) * TAU + s * 1.7);
      g.beginPath();
      for (let k = 0; k <= 48; k++) { const u = k / 48, dd = A * Math.sin(Math.PI * h * u); const px = x0 + dx * u + nx * dd, py = y0 + dy * u + ny * dd; k ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.strokeStyle = `rgba(220,235,255,${X * (0.16 + e * 0.8)})`; g.lineWidth = (0.6 + e * 1.6) * this.dpr; g.stroke();
    });
    g.globalCompositeOperation = 'source-over';
  }
  if (this.flash && performance.now() - this.flash < 400) {
    const H = this.hole; g.fillStyle = `rgba(255,255,255,${0.3 * (1 - (performance.now() - this.flash) / 400)})`;
    g.beginPath(); g.arc(H.x * R, H.y * R, H.r * 1.3 * R, 0, TAU); g.fill();
  }
  const held = new Map(); for (const p of this.pointers.values()) held.set(p.s, p);
  g.globalCompositeOperation = 'lighter';
  this.sensors.forEach((p, s) => {
    const x = p.x * R, y = p.y * R, r = 0.02 * R, e = Math.min(1, E[s]);
    const on = held.has(s) || HARP.press[s] > 0;
    const glow = Math.max(e, on ? 0.55 : 0, s === this.hover ? 0.25 : 0);
    if (glow > 0.01) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r * (2 + glow * 4));
      gr.addColorStop(0, `rgba(235,245,255,${0.55 * glow + 0.25})`); gr.addColorStop(0.35, `rgba(200,230,255,${0.35 * glow})`); gr.addColorStop(1, 'rgba(200,230,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * (2 + glow * 4), 0, TAU); g.fill();
    }
  });
  g.globalCompositeOperation = 'source-over';
  this.sensors.forEach((p, s) => {
    const x = p.x * R, y = p.y * R, r = 0.02 * R;
    const on = held.has(s) || HARP.press[s] > 0;
    if (s === this.hover && !on) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = this.dpr; g.beginPath(); g.arc(x, y, r * 1.6, 0, TAU); g.stroke(); }
    if (on) {
      const h = HARP.harm[s] || 1;
      g.strokeStyle = 'rgba(223,243,255,.95)'; g.lineWidth = 1.3 * this.dpr;
      g.beginPath(); g.arc(x, y, r * 1.5, 0, TAU); g.stroke();
      for (let k = 0; k < h; k++) { const aa = -Math.PI / 2 + (k - (h - 1) / 2) * 0.42; g.beginPath(); g.arc(x, y, r * 2.4, aa - 0.14, aa + 0.14); g.stroke(); }
    }
  });
  g.restore();
  const s = this.last;
  if (s >= 0) {
    const h = HARP.harm[s] || 1, f = HARP.freqs[s] * h;
    const txt = `string ${String(s + 1).padStart(2, '0')} · ${HARP.freqs[s].toFixed(1)} Hz · harmonic ${h} → ${f.toFixed(0)} Hz`;
    if (txt !== this._rt) { this.readout.textContent = txt; this._rt = txt; }
  }
};

function forceOf(e) { return e.pointerType !== 'mouse' && e.pressure && e.pressure !== 0.5 ? e.pressure : (e.shiftKey ? 0.5 : 0); }

/* walnut, top-down: planks with long grain, oiled */
function woodTexture(size) {
  const c = document.createElement('canvas'); c.width = c.height = Math.max(64, size);
  const g = c.getContext('2d'), S = c.width;
  const base = g.createLinearGradient(0, 0, S, S);
  base.addColorStop(0, '#6b4329'); base.addColorStop(0.5, '#523220'); base.addColorStop(1, '#663f26');
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // planks
  const planks = 5;
  for (let p = 0; p < planks; p++) {
    g.fillStyle = `rgba(${20 + rnd() * 30},${10 + rnd() * 15},${5 + rnd() * 8},${0.12 + rnd() * 0.12})`;
    g.fillRect(p * S / planks, 0, S / planks, S);
  }
  // grain
  for (let i = 0; i < S * 0.9; i++) {
    const x0 = rnd() * S, amp = 2 + rnd() * S * 0.012, fr = 2 + rnd() * 5, ph = rnd() * 6;
    g.beginPath();
    for (let y = 0; y <= S; y += S / 60) {
      const x = x0 + Math.sin(y / S * fr + ph) * amp + Math.sin(y / S * 23 + ph * 3) * amp * 0.15;
      y ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    const l = rnd();
    g.strokeStyle = l > 0.6 ? `rgba(120,80,50,${0.04 + rnd() * 0.06})` : `rgba(10,5,2,${0.05 + rnd() * 0.1})`;
    g.lineWidth = 0.5 + rnd() * 1.6;
    g.stroke();
  }
  // a couple of figure swirls
  for (let k = 0; k < 3; k++) {
    const cx = rnd() * S, cy = rnd() * S;
    for (let r = 4; r < S * 0.12; r += 3) { g.beginPath(); g.ellipse(cx, cy, r * 0.5, r * 1.6, 0, 0, TAU); g.strokeStyle = `rgba(10,5,2,${0.05})`; g.stroke(); }
  }
  // oil sheen + rim
  const sh = g.createRadialGradient(S * 0.35, S * 0.3, 0, S * 0.5, S * 0.5, S * 0.7);
  sh.addColorStop(0, 'rgba(255,220,180,.16)'); sh.addColorStop(1, 'rgba(0,0,0,.28)');
  g.fillStyle = sh; g.fillRect(0, 0, S, S);
  return c;
}

/* ── the controls under the instrument ───────────────────────────── */
export function instrumentBlock(b, ctx) {
  b = { ...b, xray: b.xray ?? 0.12 };
  const wrap = document.createElement('div'); wrap.className = 'instrument';
  const stage = document.createElement('div'); stage.className = 'surface-wrap';
  wrap.append(stage);
  const inst = new Instrument(stage, { xray: b.photo ? 0 : (b.xray ?? 0.35), soundOn: ctx.soundOn, photo: !!b.photo });
  const bar = document.createElement('div'); bar.className = 'reso controls';
  const B = (label, title) => { const x = document.createElement('button'); x.textContent = label; x.title = title || ''; bar.append(x); return x; };

  const rec = B('◦ record a phrase', 'Records what your hands do — up to 90 seconds');
  const play = B('◦ play it back'); play.disabled = true;
  const loop = B('◦ loop it', 'Plays your phrase round and round. While it loops, “add a layer” records on top of it'); loop.disabled = true;
  const leave = B('◦ leave it in a link', 'Copies a link: whoever opens it hears the harp play your phrase'); leave.disabled = true;
  const tape = B('◦ record the sound', 'Records the audio and saves it as a file');
  const dream = B('◦ let it dream', 'The harp plays itself, following the ratios between its strings');
  const midi = Midi.supported() ? B('◦ midi', 'Play it from a keyboard: velocity = pressure, aftertouch / mod wheel climb the harmonics, pedal holds') : null;
  const tun = document.createElement('label'); tun.className = 'tuning';
  const sel = document.createElement('select');
  const names = { harmonic: 'harmonic series', subharmonic: 'undertones', aeolian: 'aeolian', dorian: 'dorian', lydian: 'lydian', pentatonic: 'pentatonic', quartertone: 'quarter tones', fifths: 'fifths' };
  sel.append(new Option('his tuning', ''));
  Object.keys(TUNINGS).forEach(k => sel.append(new Option(names[k] || k, k)));
  sel.onchange = () => { HARP.configure({ ...ctx.harpCfg(), ...(sel.value ? { tuning: sel.value } : {}) }); };
  tun.append('tuning ', sel);
  bar.append(tun);
  wrap.append(bar);

  let phrase = null, timer = 0;
  const status = document.createElement('div'); status.className = 'status'; wrap.append(status);
  const looping = () => !!Phrase.playing?.loop;
  const sync = () => {
    const L = looping();
    loop.classList.toggle('on', L);
    loop.textContent = L ? `• looping · ${(Phrase.playing.ph.dur / 1000).toFixed(1)} s` : '◦ loop it';
    if (!Phrase.rec) { rec.textContent = L ? '◦ add a layer' : '◦ record a phrase'; rec.classList.remove('on'); }
    if (!Phrase.playing || L) play.textContent = '◦ play it back';
    play.disabled = loop.disabled = leave.disabled = !phrase;
  };
  let recording = false;
  const finish = () => {
    clearInterval(timer); recording = false;
    const over = !!Phrase.rec?.over || layering;
    const got = Phrase.rec ? Phrase.stop() : Phrase.last;     // it may have stopped itself (90 s)
    if (got) phrase = got;
    status.textContent = over ? (got ? `layer added · ${phrase.ev.length} movements in the loop` : '')
      : got ? `${(phrase.dur / 1000).toFixed(1)} s · ${phrase.ev.length} movements kept` : 'nothing was played';
    sync();
  };
  let layering = false;
  rec.onclick = async () => {
    if (recording) return finish();
    if (!HARP.on) await ctx.soundOn();
    Dream.stop();
    Phrase.last = null;
    const r = Phrase.record(); rec.classList.add('on'); recording = true; layering = !!r.over;
    const t0 = performance.now();
    timer = setInterval(() => {
      if (!Phrase.rec) return finish();
      rec.textContent = r.over ? '■ stop layering' : `■ stop · ${((performance.now() - t0) / 1000).toFixed(0)} s`;
    }, 250);
  };
  play.onclick = () => {
    if (!phrase) return;
    if (Phrase.playing && !looping()) { Phrase.stopPlay(); sync(); return; }
    Phrase.play(phrase, sync); sync();
    play.textContent = '■ stop';
  };
  loop.onclick = async () => {
    if (!phrase) return;
    if (looping()) { if (recording) finish(); Phrase.stopPlay(); sync(); return; }
    if (!HARP.on) await ctx.soundOn();
    if (recording) finish();
    await Phrase.play(phrase, sync, true, me => { phrase = me.ph; });
    sync();
  };
  leave.onclick = async () => {
    if (!phrase) return;
    const code = await Phrase.encode(phrase);
    const url = location.href.split('#')[0].split('?')[0] + '?phrase=' + code + location.hash;
    try { await navigator.clipboard.writeText(url); ctx.note('link copied — it plays your phrase'); }
    catch { prompt('This link plays your phrase:', url); }
  };
  tape.onclick = async () => {
    if (Tape.mr) {
      const blob = await Tape.stop(); tape.textContent = '◦ record the sound'; tape.classList.remove('on');
      if (blob && blob.size) Tape.save(blob);
    } else {
      await Tape.start(); tape.textContent = '■ stop and save'; tape.classList.add('on');
    }
  };
  dream.onclick = async () => { if (!HARP.on) await ctx.soundOn(); Dream.toggle(); };
  const syncDream = on => { dream.classList.toggle('on', on); dream.textContent = on ? '• dreaming' : '◦ let it dream'; };
  Dream.onChange(syncDream); syncDream(Dream.on);
  if (midi) midi.onclick = async () => {
    if (!HARP.on) await ctx.soundOn();
    const ok = await Midi.enable();
    midi.classList.toggle('on', ok);
    const ins = Midi.inputs();
    midi.textContent = ok ? `• midi${ins.length ? ' · ' + ins[0].slice(0, 22) : ' · plug something in'}` : '◦ midi (not allowed)';
  };
  if (b.caption) { const cap = document.createElement('small'); cap.className = 'caption'; cap.innerHTML = ctx.md(b.caption); wrap.append(cap); }
  return { node: wrap, inst };
}

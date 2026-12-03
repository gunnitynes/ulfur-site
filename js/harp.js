/* ════════════════════════════════════════════════════════════════════
   SEGULHARPA — a web model of Úlfur Hansson's electromagnetic harp
   ────────────────────────────────────────────────────────────────────
   25 strings. Nothing is plucked: each string is driven by a magnet,
   so it swells in and rings on. Pressing harder shifts the string up
   its harmonic series (light touch = fundamental, hard = high partial).
   Strings feed each other through the frame: energy flows between
   strings whose pitches lie at simple ratios, so no two chords decay
   the same way. Outside sound (the drone recording, the microphone)
   can be sent through the strings and makes them ring in sympathy.

   Everything the site draws reads HARP.energy[0..24] and HARP.level.
   Settings come from data/site.json → site.harp (editable in /studio).
   ════════════════════════════════════════════════════════════════════ */

export const STRINGS = 25;

export const TUNINGS = {
  /* name: function(root) → 25 frequencies */
  harmonic:   r => Array.from({ length: STRINGS }, (_, i) => r * (i + 3)),          // natural series 3…27
  subharmonic:r => Array.from({ length: STRINGS }, (_, i) => r * 32 / (i + 4)).reverse(),
  aeolian:    r => scale(r, [0, 2, 3, 5, 7, 8, 10]),
  dorian:     r => scale(r, [0, 2, 3, 5, 7, 9, 10]),
  lydian:     r => scale(r, [0, 2, 4, 6, 7, 9, 11]),
  pentatonic: r => scale(r, [0, 3, 5, 7, 10]),
  quartertone:r => Array.from({ length: STRINGS }, (_, i) => r * 2 ** (i * 0.5 / 12 * 2.2)),
  fifths:     r => Array.from({ length: STRINGS }, (_, i) => { let f = r * 1.5 ** i; while (f > r * 16) f /= 2; return f; }).sort((a, b) => a - b),
};

function scale(root, steps) {
  const out = [];
  for (let o = 0; out.length < STRINGS; o++)
    for (const s of steps) { if (out.length < STRINGS) out.push(root * 2 ** (o + s / 12)); }
  return out;
}

export const DEFAULTS = {
  tuning: 'harmonic',   // a key of TUNINGS, or 'custom'
  root: 49,             // Hz (G1) — the series starts on its 3rd harmonic
  custom: '',           // 25 numbers: Hz, or ratios like 3/2, or cents like 702c
  attack: 0.45,         // seconds for a magnet to bring a string up
  decay: 7,             // seconds for a free string to fall silent
  coupling: 0.5,        // 0…1 how much the frame passes energy between strings
  brightness: 0.5,      // 0…1 how much pressure climbs the harmonic series
  beating: 0.5,         // 0…1 detune between partials (slow shimmer)
  reverb: 0.55,         // 0…1 wet
  volume: 0.7,
  drone: 'media/harp_drones.mp3',
  droneVolume: 0.55,
  resonance: 0.5,       // 0…1 how strongly outside sound makes strings ring
};

const PARTIALS = 5;

export class Segulharpa {
  constructor() {
    this.cfg = { ...DEFAULTS };
    this.energy = new Float32Array(STRINGS);    // what you hear (0…1)
    this.glow = new Float32Array(STRINGS);      // what you see (smoothed energy + touch)
    this.drive = new Float32Array(STRINGS);     // current magnet drive (0…1)
    this.press = new Float32Array(STRINGS);     // current pressure (0…1)
    this.harm = new Float32Array(STRINGS).fill(1); // harmonic centre per string
    this.level = 0;
    this.listeners = new Set();
    this.ctx = null;
    this.on = false;
    this.freqs = this.computeFreqs();
    this.couple = this.computeCoupling();
    this._raf = 0;
    this._last = 0;
    this._loop = this._loop.bind(this);
  }

  /* ── setup ──────────────────────────────────────────────────────── */
  configure(cfg = {}) {
    this.cfg = { ...DEFAULTS, ...cfg };
    this.freqs = this.computeFreqs();
    this.couple = this.computeCoupling();
    if (this.ctx) this._retune();
    if (this.droneEl) {
      const want = new URL(this.cfg.drone || '', document.baseURI).href;
      if (this.cfg.drone && this.droneEl.src !== want) this.droneEl.src = want;
      this.droneGain.gain.setTargetAtTime(this.droneOn ? this.cfg.droneVolume : 0, this.ctx.currentTime, 0.4);
    }
    if (this.ctx) {
      this.wet.gain.setTargetAtTime(this.cfg.reverb, this.ctx.currentTime, 0.2);
      this.master.gain.setTargetAtTime(this.on ? this.cfg.volume : 0, this.ctx.currentTime, 0.2);
    }
  }

  computeFreqs() {
    const c = this.cfg;
    if (c.tuning === 'custom' && c.custom) {
      const list = parseTuning(c.custom, c.root);
      if (list.length) { while (list.length < STRINGS) list.push(list[list.length - 1] * 2); return list.slice(0, STRINGS); }
    }
    return (TUNINGS[c.tuning] || TUNINGS.harmonic)(+c.root || 49);
  }

  /* Coupling matrix: string i passes energy to j when f_j/f_i sits near
     a simple ratio n/m. Strength ~ 1/(n·m), shaped by how close it sits. */
  computeCoupling() {
    const f = this.freqs, K = Array.from({ length: STRINGS }, () => new Float32Array(STRINGS));
    for (let i = 0; i < STRINGS; i++) for (let j = 0; j < STRINGS; j++) {
      if (i === j) continue;
      const r = f[j] / f[i];
      let best = 0;
      for (let m = 1; m <= 6; m++) for (let n = 1; n <= 8; n++) {
        const cents = Math.abs(1200 * Math.log2(r / (n / m)));
        if (cents < 30) best = Math.max(best, (1 - cents / 30) / (n * m));
      }
      K[i][j] = best;
    }
    return K;
  }

  async start() {
    if (!this.ctx) this._build();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.on = true;
    this.master.gain.setTargetAtTime(this.cfg.volume, this.ctx.currentTime, 0.3);
    if (!this._raf) this._raf = requestAnimationFrame(this._loop);
    this._emit();
  }

  stop() {
    this.on = false;
    if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    this.setDrone(false);
    this.setMic(false);
    this._emit();
  }

  _build() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = 0;
    // safety: gentle bus compressor + hard ceiling
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.01; comp.release.value = 0.4;
    const ceil = ctx.createWaveShaper(); ceil.curve = softClip(); ceil.oversample = '2x';
    this.master.connect(comp); comp.connect(ceil); ceil.connect(ctx.destination);

    this.bus = ctx.createGain(); this.bus.gain.value = 0.9;
    this.dry = ctx.createGain(); this.dry.gain.value = 0.8;
    this.wet = ctx.createGain(); this.wet.gain.value = this.cfg.reverb;
    this.verb = ctx.createConvolver(); this.verb.buffer = impulse(ctx, 6.5);
    this.bus.connect(this.dry); this.dry.connect(this.master);
    this.bus.connect(this.verb); this.verb.connect(this.wet); this.wet.connect(this.master);

    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0.6;
    this.fft = new Float32Array(this.analyser.frequencyBinCount);

    // the 25 strings, each a stack of partials with slight detune (beating)
    this.voices = [];
    for (let s = 0; s < STRINGS; s++) {
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { pan.pan.value = Math.sin((s / (STRINGS - 1)) * Math.PI * 2) * 0.55; g.connect(pan); pan.connect(this.bus); }
      else g.connect(this.bus);
      const parts = [];
      for (let p = 0; p < PARTIALS; p++) {
        const o = ctx.createOscillator(); o.type = 'sine';
        const pg = ctx.createGain(); pg.gain.value = 0;
        o.connect(pg); pg.connect(g); o.start();
        parts.push({ o, g: pg, det: (Math.random() * 2 - 1) });
      }
      this.voices.push({ g, parts });
    }

    // the resonator bank: outside sound through 25 high-Q band-passes
    this.inBus = ctx.createGain(); this.inBus.gain.value = 1;
    this.inBus.connect(this.analyser);
    this.reso = ctx.createGain(); this.reso.gain.value = 0;
    this.bands = this.freqs.map(() => {
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 55;
      this.inBus.connect(b); b.connect(this.reso); return b;
    });
    this.reso.connect(this.verb); this.reso.connect(this.dry);

    // drone: Úlfur's own harp recording, looped
    this.droneEl = new Audio(); this.droneEl.loop = true; this.droneEl.crossOrigin = 'anonymous'; this.droneEl.preload = 'none';
    if (this.cfg.drone) this.droneEl.src = this.cfg.drone;
    this.droneSrc = ctx.createMediaElementSource(this.droneEl);
    this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0;
    this.droneSrc.connect(this.droneGain); this.droneGain.connect(this.master);
    this.droneSend = ctx.createGain(); this.droneSend.gain.value = 0.6;
    this.droneSrc.connect(this.droneSend); this.droneSend.connect(this.inBus);
    this.droneOn = false;

    this._retune();
  }

  _retune() {
    const t = this.ctx.currentTime;
    this.voices.forEach((v, s) => v.parts.forEach((p, k) => {
      p.o.frequency.setTargetAtTime(this.freqs[s] * (k + 1), t, 0.05);
      p.o.detune.setTargetAtTime(p.det * 9 * this.cfg.beating * (k + 1) ** 0.5, t, 0.05);
    }));
    this.bands.forEach((b, s) => b.frequency.setTargetAtTime(this.freqs[s], t, 0.05));
  }

  /* ── playing ────────────────────────────────────────────────────── */
  /** Press string s with pressure 0…1 (0 releases). */
  touch(s, pressure = 0.5) {
    if (s < 0 || s >= STRINGS) return;
    const fresh = this.press[s] === 0 && pressure > 0;
    this.press[s] = Math.max(0, Math.min(1, pressure));
    // the first contact of a finger gives a small bloom; the magnet does the rest
    if (fresh) this.energy[s] = Math.min(1, this.energy[s] + 0.22 + 0.25 * this.press[s]);
    this.drive[s] = this.press[s] > 0 ? 0.25 + 0.75 * this.press[s] : 0;
    if (this.press[s] > 0) this.glow[s] = Math.max(this.glow[s], 0.35 + 0.65 * this.press[s]);
  }
  release(s) { this.touch(s, 0); }
  releaseAll() { for (let s = 0; s < STRINGS; s++) this.touch(s, 0); }
  /** A short magnetic "kiss": string rises and is let go. */
  strike(s, amount = 0.6) {
    if (s < 0 || s >= STRINGS) return;
    this.energy[s] = Math.min(1, this.energy[s] + amount * 0.6);
    this.harm[s] = 1 + this.cfg.brightness * amount * 2.5;
    this.glow[s] = Math.max(this.glow[s], amount);
  }
  strikeChord(list) { list.forEach(([s, a]) => this.strike(s, a)); }

  async setDrone(on) {
    if (!this.ctx) return;
    this.droneOn = on;
    this.droneGain.gain.setTargetAtTime(on ? this.cfg.droneVolume : 0, this.ctx.currentTime, on ? 1.5 : 0.6);
    if (on) { try { await this.droneEl.play(); } catch (e) { console.warn('drone', e); } }
    else setTimeout(() => { if (!this.droneOn) this.droneEl.pause(); }, 1500);
    this._emit();
  }

  async setMic(on) {
    if (!this.ctx) return;
    if (on && !this.micSrc) {
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
        this.micSrc = this.ctx.createMediaStreamSource(this.micStream);
        this.micGain = this.ctx.createGain(); this.micGain.gain.value = 1.6;
        this.micSrc.connect(this.micGain); this.micGain.connect(this.inBus);
      } catch (e) { console.warn('mic', e); this.micOn = false; this._emit(); return false; }
    }
    if (!on && this.micStream) {
      this.micStream.getTracks().forEach(t => t.stop());
      this.micGain.disconnect(); this.micSrc = null; this.micStream = null;
    }
    this.micOn = on;
    this._emit();
    return true;
  }

  /* ── the frame (control loop, ~60 Hz) ───────────────────────────── */
  _loop(now) {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - (this._last || now)) / 1000); this._last = now;
    if (!this.ctx || dt <= 0) return;
    const c = this.cfg, E = this.energy, K = this.couple;
    const fall = Math.exp(-dt * 6.9 / Math.max(0.3, c.decay));      // −60 dB in `decay` s
    const rise = 1 - Math.exp(-dt / Math.max(0.03, c.attack));

    // outside sound → sympathetic excitation (resonance)
    const listening = this.droneOn || this.micOn;
    let inLevel = 0;
    const sym = new Float32Array(STRINGS);
    if (listening) {
      this.analyser.getFloatFrequencyData(this.fft);
      const hz = this.ctx.sampleRate / this.analyser.fftSize;
      for (let s = 0; s < STRINGS; s++) {
        const bin = Math.round(this.freqs[s] / hz);
        let m = -140; for (let b = bin - 1; b <= bin + 1; b++) m = Math.max(m, this.fft[b] ?? -140);
        const lin = Math.min(1, Math.max(0, (m + 90) / 42));         // −90…−48 dB → 0…1
        sym[s] = lin * lin; inLevel += lin;
      }
      this.reso.gain.setTargetAtTime(c.resonance * (this.micOn ? 0.9 : 0.5), this.ctx.currentTime, 0.2);
    } else this.reso.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);

    // energy flow through the frame
    const flow = new Float32Array(STRINGS);
    if (c.coupling > 0) for (let i = 0; i < STRINGS; i++) {
      const e = E[i]; if (e < 0.002) continue;
      for (let j = 0; j < STRINGS; j++) if (K[i][j]) flow[j] += e * K[i][j];
    }

    let lvl = 0;
    const t = this.ctx.currentTime;
    for (let s = 0; s < STRINGS; s++) {
      const target = this.drive[s];
      if (target > 0) E[s] += (target - E[s]) * rise;
      else E[s] *= fall;
      E[s] += dt * (flow[s] * c.coupling * 0.55 + sym[s] * c.resonance * (this.micOn ? 0.9 : 1.6));
      E[s] = Math.min(1, E[s]) * 0.9995;
      if (E[s] < 1e-4) E[s] = 0;

      // pressure climbs the series: harmonic centre 1…(1+4·brightness)
      const hTarget = this.drive[s] > 0 ? 1 + this.press[s] ** 1.4 * 4 * c.brightness : this.harm[s];
      this.harm[s] += (hTarget - this.harm[s]) * (1 - Math.exp(-dt * 3));
      if (this.drive[s] === 0) this.harm[s] += (1 - this.harm[s]) * dt * 0.08; // free strings sink home

      const v = this.voices[s], amp = E[s] ** 1.6 * 0.42;
      v.g.gain.setTargetAtTime(amp, t, 0.03);
      for (let k = 0; k < PARTIALS; k++) {
        const d = (k + 1) - this.harm[s];
        const w = Math.exp(-d * d / 1.1) / (1 + k * 0.35);
        v.parts[k].g.gain.setTargetAtTime(w, t, 0.06);
      }
      this.glow[s] += (Math.max(E[s], this.press[s]) - this.glow[s]) * (1 - Math.exp(-dt * 8));
      lvl += E[s];
    }
    this.level += (Math.min(1, lvl / 6 + inLevel / 45) - this.level) * (1 - Math.exp(-dt * 6));
  }

  /* ── shareable chords ───────────────────────────────────────────── */
  snapshot() {
    return Array.from(this.glow).map((g, s) => [s, Math.round(Math.max(g, this.energy[s]) * 9)]).filter(([, a]) => a > 0);
  }
  static encode(chord) { return chord.map(([s, a]) => s.toString(36) + a).join(''); }
  static decode(str = '') {
    const out = []; const re = /([0-9a-o])([1-9])/g; let m;
    while ((m = re.exec(str))) out.push([parseInt(m[1], 36), +m[2] / 9]);
    return out.filter(([s]) => s < STRINGS);
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit() { this.listeners.forEach(fn => fn(this)); }
}

/* ── helpers ──────────────────────────────────────────────────────── */
export function parseTuning(text, root = 49) {
  return String(text).split(/[\s,;]+/).filter(Boolean).map(tok => {
    if (/c$/i.test(tok)) return root * 2 ** (parseFloat(tok) / 1200);
    if (tok.includes('/')) { const [a, b] = tok.split('/').map(Number); return root * a / b; }
    return parseFloat(tok);
  }).filter(f => f > 10 && f < 12000);
}

function impulse(ctx, seconds) {
  const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.45 * t);       // darker as it fades
      d[i] = lp * Math.pow(1 - t, 2.6) * (i < rate * 0.012 ? i / (rate * 0.012) : 1);
    }
  }
  return buf;
}

function softClip() {
  const n = 2048, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 1.2) / Math.tanh(1.2) * 0.96; }
  return c;
}

export const HARP = new Segulharpa();
window.HARP = HARP;

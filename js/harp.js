/* ════════════════════════════════════════════════════════════════════
   SEGULHARPA — a web model of Úlfur Hansson's electromagnetic harp
   ────────────────────────────────────────────────────────────────────
   The sound is a physical model (js/harp-worklet.js): 25 steel strings
   as waveguides, each with a magnetic sustainer that chooses a harmonic
   by pressure, all standing on one bridge and one wooden body — so
   strings ring in sympathy with each other and with outside sound.
   This file is the hand on the instrument: touch, release, kiss, damp.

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
  coupling: 0.5,        // 0…1 how much the bridge carries between strings (sympathetic ringing)
  harmonics: 5,         // highest harmonic reached at full pressure
  brightness: 0.5,      // 0…1 how hard the magnets saturate (overtones)
  beating: 0.5,         // 0…1 detune between a string's two planes (slow shimmer)
  stiffness: 0.25,      // 0…1 steel stiffness: partials stretch a little sharp
  body: 0.5,            // 0…1 the wooden body's own voice
  reverb: 0.55,         // 0…1 wet
  volume: 0.7,
  drone: 'media/harp_drones.mp3',
  droneVolume: 0.55,
  resonance: 0.5,       // 0…1 how strongly outside sound makes strings ring
  dream: true,          // the harp plays itself, quietly, when left alone with sound on
};

export class Segulharpa {
  constructor() {
    this.cfg = { ...DEFAULTS };
    this.energy = new Float32Array(STRINGS);    // what you hear (0…1), measured in the model
    this.glow = new Float32Array(STRINGS);      // what you see (smoothed energy + touch)
    this.press = new Float32Array(STRINGS);     // current pressure (0…1)
    this.harm = new Float32Array(STRINGS).fill(1); // harmonic each magnet is tuned to
    this.level = 0; this.inLevel = 0;
    this.listeners = new Set();
    this.taps = new Set();                      // event listeners: recorder, visuals
    this.ctx = null; this.node = null;
    this.on = false;
    this.freqs = this.computeFreqs();
    this._sent = new Float32Array(STRINGS).fill(-1);
    this._raf = 0; this._last = 0;
    this._loop = this._loop.bind(this);
  }

  /* ── setup ──────────────────────────────────────────────────────── */
  configure(cfg = {}) {
    this.cfg = { ...DEFAULTS, ...cfg };
    this.freqs = this.computeFreqs();
    this._push();
    if (this.droneEl) {
      const want = new URL(this.cfg.drone || '', document.baseURI).href;
      if (this.cfg.drone && this.droneEl.src !== want && !this.droneEl.src.startsWith('blob:')) this.droneEl.src = want;
      this.droneGain.gain.setTargetAtTime(this.droneOn ? this.cfg.droneVolume : 0, this.ctx.currentTime, 0.4);
    }
    if (this.ctx) {
      this.wet.gain.setTargetAtTime(this.cfg.reverb, this.ctx.currentTime, 0.2);
      this.master.gain.setTargetAtTime(this.on ? this.cfg.volume : 0, this.ctx.currentTime, 0.2);
    }
    this._emit();
  }
  _push() {
    if (!this.node) return;
    const c = this.cfg;
    this.node.port.postMessage({ type: 'params', p: {
      decay: +c.decay, attack: +c.attack, coupling: +c.coupling, beating: +c.beating, stiffness: +c.stiffness,
      body: +c.body, resonance: +c.resonance, brightness: +c.brightness } });
    this.node.port.postMessage({ type: 'tune', freqs: this.freqs });
  }

  computeFreqs() {
    const c = this.cfg;
    if (c.tuning === 'custom' && c.custom) {
      const list = parseTuning(c.custom, c.root);
      if (list.length) { while (list.length < STRINGS) list.push(list[list.length - 1] * 2); return list.slice(0, STRINGS); }
    }
    return (TUNINGS[c.tuning] || TUNINGS.harmonic)(+c.root || 49);
  }

  /** Which simple ratio links two strings (for drawing and for the dreaming harp). */
  kinship(i, j) {
    const r = this.freqs[j] / this.freqs[i];
    let best = 0;
    for (let m = 1; m <= 6; m++) for (let n = 1; n <= 8; n++) {
      const cents = Math.abs(1200 * Math.log2(r / (n / m)));
      if (cents < 25) best = Math.max(best, (1 - cents / 25) / (n * m));
    }
    return best;
  }

  async start() {
    if (!this.ctx) await this._build();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.on = true;
    this.master.gain.setTargetAtTime(this.cfg.volume, this.ctx.currentTime, 0.3);
    if (!this._raf) this._raf = requestAnimationFrame(this._loop);
    this._emit();
  }

  stop() {
    this.on = false;
    this.releaseAll();
    if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    this.setDrone(false);
    this.setMic(false);
    this._emit();
  }

  async _build() {
    if (this._building) return this._building;
    this._building = (async () => {
      const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      await ctx.audioWorklet.addModule(new URL('./harp-worklet.js?v=20261207172601', import.meta.url));
      this.master = ctx.createGain(); this.master.gain.value = 0;
      // safety: bus compressor + soft ceiling
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.008; comp.release.value = 0.35;
      const ceil = ctx.createWaveShaper(); ceil.curve = softClip(); ceil.oversample = '2x';
      this.master.connect(comp); comp.connect(ceil); ceil.connect(ctx.destination);
      this.out = ceil;                                 // recorder taps here

      this.node = new AudioWorkletNode(ctx, 'segulharpa', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      this.node.port.onmessage = e => {
        const d = e.data;
        for (let s = 0; s < STRINGS; s++) this.energy[s] = d[s];
        this.inLevel = d[STRINGS];
      };
      this.bus = ctx.createGain(); this.bus.gain.value = 1;
      this.dry = ctx.createGain(); this.dry.gain.value = 0.85;
      this.wet = ctx.createGain(); this.wet.gain.value = this.cfg.reverb;
      this.verb = ctx.createConvolver(); this.verb.buffer = impulse(ctx, 6.5);
      this.node.connect(this.bus);
      this.bus.connect(this.dry); this.dry.connect(this.master);
      this.bus.connect(this.verb); this.verb.connect(this.wet); this.wet.connect(this.master);

      // outside sound goes into the bridge
      this.inBus = ctx.createGain(); this.inBus.gain.value = 1;
      this.inBus.connect(this.node);

      // drone: Úlfur's own harp recording, looped; heard directly and sent into the strings
      this.droneEl = new Audio(); this.droneEl.loop = true; this.droneEl.crossOrigin = 'anonymous'; this.droneEl.preload = 'none';
      if (this.cfg.drone) this.droneEl.src = this.cfg.drone;
      this.droneSrc = ctx.createMediaElementSource(this.droneEl);
      this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0;
      this.droneSrc.connect(this.droneGain); this.droneGain.connect(this.master);
      this.droneSend = ctx.createGain(); this.droneSend.gain.value = 0;
      this.droneSrc.connect(this.droneSend); this.droneSend.connect(this.inBus);
      this.droneOn = false;
      this.ctx = ctx;
      this._push();
    })();
    return this._building;
  }

  /* ── playing ────────────────────────────────────────────────────── */
  /** Harmonic chosen by a pressure 0…1. */
  harmonicFor(p) { const H = Math.max(1, +this.cfg.harmonics || 5); return 1 + Math.min(H - 1, Math.floor(Math.pow(p, 1.35) * H * 0.999)); }

  /** Press string s with pressure 0…1 (0 releases). Optional h forces a harmonic. */
  touch(s, pressure = 0.5, h) {
    if (s < 0 || s >= STRINGS) return;
    const p = Math.max(0, Math.min(1, pressure));
    this.press[s] = p;
    const hh = p > 0 ? (h || this.harmonicFor(p)) : this.harm[s];
    this.harm[s] = hh;
    const amp = p > 0 ? 0.35 + 0.65 * p : 0;
    const key = amp ? Math.round(amp * 20) + hh * 100 : 0;
    if (this._sent[s] !== key) {
      this._sent[s] = key;
      this.node?.port.postMessage({ type: 'touch', s, amp, h: hh });
      this._tap(p > 0 ? 't' : 'r', s, p, hh);
    }
    if (p > 0) this.glow[s] = Math.max(this.glow[s], 0.3 + 0.6 * p);
  }
  release(s) { this.touch(s, 0); }
  releaseAll() { for (let s = 0; s < STRINGS; s++) if (this.press[s] > 0 || this._sent[s] > 0) this.touch(s, 0); }
  /** A short magnetic kiss: the string is excited and let go. */
  strike(s, amount = 0.6, h) {
    if (s < 0 || s >= STRINGS) return;
    const hh = h || (amount > 0.85 ? 2 : 1);
    this.node?.port.postMessage({ type: 'kiss', s, amp: Math.min(1, amount), h: hh });
    this._tap('k', s, amount, hh);
    this.glow[s] = Math.max(this.glow[s], amount);
  }
  strikeChord(list) { list.forEach(([s, a]) => this.strike(s, a)); }
  /** The magnet as a brake: stops a string. */
  damp(s) { this.press[s] = 0; this._sent[s] = 0; this.node?.port.postMessage({ type: 'damp', s }); this._tap('d', s, 0, 1); }

  async setDrone(on) {
    if (!this.ctx) return;
    this.droneOn = on;
    const t = this.ctx.currentTime;
    this.droneGain.gain.setTargetAtTime(on ? this.cfg.droneVolume : 0, t, on ? 1.5 : 0.6);
    this.droneSend.gain.setTargetAtTime(on ? 0.8 : 0, t, on ? 1.5 : 0.6);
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
        this.micGain = this.ctx.createGain(); this.micGain.gain.value = 2.2;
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

  /* ── what you see (~60 Hz) ──────────────────────────────────────── */
  _loop(now) {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - (this._last || now)) / 1000); this._last = now;
    if (!this.ctx || dt <= 0) return;
    let lvl = 0;
    const k = 1 - Math.exp(-dt * 9);
    for (let s = 0; s < STRINGS; s++) {
      const e = Math.min(1, this.energy[s]);
      this.glow[s] += (Math.max(e, this.press[s] * 0.5) - this.glow[s]) * k;
      lvl += e * e;
    }
    this.level += (Math.min(1, Math.sqrt(lvl) / 2.2 + this.inLevel * 0.3) - this.level) * (1 - Math.exp(-dt * 6));
  }

  /* ── listeners ──────────────────────────────────────────────────── */
  tap(fn) { this.taps.add(fn); return () => this.taps.delete(fn); }
  _tap(kind, s, v, h) { if (this.taps.size) for (const fn of this.taps) fn(kind, s, v, h); }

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

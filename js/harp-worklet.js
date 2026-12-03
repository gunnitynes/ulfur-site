/* ════════════════════════════════════════════════════════════════════
   SEGULHARPA — physical model (AudioWorklet)
   ────────────────────────────────────────────────────────────────────
   Each of the 25 strings is two digital waveguides (the two planes a
   steel string vibrates in, slightly detuned → the slow beating of a
   real string). A magnet sits under every string. It is a *sustainer*:
   it listens to its own string through a band-pass tuned to one
   harmonic and pushes the string back in phase. Whatever harmonic the
   band-pass is set to is the one that blooms — so pressure on a sensor
   chooses a harmonic, exactly like the instrument (and like an e-bow).
   An automatic gain keeps each magnet from running away.

   All strings stand on one bridge. Whatever the bridge carries goes
   into a small wooden body (a few resonant modes) and back into every
   string, so strings tuned near each other's partials begin to ring on
   their own. Outside sound (drone, microphone, a file) also enters the
   bridge — sympathetic resonance is not faked, it happens.
   ════════════════════════════════════════════════════════════════════ */

const N = 25;
const SIZE = 8192;                      // delay buffer (≥ fs / 10 Hz)

class Line {                            // one polarisation of one string
  constructor() { this.buf = new Float32Array(SIZE); this.w = 0; this.z = 0; this.ap = 0; this.apx = 0; }
}

class Str {
  constructor(i) {
    this.i = i;
    this.a = new Line(); this.b = new Line();
    this.f = 110; this.La = 400; this.Lb = 400; this.g = 0.999; this.damp = 0.2;
    this.h = 1;                         // harmonic the magnet is tuned to
    this.target = 0;                    // magnet: wanted amplitude (0 = off)
    this.env = 0; this.hEnv = 0;
    // band-pass (RBJ, constant 0 dB peak) state
    this.b0 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
    this.out = 0; this.gc = 0.001; this.lossH = 0.01; this.sleep = true; this.seed = 0; this.kiss = 0;
    this.pan = Math.sin(i / (N - 1) * Math.PI * 2) * 0.6;
  }
}

class Segulharpa extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fs = sampleRate;
    this.s = Array.from({ length: N }, (_, i) => new Str(i));
    this.p = { decay: 7, attack: 0.45, coupling: 0.5, beating: 0.5, stiffness: 0.2, body: 0.5, resonance: 0.5, brightness: 0.5, drive: 0.7 };
    // body: a handful of wooden modes (Hz, Q, gain)
    this.body = [[98, 9, 1], [187, 11, .8], [262, 14, .7], [398, 16, .5], [612, 18, .35], [911, 22, .25]].map(([f, q, g]) => this.bp(f, q, g));
    this.bridgeLP = 0; this.inLevel = 0; this.inEnv = 0;
    this.frame = 0;
    this.rng = 22222;
    this.port.onmessage = e => this.msg(e.data);
  }

  rand() { this.rng = (this.rng * 1664525 + 1013904223) >>> 0; return this.rng / 2147483648 - 1; }

  bp(f, q, gain) {
    const w = 2 * Math.PI * f / this.fs, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    return { b0: al / a0 * gain, b2: -al / a0 * gain, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }

  msg(m) {
    if (m.type === 'tune') { m.freqs.forEach((f, i) => this.tune(this.s[i], f)); }
    else if (m.type === 'params') { Object.assign(this.p, m.p); this.s.forEach(s => this.tune(s, s.f)); }
    else if (m.type === 'touch') {
      const s = this.s[m.s]; if (!s) return;
      const fresh = s.target === 0 && m.amp > 0;
      s.target = m.amp; s.sleep = false;
      if (m.h !== s.h) { s.h = m.h; this.setBP(s); }
      if (fresh) s.seed = Math.round(this.fs * 0.03);           // a breath of noise to start the loop
    }
    else if (m.type === 'kiss') {                                  // a short touch: excite and let go
      const s = this.s[m.s]; if (!s) return;
      s.sleep = false; s.kiss = Math.round(this.fs * (0.05 + m.amp * 0.22));
      s.kissAmp = m.amp; if (m.h && m.h !== s.h) { s.h = m.h; this.setBP(s); }
      this.excite(s, m.amp);
    }
    else if (m.type === 'damp') { const s = this.s[m.s]; if (s) { s.target = 0; s.dampT = Math.round(this.fs * 0.25); } }
  }

  tune(s, f) {
    f = Math.max(20, Math.min(this.fs / 6, f));
    s.f = f;
    const p = this.p, fs = this.fs;
    // loss per period from the decay time; higher harmonics die a little faster (damp)
    s.g = Math.pow(10, -3 / (f * Math.max(0.3, p.decay)));
    s.gc = 1 - s.g;
    s.damp = 0.06 + 0.28 * (1 - Math.min(1, f / 2500));        // two-point low-pass weight
    s.ap = -0.15 * p.stiffness * Math.min(1, f / 400);          // dispersion allpass: steel stiffness
    const apDelay = (1 - s.ap) / (1 + s.ap);
    const base = fs / f - s.damp - apDelay;
    const det = 1 + p.beating * 0.0011 * (0.6 + 0.4 * Math.sin(s.i * 2.3));  // ~2 cents at full
    s.La = Math.max(2, Math.min(SIZE - 4, base));
    s.Lb = Math.max(2, Math.min(SIZE - 4, (fs / (f * det)) - s.damp - apDelay));
    this.setBP(s);
  }

  setBP(s) {
    const fc = Math.min(this.fs * 0.45, s.f * s.h);
    const q = 6 + 6 * Math.min(1, s.h / 4);
    const w = 2 * Math.PI * fc / this.fs, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    s.b0 = al / a0; s.b2 = -al / a0; s.a1 = -2 * Math.cos(w) / a0; s.a2 = (1 - al) / a0;
    // how much the loop loses per pass at that harmonic: the magnet must at least replace it
    // (loss filter × linear-interpolation smoothing, both low-passes)
    const d = s.damp, fr = s.La - Math.floor(s.La);
    const m1 = Math.hypot((1 - d) + d * Math.cos(w), d * Math.sin(w));
    const m2 = Math.hypot((1 - fr) + fr * Math.cos(w), fr * Math.sin(w));
    s.lossH = Math.max(0, 1 - s.g * m1 * m2);
  }

  excite(s, amp) {                      // soft, band-limited burst written into both lines
    const L = Math.floor(s.La), a = s.a, b = s.b;
    let lp = 0;
    const k = 0.12 + 0.5 * this.p.brightness * amp;
    for (let n = 0; n < L; n++) {
      lp += (this.rand() - lp) * k;
      const win = Math.sin(Math.PI * n / L);
      const v = lp * win * amp * 0.22;
      const ia = (a.w - n + SIZE) & (SIZE - 1), ib = (b.w - n + SIZE) & (SIZE - 1);
      a.buf[ia] += v; b.buf[ib] += v * 0.35;
    }
  }

  read(line, L) {                       // fractional read, linear
    const r = line.w - L, i = Math.floor(r), fr = r - i;
    const i0 = (i + SIZE) & (SIZE - 1), i1 = (i0 + 1) & (SIZE - 1);
    return line.buf[i0] * (1 - fr) + line.buf[i1] * fr;
  }

  process(inputs, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || out[0];
    const inp = inputs[0] && inputs[0][0];
    const n = L.length, p = this.p, S = this.s, fs = this.fs;
    const couple = 0.3 * p.coupling, inGain = 8 * p.resonance;
    const atk = Math.max(0.03, p.attack);
    let bridgeIn = this.bridgeLP;
    // levels
    for (let k = 0; k < n; k++) {
      // ── input (drone / mic / file) and the bridge feedback through the body
      const x = inp ? inp[k] : 0;
      this.inEnv += (Math.abs(x) - this.inEnv) * 0.0005;
      let bodyOut = 0;
      for (let m = 0; m < this.body.length; m++) {
        const f = this.body[m];
        const y = f.b0 * bridgeIn + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
        f.x2 = f.x1; f.x1 = bridgeIn; f.y2 = f.y1; f.y1 = y;
        bodyOut += y;
      }
      // each string takes the bridge in proportion to its own loss (1-g):
      // at resonance it then answers with gain ≈ X, whatever its decay → always stable
      const feed = bodyOut * couple + x * inGain;
      const awake = Math.abs(feed) > 1e-7;

      let sumL = 0, sumR = 0, bridge = 0;
      for (let j = 0; j < N; j++) {
        const s = S[j];
        if (s.sleep && !awake) continue;
        const a = s.a, b = s.b;
        // read both planes
        const ya = this.read(a, s.La), yb = this.read(b, s.Lb);
        const y = ya + yb * 0.7;

        // magnet: band-pass on its own string → push back in phase
        const bpY = s.b0 * y + s.b2 * s.x2 - s.a1 * s.y1 - s.a2 * s.y2;
        s.x2 = s.x1; s.x1 = y; s.y2 = s.y1; s.y1 = bpY;
        s.hEnv += (Math.abs(bpY) - s.hEnv) * 0.002;
        s.env += (Math.abs(y) - s.env) * 0.0015;
        let drive = 0;
        let tgt = s.target;
        if (s.kiss > 0) { s.kiss--; tgt = Math.max(tgt, s.kissAmp * 0.6); }
        if (tgt > 0) {
          // loop gain needed to grow e-fold in attack/9 seconds, scaled per period
          const gmax = Math.min(0.4, s.lossH * 1.8 + 9 / (atk * s.f) * (0.4 + p.drive));
          const err = (tgt * 0.3 - s.hEnv * 1.6) / (tgt * 0.3);
          const gfb = gmax * Math.max(-0.4, Math.min(1, err));
          // the magnet saturates: a soft square push → overtones (brightness)
          const amp = s.hEnv * 1.57 + 1e-5, kk = 0.4 + p.brightness * 3.6;
          drive = gfb * amp * Math.tanh(bpY / amp * kk) / Math.tanh(kk);
          // asymmetry (the magnet pulls, never pushes) → even partials too
          drive += gfb * amp * 0.25 * p.brightness * (Math.abs(bpY / amp) - 0.64);
          if (s.seed > 0) { s.seed--; drive += this.rand() * 0.0025 * tgt; }
        } else if (s.dampT > 0) {       // magnet used as a brake
          s.dampT--; drive = -bpY * 0.02;
        }

        // loss filter + dispersion, write back
        let fa = s.g * ((1 - s.damp) * ya + s.damp * a.z); a.z = ya;
        let fb = s.g * 0.9996 * ((1 - s.damp) * yb + s.damp * b.z); b.z = yb;
        // stiffness allpass on plane a
        const apo = s.ap * fa + a.apx - s.ap * a.ap; a.apx = fa; a.ap = apo; fa = apo;
        // planes exchange a little energy at the bridge (beating, two-stage decay)
        const ex = (fa - fb) * 0.0012;
        const fd = feed * s.gc;
        a.buf[a.w] = fa - ex + drive + fd;
        b.buf[b.w] = fb + ex + drive * 0.25 + fd * 0.6;
        a.w = (a.w + 1) & (SIZE - 1); b.w = (b.w + 1) & (SIZE - 1);

        s.out = y;
        bridge += y;
        sumL += y * (0.5 - s.pan * 0.5); sumR += y * (0.5 + s.pan * 0.5);
        if (!awake && s.target === 0 && s.kiss <= 0 && s.env < 2e-6 && Math.abs(y) < 1e-5) {
          s.sleep = true; s.env = 0; s.hEnv = 0;
          a.buf.fill(0); b.buf.fill(0);
        }
      }
      this.bridgeLP += (bridge - this.bridgeLP) * 0.35;
      bridgeIn = this.bridgeLP;
      const body = bodyOut * 0.6 * p.body;
      L[k] = (sumL + body) * 1.5;
      R[k] = (sumR + body) * 1.5;
    }

    // report energies ~ 60 times a second
    if ((this.frame++ & 3) === 0) {
      const e = new Float32Array(N + 2);
      for (let j = 0; j < N; j++) e[j] = S[j].sleep ? 0 : Math.min(1.2, S[j].env * 5);
      e[N] = Math.min(1, this.inEnv * 14);
      e[N + 1] = currentTime;
      this.port.postMessage(e, [e.buffer]);
    }
    return true;
  }
}

registerProcessor('segulharpa', Segulharpa);

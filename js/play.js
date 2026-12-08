/* ════════════════════════════════════════════════════════════════════
   PLAY — what happens around the instrument
   · Phrase   record what a hand does (not the sound) and leave it in a
              link: whoever opens it watches the harp play it back.
   · Tape     record the actual sound and download it.
   · Dream    left alone, the harp plays itself: it follows the ratios
              between its own strings, quietly, like an installation.
   · MIDI     play it from a keyboard or controller (velocity = pressure,
              aftertouch / mod wheel climb the harmonics, pedal holds).
   ════════════════════════════════════════════════════════════════════ */

import { HARP, STRINGS } from './harp.js?v=20261208094216';

/* ── Phrase: a performance as a list of events ───────────────────── */
export const Phrase = {
  rec: null, playing: null, max: 90,
  record() {
    // over a running loop the new playing is laid on top of it (a layer)
    const over = this.playing?.loop ? this.playing : null;
    if (!over) this.stopPlay();
    const t0 = performance.now(), ev = [];
    // whatever is already held is the opening state
    if (!over) for (let s = 0; s < STRINGS; s++) if (HARP.press[s] > 0) ev.push([0, 't', s, HARP.press[s], HARP.harm[s]]);
    const off = HARP.tap((k, s, v, h) => {
      if (this._auto || Dream.acting) return;      // only your hands, never the playback
      const t = over ? (performance.now() - over.start) % over.ph.dur : performance.now() - t0;
      if (!over && t > this.max * 1000) return this.stop();
      ev.push([t, k, s, v, h]);
    });
    this.rec = { t0, ev, off, over };
    return this.rec;
  },
  stop() {
    if (!this.rec) return null;
    const { ev, off, t0, over } = this.rec; off(); this.rec = null;
    return this.last = this._finish(ev, t0, over);
  },
  _finish(ev, t0, over) {
    if (over) {
      // a layer: whatever is still held lets go here, then it joins the loop
      const now = (performance.now() - over.start) % over.ph.dur;
      for (let s = 0; s < STRINGS; s++) if (HARP.press[s] > 0) ev.push([now, 'r', s, 0, 1]);
      const ph = { ev: [...(over.next || over.ph).ev, ...ev].sort((a, b) => a[0] - b[0]), dur: over.ph.dur };
      over.next = ph;                                   // takes over at the next turn of the loop
      return ph;
    }
    const dur = performance.now() - t0;
    for (let s = 0; s < STRINGS; s++) if (HARP.press[s] > 0) ev.push([dur, 'r', s, 0, 1]);
    return ev.length ? { ev, dur } : null;
  },
  /** play once, or (loop) round and round on the phrase's own length */
  async play(ph, onEnd, loop = false, onTurn) {
    this.stopPlay();
    if (!HARP.on) await HARP.start();
    let i = 0;
    const me = this.playing = { timer: 0, loop, ph, start: performance.now(), turns: 0 };
    const step = () => {
      if (this.playing !== me) return;
      const t = performance.now() - me.start;
      this._auto = true;
      try {
        while (i < me.ph.ev.length && me.ph.ev[i][0] <= t) {
          const [, k, s, v, h] = me.ph.ev[i++];
          if (k === 't') HARP.touch(s, v, h);
          else if (k === 'r') HARP.release(s);
          else if (k === 'k') HARP.strike(s, v, h);
          else if (k === 'd') HARP.damp(s);
        }
      } finally { this._auto = false; }
      if (i >= me.ph.ev.length) {
        if (!loop) { this.playing = null; HARP.releaseAll(); onEnd && onEnd(); return; }
        // round again exactly one phrase-length after this turn began
        if (t >= me.ph.dur) {
          me.start += me.ph.dur; i = 0; me.turns++;
          if (me.next) { me.ph = me.next; me.next = null; }
          onTurn && onTurn(me);
          return step();
        }
        me.timer = setTimeout(step, Math.max(4, Math.min(40, me.ph.dur - t)));
        return;
      }
      me.timer = setTimeout(step, Math.max(4, Math.min(40, me.ph.ev[i][0] - t)));
    };
    step();
  },
  stopPlay() { if (this.playing) { clearTimeout(this.playing.timer); this.playing = null; HARP.releaseAll(); } if (this.rec?.over) this.stop(); },

  /* text form: one event = Δtime(10 ms, base36) KIND string(base36) pressure(0-9) harmonic */
  async encode(ph) {
    let last = 0;
    const txt = ph.ev.map(([t, k, s, v, h]) => {
      const q = Math.round(t / 10), d = q - last; last = q;
      return d.toString(36) + k.toUpperCase() + s.toString(36) + Math.round(v * 9) + (h || 1).toString(36);
    }).join('.');
    return 'p' + await pack(txt);
  },
  async decode(code) {
    try {
      const txt = code[0] === 'p' ? await unpack(code.slice(1)) : code;
      let t = 0; const ev = [];
      for (const tok of txt.split('.')) {
        const m = tok.match(/^([0-9a-z]+)([TRKD])([0-9a-o])(\d)([0-9a-z])$/); if (!m) continue;
        t += parseInt(m[1], 36) * 10;
        ev.push([t, m[2].toLowerCase(), parseInt(m[3], 36), +m[4] / 9, parseInt(m[5], 36)]);
      }
      return ev.length ? { ev, dur: t } : null;
    } catch (e) { console.warn('phrase', e); return null; }
  },
};

async function pack(txt) {
  if (!window.CompressionStream) return 'r' + b64(new TextEncoder().encode(txt));
  const cs = new Blob([txt]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'z' + b64(new Uint8Array(await new Response(cs).arrayBuffer()));
}
async function unpack(s) {
  const bytes = unb64(s.slice(1));
  if (s[0] === 'r') return new TextDecoder().decode(bytes);
  const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(ds).text();
}
function b64(u8) { let s = ''; u8.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64(s) { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); }

/* ── Tape: the sound itself ──────────────────────────────────────── */
export const Tape = {
  mr: null, chunks: [],
  async start() {
    if (!HARP.on) await HARP.start();
    const dest = HARP.ctx.createMediaStreamDestination();
    HARP.out.connect(dest);
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    this.chunks = [];
    this.mr = new MediaRecorder(dest.stream, type ? { mimeType: type, audioBitsPerSecond: 192000 } : {});
    this.mr.ondataavailable = e => e.data.size && this.chunks.push(e.data);
    this.dest = dest; this.t0 = Date.now();
    this.mr.start(500);
  },
  stop() {
    return new Promise(res => {
      if (!this.mr) return res(null);
      this.mr.onstop = () => {
        HARP.out.disconnect(this.dest);
        const blob = new Blob(this.chunks, { type: this.mr.mimeType || 'audio/webm' });
        this.mr = null;
        res(blob);
      };
      this.mr.stop();
    });
  },
  save(blob) {
    const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `segulharpa-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
};

/* ── Dream: the harp plays itself ────────────────────────────────── */
export const Dream = {
  on: false, acting: false, held: new Map(), timer: 0, idleT: 0, lastHuman: performance.now(),
  listeners: new Set(),
  start() { if (this.on) return; this.on = true; this._emit(); this._next(800); },
  stop() {
    if (!this.on) return;
    this.on = false; clearTimeout(this.timer);
    this.acting = true; for (const s of this.held.keys()) HARP.release(s); this.acting = false;
    this.held.clear(); this._emit();
  },
  toggle() { this.on ? this.stop() : this.start(); },
  onChange(fn) { this.listeners.add(fn); },
  _emit() { this.listeners.forEach(f => f(this.on)); },
  /** call on any human input */
  human() { this.lastHuman = performance.now(); if (this.on && this.auto) { this.auto = false; this.stop(); } },
  /** auto-dream after a long quiet, if allowed */
  watch() {
    clearInterval(this.idleT);
    this.idleT = setInterval(() => {
      if (!HARP.on || this.on || !HARP.cfg.dream || document.hidden) return;
      if (performance.now() - this.lastHuman > 60000) { this.auto = true; this.start(); }
    }, 3000);
  },
  _next(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this._step(), ms); },
  _step() {
    if (!this.on || !HARP.on) return;
    this.acting = true;
    const now = performance.now();
    // let go of strings whose time is up
    for (const [s, h] of this.held) if (now > h.until) { HARP.release(s); this.held.delete(s); }
    // climb: held strings sometimes press harder (a harmonic blooms)
    for (const [s, h] of this.held) {
      if (Math.random() < 0.25) { h.p = Math.min(0.85, h.p + 0.12 + Math.random() * 0.2); HARP.touch(s, h.p); }
    }
    // pick a new string, related to what is ringing
    if (this.held.size < 3) {
      let best = -1, bw = 0;
      const ringing = [...Array(STRINGS).keys()].filter(s => HARP.energy[s] > 0.08 || this.held.has(s));
      for (let j = 0; j < STRINGS; j++) {
        if (this.held.has(j)) continue;
        let w = ringing.length ? 0 : (j < 12 ? 1 : 0.4);
        for (const i of ringing) w += HARP.kinship(i, j);
        w = w * (0.4 + Math.random());
        if (w > bw) { bw = w; best = j; }
      }
      if (best >= 0) {
        const p = 0.05 + Math.random() * 0.22;
        this.held.set(best, { p, until: now + 3500 + Math.random() * 9000 });
        HARP.touch(best, p);
      }
    }
    // now and then, a kiss on a distant string
    if (Math.random() < 0.18) HARP.strike(Math.floor(Math.random() * STRINGS), 0.18 + Math.random() * 0.25);
    this.acting = false;
    this._next(1300 + Math.random() * 3800);
  },
};

/* ── MIDI ─────────────────────────────────────────────────────────── */
export const Midi = {
  on: false, access: null, held: new Map(), pedal: false, pending: new Set(), mod: 0,
  supported: () => !!navigator.requestMIDIAccess,
  async enable() {
    if (this.access) return true;
    try { this.access = await navigator.requestMIDIAccess(); } catch (e) { console.warn('midi', e); return false; }
    const bind = () => this.access.inputs.forEach(inp => { inp.onmidimessage = e => this.msg(e.data); });
    bind(); this.access.onstatechange = bind;
    this.on = true;
    return true;
  },
  inputs() { return this.access ? [...this.access.inputs.values()].map(i => i.name) : []; },
  stringFor(note) {
    const f = 440 * 2 ** ((note - 69) / 12);
    let best = 0, bd = 1e9;
    HARP.freqs.forEach((fs, s) => {
      for (let k = -3; k <= 3; k++) {
        const d = Math.abs(1200 * Math.log2(f / (fs * 2 ** k))) + Math.abs(k) * 160;
        if (d < bd) { bd = d; best = s; }
      }
    });
    return best;
  },
  async msg([st, a, b]) {
    const cmd = st & 0xf0;
    Dream.human();
    if (!HARP.on) await HARP.start();
    if (cmd === 0x90 && b > 0) {
      const s = this.stringFor(a), p = 0.12 + 0.6 * (b / 127);
      this.held.set(a, { s, p }); this.pending.delete(a);
      HARP.touch(s, Math.min(1, p + this.mod));
    } else if (cmd === 0x80 || (cmd === 0x90 && b === 0)) {
      if (this.pedal) { this.pending.add(a); return; }
      const h = this.held.get(a); if (h) { HARP.release(h.s); this.held.delete(a); }
    } else if (cmd === 0xb0 && a === 64) {
      this.pedal = b >= 64;
      if (!this.pedal) { for (const n of this.pending) { const h = this.held.get(n); if (h) { HARP.release(h.s); this.held.delete(n); } } this.pending.clear(); }
    } else if (cmd === 0xb0 && a === 1) {
      this.mod = b / 127 * 0.8;
      for (const h of this.held.values()) HARP.touch(h.s, Math.min(1, h.p + this.mod));
    } else if (cmd === 0xd0) {
      for (const h of this.held.values()) HARP.touch(h.s, Math.min(1, h.p + a / 127 * 0.8));
    } else if (cmd === 0xa0) {
      const h = this.held.get(a); if (h) HARP.touch(h.s, Math.min(1, h.p + b / 127 * 0.8));
    } else if (cmd === 0xb0 && (a === 120 || a === 123)) {
      this.held.clear(); HARP.releaseAll();
    }
  },
};

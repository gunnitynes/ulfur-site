/* ════════════════════════════════════════════════════════════════════
   TUNE — the site's small record player. It sits in the header before
   the links and lives outside the pages, so a song that is playing goes
   on playing from page to page until it is stopped. When a song ends the
   next one starts. Names in a track list that match a song play it.
   Songs are uploaded in the studio (Site → Music): site.music = [{title, src}].
   ════════════════════════════════════════════════════════════════════ */

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/<[^>]+>|\*/g, '').toLowerCase().replace(/[^a-z0-9þðæö]+/g, ' ').trim();

export const TUNE = {
  list: [], i: 0, el: null, key: '', site: [], album: null,
  a: Object.assign(new Audio(), { preload: 'none' }),

  /** the player's element: built once, put back into the header by every redraw */
  node() {
    if (this.el) return this.el;
    const d = this.el = document.createElement('div');
    d.id = 'tune'; d.hidden = true;
    d.innerHTML = '<button class="tp" type="button" aria-label="Play"><i></i><span class="tt"></span></button>'
      + '<button class="tn" type="button" aria-label="Next song" title="next">›</button>'
      + '<span class="tb" aria-hidden="true"><i></i></span>';
    d.querySelector('.tp').onclick = () => this.toggle();
    d.querySelector('.tn').onclick = () => this.next();
    d.querySelector('.tb').onclick = e => {           // the line is the song: click to move in it
      const r = e.currentTarget.getBoundingClientRect(), a = this.a;
      if (a.duration) a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * a.duration;
    };
    const a = this.a;
    a.addEventListener('timeupdate', () => this._bar());
    a.addEventListener('ended', () => this.next(true));
    for (const ev of ['play', 'pause', 'emptied']) a.addEventListener(ev, () => this._show());
    return d;
  },

  /** the playlist from the site's data; a song that is playing is kept */
  set(music) {
    const list = (music || []).filter(m => m && m.src);
    this.site = list;
    if (this.album) return;                 // an album is loaded: it keeps the player until it ends or is let go
    const key = JSON.stringify(list);
    if (key === this.key) return;
    this.key = key;
    const cur = this.list[this.i]?.src;
    this.list = list;
    const keep = list.findIndex(m => m.src === cur);
    if (keep >= 0) this.i = keep;
    else { if (cur) { this.a.pause(); this.a.removeAttribute('src'); this.a.load(); } this.i = 0; }
    this._show();
  },

  /** an album's own player (a track list with songs uploaded to its rows)
      takes over the one audio: header and page show the same song, and it
      plays on from page to page; at the end of the album the site's songs come back */
  queue(tag, list, i) {
    if (this.album !== tag || JSON.stringify(list) !== this.key) {
      this.album = tag; this.key = JSON.stringify(list); this.list = list; this.i = -1;
    }
    this.pick(i);
  },
  release() {
    if (!this.album) return;
    this.album = null; this.key = '';
    const s = this.site; this.site = null; this.set(s);
  },
  /** the song for a name in a track list, or -1 */
  find(title) { const n = norm(title); return n ? this.list.findIndex(m => norm(m.title) === n) : -1; },
  get playing() { return !this.a.paused && !this.a.ended; },
  get now() { return this.list[this.i]; },

  play(i = this.i) {
    const m = this.list[i]; if (!m) return;
    if (i !== this.i || !this.a.getAttribute('src')) { this.i = i; this.a.src = m.src; }
    this.a.play().catch(() => this._show());
    this._show();
  },
  /** click a name: it plays; click the name that is playing: it pauses */
  pick(i) { if (i === this.i && this.playing) this.a.pause(); else this.play(i); },
  toggle() { this.playing ? this.a.pause() : this.play(); },
  next(auto = false) {
    if (!this.list.length) return;
    if (auto && this.album && this.i === this.list.length - 1) {   // the album is over
      this.a.pause(); this.a.removeAttribute('src'); this.a.load(); this.release(); return;
    }
    const wasOn = auto || this.playing;
    this.i = (this.i + 1) % this.list.length;
    this.a.src = this.list[this.i].src;
    if (wasOn) this.a.play().catch(() => {});
    this._show();
  },

  _bar() {
    const a = this.a, b = this.el?.querySelector('.tb i');
    if (b) b.style.transform = `scaleX(${a.duration ? a.currentTime / a.duration : 0})`;
  },
  _show() {
    const d = this.el; if (!d) return;
    d.hidden = !this.list.length;
    const m = this.now;
    d.classList.toggle('on', this.playing);
    d.querySelector('.tt').textContent = m ? (m.title || m.src.split('/').pop().replace(/\.[^.]+$/, '')) : '';
    d.querySelector('.tp').setAttribute('aria-label', (this.playing ? 'Pause ' : 'Play ') + (m?.title || ''));
    d.querySelector('.tn').hidden = this.list.length < 2;
    this._bar();
    document.dispatchEvent(new CustomEvent('tune', { detail: { i: this.i, playing: this.playing } }));
  },
};

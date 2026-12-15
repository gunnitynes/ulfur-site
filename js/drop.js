/* ════════════════════════════════════════════════════════════════════
   DROP — the menu lives under the home link.
   A small icon of three strings. Open it and the pages unfurl beneath
   it as horizontal strings: thin bands that look through to each
   page's picture, drawn out one after another. Come close and a band
   opens and says what it is. Choose it and it sweeps sideways across
   the whole width, then opens into the page.
   ════════════════════════════════════════════════════════════════════ */

export class Drop {
  constructor(root, { onEnter, onHover, onStart, energy } = {}) {
    this.root = root; this.btn = root.querySelector('#dropbtn'); this.list = root.querySelector('#droplist');
    this.items = []; this.ok = true; this.open = false; this.list.inert = true;
    this.onEnter = onEnter; this.onHover = onHover; this.onStart = onStart; this.energy = energy || (() => 0);
    this.btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });
    addEventListener('pointerdown', e => { if (this.open && !e.target.closest('#drop')) this.toggle(false); }, { passive: true });
    addEventListener('keydown', e => { if (e.key === 'Escape' && this.open) { this.toggle(false); this.btn.focus(); } });
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  toggle(on = !this.open) {
    this.open = on;
    this.root.classList.toggle('open', on);
    this.btn.setAttribute('aria-expanded', on);
    this.list.inert = !on;                       // closed: out of reach for keyboards and screen readers
    if (!on) this.items.forEach(o => o.el.classList.contains('open') && this._close(o));
    this._push(on);
  }

  /** phones: the menu drops down from its icon and the page moves down out of
      its way (the page and the floating harp slide by the list's height) */
  _push(on) {
    const B = document.body;
    clearTimeout(this._unpush);
    // (no wait for a page's arrival picture to finish fading: the first open on a page pushes too)
    if (on && matchMedia('(max-width: 760px)').matches) {
      // only as far as needed: the first thing on screen goes just below the last string
      const below = this.list.getBoundingClientRect().bottom + 16;
      let top = Infinity;
      for (const n of document.querySelectorAll('#page :is(h1,h2,h3,p,li,img,figure,iframe,.blk,.album,.pdisc,.ptabs), #stay .float')) {
        const r = n.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight) continue;
        if (getComputedStyle(n).visibility === 'hidden') continue;
        top = Math.min(top, Math.max(0, r.top));
      }
      let d = top === Infinity ? 0 : below - top;
      // the front page: the harp floats free below the menu, so it moves down by the whole menu
      if (document.body.dataset.page === 'index') d = Math.max(d, below - this.btn.getBoundingClientRect().bottom);
      B.style.setProperty('--push', Math.max(0, d) + 'px');
      // at once, not on the next frame: right after a page arrives frames can be
      // seconds apart, and the page would only move after the menu was already open
      B.classList.add('menupush'); void B.offsetHeight;      // (the layout read lets the slide still animate)
      B.classList.add('menupushed');
      document.dispatchEvent(new CustomEvent('menupush', { detail: { px: Math.max(0, d), open: true } }));
    } else if (B.classList.contains('menupush')) {
      B.classList.remove('menupushed');
      document.dispatchEvent(new CustomEvent('menupush', { detail: { px: 0, open: false } }));
      // let it slide back, then drop the transform (it would otherwise hold fixed layers inside the page)
      this._unpush = setTimeout(() => B.classList.remove('menupush'), 1200);
    }
  }

  /** items: [{ slug, label, blurb, image, here }] */
  set(items) {
    this.items = items.map((it, i) => {
      const a = document.createElement('a');
      a.className = 'band' + (it.here ? ' here' : '');
      a.href = '#' + it.slug;
      a.style.setProperty('--i', i);
      a.innerHTML = '<span class="pic"></span><span class="edge"></span><span class="lab"><b></b><i></i></span>';
      a.querySelector('.pic').style.backgroundImage = `url("${it.image}")`;
      a.querySelector('b').textContent = it.label;
      a.querySelector('i').textContent = it.blurb || '';
      const o = Object.assign({ el: a }, it);
      a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this._open(o); });
      a.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this._close(o); });
      a.addEventListener('focus', () => this._open(o));
      a.addEventListener('blur', () => this._close(o));
      a.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        if (o.here) { this.toggle(false); return; }
        this.enter(o);
      });
      return o;
    });
    this.list.replaceChildren(...this.items.map(o => o.el));
  }
  /** called on every route: the menu closes behind the page you chose */
  setMode(mode) { this.root.dataset.mode = mode; this.toggle(false); }

  _open(o) { o.el.classList.add('open'); this.onHover?.(o, null); }
  // while a page is arriving through the portal, the menu closes without
  // touching the field, so nothing behind the fading picture jumps
  _close(o) { o.el.classList.remove('open'); if (!this.portal) this.onHover?.(null, o); }

  /** the band sweeps sideways across the whole width, then opens into the page */
  enter(o) {
    // a new choice while the last page's picture is still fading: that one goes at once
    if (this.portal) { if (this.portal.dataset.leaving) { this.portal.remove(); this.portal = null; } else return; }
    // no sweeping picture (studio → Design → page changes): the page changes the way a link does
    if (this.plain) { this.toggle(false); location.hash = o.slug; return; }
    const r = o.el.getBoundingClientRect();
    const cs = getComputedStyle(o.el), bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
    const top = r.top + bt, bot = innerHeight - r.bottom + bb;
    const p = this.portal = document.createElement('div');
    p.className = 'dropportal';
    if (o.kal >= 3) {
      // a page that opens already folded: the picture arrives in mirrors too,
      // wedge by wedge, so it is never seen flat
      const n = 2 * Math.max(1, Math.floor(o.kal)), a = 360 / n;
      const t = Math.tan(2 * Math.PI / n) * 50;          // wedge edge, % of the half-size
      p.classList.add('kal');
      const spin = document.createElement('div'); spin.className = 'kspin';
      for (let k = 0; k < n; k++) {
        const w = document.createElement('i');
        w.style.backgroundImage = `url("${o.image}")`;
        w.style.clipPath = `polygon(50% 50%, 100% ${50 - t}%, 100% 50%)`;
        w.style.transform = k % 2 ? `rotate(${(k - 1) * a}deg) scaleY(-1)` : `rotate(${k * a}deg)`;
        spin.append(w);
      }
      p.append(spin);
    } else if (o.melt) {
      // a liquid page: the picture arrives already melted, never flat
      p.classList.add('melt');
      const m = document.createElement('i'); m.style.backgroundImage = `url("${o.image}")`;
      p.append(m);
    } else p.style.backgroundImage = `url("${o.image}")`;
    document.body.append(p);
    // the picture opens UNDER the home link, menu and links, so they stay put
    // through the whole change; the list folds away as the band takes over
    this.toggle(false);
    this.onStart?.(o);
    // one unbroken motion: sideways across the width, then open to the full
    // screen, with no stop in between (a single easing over both stages)
    const band = `inset(${top}px ${innerWidth - r.right}px ${bot}px ${r.left}px)`;
    const wide = `inset(${top}px 0px ${bot}px 0px)`;
    const full = 'inset(0px 0px 0px 0px)';
    const sweep = p.animate(
      [{ clipPath: band, offset: 0 }, { clipPath: wide, offset: 0.42 }, { clipPath: full, offset: 1 }],
      { duration: 1050 * (this.pace || 1), easing: 'cubic-bezier(.62,0,.3,1)', fill: 'forwards' });
    // the page is built behind the picture while it is still opening
    // the page is built once the picture has covered the screen, so the
    // sweep itself never stutters while the next page is being made
    const arrived = sweep.finished.then(() => Promise.race([
      this.onEnter?.(o),
      new Promise(res => setTimeout(res, 3000)),          // never hang on a slow load
    ]));
    Promise.all([sweep.finished, arrived]).then(async () => {
      // let go slowly: the picture dissolves while the page folds out of it
      // two frames for the new page to be drawn once, then a long soft fade
      // (opacity only: a full-screen blur stutters on phones)
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      await new Promise(res => setTimeout(res, 140));
      p.dataset.leaving = 1;
      const fade = p.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: 1500 * (this.pace || 1), easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' });
      await fade.finished.catch(() => {});
      p.remove(); if (this.portal === p) this.portal = null;
    });
  }

  _frame() {
    requestAnimationFrame(this._frame);
    if (!this.open) return;
    // each band is a window onto its picture, centred on the band
    for (const o of this.items) {
      const r = o.el.getBoundingClientRect();
      o.el.firstChild.style.transform = `translate(${r.width / 2 - innerWidth / 2}px, ${r.height / 2 - innerHeight / 2}px)`;
      o.el.style.setProperty('--e', this.energy(o).toFixed(3));
    }
  }
}

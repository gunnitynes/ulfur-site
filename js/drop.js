/* ════════════════════════════════════════════════════════════════════
   DROP — the menu lives under the home link.
   A small icon of three strings. Open it and the pages unfurl beneath
   it as horizontal strings: thin bands that look through to each
   page's picture, drawn out one after another. Come close and a band
   opens and says what it is. Choose it and it sweeps sideways across
   the whole width, then opens into the page.
   ════════════════════════════════════════════════════════════════════ */

export class Drop {
  constructor(root, { onEnter, onHover, energy } = {}) {
    this.root = root; this.btn = root.querySelector('#dropbtn'); this.list = root.querySelector('#droplist');
    this.items = []; this.ok = true; this.open = false; this.list.inert = true;
    this.onEnter = onEnter; this.onHover = onHover; this.energy = energy || (() => 0);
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
  _close(o) { o.el.classList.remove('open'); this.onHover?.(null, o); }

  /** the band sweeps sideways across the whole width, then opens into the page */
  enter(o) {
    if (this.portal) return;
    const r = o.el.getBoundingClientRect();
    const cs = getComputedStyle(o.el), bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
    const top = r.top + bt, bot = innerHeight - r.bottom + bb;
    const p = this.portal = document.createElement('div');
    p.className = 'dropportal';
    p.style.backgroundImage = `url("${o.image}")`;
    p.style.clipPath = `inset(${top}px ${innerWidth - r.right}px ${bot}px ${r.left}px)`;
    document.body.append(p);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      p.style.clipPath = `inset(${top}px 0px ${bot}px 0px)`;                  // sideways first
      setTimeout(() => { p.classList.add('tall'); p.style.clipPath = 'inset(0px 0px 0px 0px)'; }, 470);
    }));
    setTimeout(() => this.onEnter?.(o), 900);
    setTimeout(() => p.classList.add('gone'), 1300);
    setTimeout(() => { p.remove(); this.portal = null; }, 2100);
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

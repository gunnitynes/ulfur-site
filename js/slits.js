/* ════════════════════════════════════════════════════════════════════
   SLITS — the navigation is made of strings.
   Each page is a thin vertical slit, the height of the screen, that
   looks through to that page's picture, as if the picture were already
   waiting behind the one you are on. At rest they shiver like strings.
   Come close and a slit opens like a curtain and says what it is;
   choose it and it sweeps open until it is the whole screen.
   · home:  five strings stand across the screen, the harp floats in
            front of them.
   · pages: they gather at the left edge (a row at the top on a phone).
   ════════════════════════════════════════════════════════════════════ */

export class Slits {
  constructor(host, { onEnter, onHover, energy } = {}) {
    this.host = host; this.items = []; this.mode = 'home'; this.armed = null;
    this.onEnter = onEnter; this.onHover = onHover; this.energy = energy || (() => 0);
    this.ok = true;
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
    // a tap elsewhere closes an armed slit
    addEventListener('pointerdown', e => { if (this.armed && !e.target.closest('.slit')) this._close(this.armed); }, { passive: true });
  }

  /** items: [{ slug, label, blurb, image, here, string }] */
  set(items) {
    const same = items.length === this.items.length && items.every((it, i) => it.slug === this.items[i].slug && it.image === this.items[i].image);
    if (same) {
      items.forEach((it, i) => { Object.assign(this.items[i], it); this.items[i].el.classList.toggle('here', !!it.here); this.items[i].el.querySelector('b').textContent = it.label; this.items[i].el.querySelector('i').textContent = it.blurb || ''; });
      return;
    }
    this.items = items.map((it, i) => {
      const a = document.createElement('a');
      a.className = 'slit' + (it.here ? ' here' : '');
      a.href = '#' + it.slug;
      a.setAttribute('aria-label', it.label);
      a.style.setProperty('--i', i);
      a.style.setProperty('--n', items.length);
      a.style.setProperty('--q', (0.9 + ((i * 7) % 5) * 0.23).toFixed(2) + 's');   // each string its own period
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
        // on touch at home: the first tap opens the slit and names it, the second goes through
        if (e.pointerType !== 'mouse' && this.mode === 'home' && this.armed !== o && e.detail !== 0 && matchMedia('(hover: none)').matches) {
          if (this.armed) this._close(this.armed);
          this._open(o); this.armed = o; return;
        }
        if (o.here) return;
        this.enter(o);
      });
      return o;
    });
    this.host.replaceChildren(...this.items.map(o => o.el));
  }
  setMode(mode) {
    this.mode = mode; this.host.dataset.mode = mode;
    document.documentElement.classList.remove('nav-open');
    if (this.armed) this._close(this.armed);
  }

  _open(o) { o.el.classList.add('open'); this._push(); this.onHover?.(o, null); }
  _close(o) { o.el.classList.remove('open'); if (this.armed === o) this.armed = null; this._push(); this.onHover?.(null, o); }
  /** at the edge, an open string pushes the page aside (the CSS moves it by the same distance the string opens) */
  _push() {
    const on = this.mode === 'dock' && this.items.some(o => o.el.classList.contains('open'));
    document.documentElement.classList.toggle('nav-open', on);
  }

  /** the slit sweeps open into the whole screen, and the page is behind it */
  enter(o) {
    if (this.portal) return;
    const r = o.el.getBoundingClientRect();
    const p = this.portal = document.createElement('div');
    p.className = 'slitportal';
    p.style.backgroundImage = `url("${o.image}")`;
    p.style.clipPath = `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px)`;
    document.body.append(p);
    this._close(o);
    requestAnimationFrame(() => requestAnimationFrame(() => { p.style.clipPath = 'inset(0px 0px 0px 0px)'; }));
    setTimeout(() => this.onEnter?.(o), 620);
    setTimeout(() => { p.classList.add('gone'); }, 1100);
    setTimeout(() => { p.remove(); this.portal = null; }, 1900);
  }

  _frame() {
    requestAnimationFrame(this._frame);
    // every slit is a window onto a picture the size of the screen
    for (const o of this.items) {
      const r = o.el.getBoundingClientRect();
      const pic = o.el.firstChild;
      // at home a slit is a window onto the screen; docked at the edge it shows its picture's middle
      const x = this.mode === 'home' ? -r.left : r.width / 2 - innerWidth / 2;
      pic.style.transform = `translate(${x}px, ${-r.top}px)`;
      const e = this.energy(o);
      o.el.style.setProperty('--e', e.toFixed(3));
    }
  }
}

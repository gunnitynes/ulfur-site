/* ════════════════════════════════════════════════════════════════════
   DESIGN — everything the studio can change about the look, without
   touching a file: fonts, sizes, the menu, transitions, and your own CSS
   and JavaScript for the whole site, one page or one block.
   With no design set, nothing here changes anything.
     site.design   the Design panel            site.fonts   uploaded fonts
     site.css/js   for every page              page.css/js  for one page
     block.look / block.css / block.cls        for one block
   ════════════════════════════════════════════════════════════════════ */

/* what is left when the original look is switched off (design.bare) */
const BARE = `html{font-size:62.5%;background:var(--ground)}body{margin:0;color:var(--text);font:400 1.6rem/1.5 var(--font-text)}
a{color:inherit}button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}img,video,iframe{max-width:100%}
#fields{position:fixed;inset:0;width:100vw;height:100lvh;z-index:-2}#page{position:relative;z-index:1}
#menu,#drop,#sound,#pin,#veil,#gift{display:none}#stay:empty,#stay.gone{display:none}
.dropportal{position:fixed;inset:0;z-index:12;background:#000 center/cover;pointer-events:none}
.free{position:relative;width:100%}.free>.placed{position:absolute;margin:0}
body.booting #page,body.booting #stay{opacity:0}`;

const num = (v, d) => (v === undefined || v === null || v === '' || isNaN(+v) ? d : +v);
const sheet = id => { let s = document.getElementById(id); if (!s) { s = document.createElement('style'); s.id = id; document.head.append(s); } return s; };
const put = (id, css) => { const s = sheet(id); if (s.textContent !== css) s.textContent = css; };
/** a font name as typed → a safe font-family value */
const family = (f, back) => { f = String(f || '').replace(/[;{}<>]/g, '').trim(); return f ? (/[,"']/.test(f) ? f : `"${f}"`) + ', ' + back : ''; };

export const DESIGN = {
  d: {}, speed: 1, cut: false, fontTitle: 'Karla', fontMono: 'Space Mono',

  /** the whole site's design, from site.json's `site` */
  site(s) {
    const d = this.d = s.design || {}, B = document.body, R = document.documentElement.style;
    // fonts the site carries itself
    put('u-fonts', (s.fonts || []).filter(f => f.family && f.src).map(f =>
      `@font-face{font-family:"${String(f.family).replace(/["\;{}]/g, '')}";src:url("${String(f.src).replace(/["\\]/g, '')}");font-weight:${f.weight || '100 900'};font-style:${f.style || 'normal'};font-display:swap}`).join('\n'));
    // …and a stylesheet of web fonts from elsewhere
    let l = document.getElementById('u-webfont');
    if (d.webfont && /^https:\/\//.test(d.webfont)) { if (!l) { l = document.createElement('link'); l.id = 'u-webfont'; l.rel = 'stylesheet'; document.head.append(l); } if (l.href !== d.webfont) l.href = d.webfont; }
    else l?.remove();

    const set = (k, v) => (v === '' || v === undefined || v === null ? R.removeProperty(k) : R.setProperty(k, v));
    set('--font-text', family(d.fontText, 'Karla, system-ui, sans-serif'));
    set('--font-title', family(d.fontTitle || d.fontText, 'Karla, system-ui, sans-serif'));
    set('--font-mono', family(d.fontMono, "'Space Mono', ui-monospace, monospace"));
    this.fontTitle = d.fontTitle || d.fontText || 'Karla'; this.fontMono = d.fontMono || 'Space Mono';
    set('--scale', num(d.scale, 100) === 100 ? '' : num(d.scale, 100) / 100);
    set('--titles', num(d.titles, 100) === 100 ? '' : num(d.titles, 100) / 100);
    set('--title-weight', d.titleWeight);
    set('--band-w', d.menuWidth ? d.menuWidth + 'rem' : ''); set('--band-h', d.menuHeight ? d.menuHeight + 'rem' : ''); set('--band-f', d.menuSize ? d.menuSize + 'rem' : '');

    // rules only for what was actually changed, so they never fight the original
    const css = [];
    if (d.leading) css.push(`body, #page .blk, #page .leaf > .blk { line-height: ${num(d.leading, 1.4)}; }`);
    if (d.tracking) css.push(`#page .text, #page .filings, #page .leaf.text > .blk { letter-spacing: ${num(d.tracking, 0)}em; }`);
    if (d.titleTracking !== undefined) css.push(`#page .hero .text b, #page .vtitle p, #page .stitle p, #page .ptitle b, #page .list .t { letter-spacing: ${num(d.titleTracking, 0)}em; }`);
    if (d.titleCase) css.push(`#page .hero .text b, #page .vtitle p, #page .stitle p, #page .ptitle b, #page .list .t, .band .lab b { text-transform: ${d.titleCase === 'upper' ? 'uppercase' : 'lowercase'}; }`);
    if (d.monoCase) css.push(`#page .small, #page .mono, #page .leaf.mini > .blk, #page .hero .text, #pin, .band .lab i { text-transform: none !important; letter-spacing: .02em !important; }`);
    if (d.noShadow) css.push('#page, #menu, .band .lab { text-shadow: none !important; } #page * { text-shadow: none !important; }');
    if (d.veil) css.push(`#veil { background: rgba(0,0,0,${num(d.veil, 0) / 100}); }`);
    if (d.glassRadius !== undefined) css.push(`#page .leaf { border-radius: ${num(d.glassRadius, 0)}px; }`);
    put('u-design', css.join('\n'));

    // what stands on the screen
    B.dataset.menu = d.menu || 'bands';
    B.classList.toggle('nohome', d.home === false); B.classList.toggle('nosound', d.sound === false);
    B.classList.toggle('nolinks', d.links === false);

    // how one page gives way to the next
    this.trans = d.trans || 'sweep'; this.cut = this.trans === 'cut';
    this.speed = this.cut ? 0 : Math.max(0.2, num(d.pace, 100) / 100);
    set('--pace', this.speed === 1 ? '' : this.speed);

    // the original look itself, on or off
    const own = document.querySelector('link[href*="css/site.css"]'); if (own) own.disabled = !!d.bare;
    put('u-bare', d.bare ? BARE : '');
    put('u-site', s.css || '');
  },

  /** one page's own colours and CSS */
  page(p) {
    const c = p.look || {}, ok = v => /^[#\w(),.%\s-]+$/.test(v || '');
    put('u-page', (ok(c.text) || ok(c.accent) ? `body{${ok(c.text) ? `--text:${c.text};` : ''}${ok(c.accent) ? `--accent:${c.accent};` : ''}}\n` : '') + (p.css || ''));
    document.body.classList.toggle('nochrome', !!p.nochrome);
  },

  /** one block's own look */
  block(node, b) {
    const L = b.look, s = node.style;
    if (b.cls) node.classList.add(...String(b.cls).split(/\s+/).filter(Boolean));
    if (b.anchor) node.id = b.anchor;
    if (L) {
      // sizes are set on the inner text too: some layouts size it themselves
      node.classList.add('looked');
      if (L.font) { s.setProperty('--lf', { title: 'var(--font-title)', mono: 'var(--font-mono)', text: 'var(--font-text)' }[L.font] || family(L.font, 'sans-serif')); node.classList.add('lf'); }
      if (L.size) { s.setProperty('--ls', L.size + 'rem'); node.classList.add('ls'); }
      if (L.bold) { s.setProperty('--lb', L.bold + 'rem'); node.classList.add('lb'); }      // the bold words, when they are the title in it
      if (L.color) { s.setProperty('--lc', L.color); node.classList.add('lc'); }
      if (L.weight) { s.setProperty('--lw', L.weight); node.classList.add('lw'); }
      if (L.lead) { s.setProperty('--ll', L.lead); node.classList.add('ll'); }
      if (L.track !== undefined) { s.setProperty('--lt', L.track + 'em'); node.classList.add('lt'); }
      if (L.bg) s.background = L.bg;
      if (L.pad) s.padding = L.pad + 'rem';
      if (L.radius) { s.borderRadius = L.radius + 'px'; s.overflow = 'hidden'; }
      if (L.opacity !== undefined) s.opacity = L.opacity / 100;
      if (L.blend) s.mixBlendMode = L.blend;
      if (L.max) s.maxWidth = L.max + 'rem';
      if (L.top) s.marginTop = L.top + 'rem';
      if (L.bottom) s.marginBottom = L.bottom + 'rem';
      if (L.rotate) s.rotate = L.rotate + 'deg';
    }
    if (b.css) s.cssText += ';' + b.css;
  },
};

/* ── your own JavaScript ─────────────────────────────────────────────
   Site code runs once, before the first page is drawn. Page code runs each
   time its page arrives; what you give to onLeave() runs when it goes.
   An error in it is reported and never stops the site. ── */
const AsyncFunction = (async () => {}).constructor;
let leaving = [];
export const CODE = {
  report(where, e) { console.error(`your ${where} code:`, e); if (parent !== window) parent.postMessage({ type: 'js-error', where, msg: String(e?.message || e) }, location.origin); },
  async site(code, api) { if (code) try { await new AsyncFunction('ULFUR', code)(api); } catch (e) { this.report('site', e); } },
  async page(code, api, page) {
    if (code) try { await new AsyncFunction('ULFUR', 'page', 'onLeave', code)(api, page, f => leaving.push(f)); } catch (e) { this.report('page', e); }
  },
  leave() { for (const f of leaving.splice(0)) try { f(); } catch (e) { this.report('page', e); } },
  /** <script> tags inside a Raw HTML block do nothing when set as text: bring them to life */
  wake(node) {
    node.querySelectorAll('script').forEach(o => { const n = document.createElement('script'); for (const a of o.attributes) n.setAttribute(a.name, a.value); n.textContent = o.textContent; o.replaceWith(n); });
  },
};

/* ── FREE pages: every block stands where it was put ─────────────────
   pos = { x, y, w, r, z, d, fix }: x, y and w in hundredths of the page's
   width, so the arrangement keeps its shape on every screen. Phones use
   `mpos`; a block without one falls into a simple column there. ── */
const phone = () => innerWidth < 760;
export function freePage(P, mk, drifts, preview) {
  const wrap = document.createElement('div'); wrap.className = 'free' + (P.full ? ' full' : '');
  const placed = [];
  (P.blocks || []).forEach((b, i) => {
    const n = mk(b, i); if (!n) return;
    placed.push([n, b]); wrap.append(n);
  });
  const lay = () => {
    const ph = phone(), stacked = ph && !placed.some(([, b]) => b.mpos);
    wrap.classList.toggle('stacked', stacked);
    const W = document.documentElement.clientWidth / 100; let low = 0, k = 0;
    for (const [n, b] of placed) {
      const p = ph ? (b.mpos || { x: 6, y: 20 + 45 * k, w: 88 }) : (b.pos || { x: 8 + (k % 3) * 4, y: 10 + 14 * k, w: 40 });
      k++;
      n.classList.toggle('placed', !stacked);
      Object.assign(n.style, stacked ? { left: '', top: '', width: '', rotate: '', zIndex: '', position: '' }
        : { left: p.x + '%', top: p.y * W + 'px', width: (p.w || 40) + '%', rotate: p.r ? p.r + 'deg' : '', zIndex: p.z ?? '', position: p.fix ? 'fixed' : '' });
      if (!stacked && !p.fix) low = Math.max(low, p.y * W + n.offsetHeight);
    }
    wrap.style.minHeight = stacked ? '' : `max(100svh, ${Math.ceil(low + (P.full ? 0 : 60))}px)`;
  };
  for (const [n, b] of placed) if (b.pos?.d && !preview) drifts.push({ el: n, depth: b.pos.d / 100 });
  const ro = new ResizeObserver(() => wrap.isConnected ? lay() : ro.disconnect());
  ro.observe(document.documentElement); placed.forEach(([n]) => ro.observe(n));
  requestAnimationFrame(lay);
  if (preview) arrange(wrap, placed, lay);
  return wrap;
}

/* in the studio: drag a block to move it, its right edge to make it wider,
   arrow keys to nudge. Guides show when it lines up with another. */
function arrange(wrap, placed, lay) {
  wrap.classList.add('arrange');
  const G = document.createElement('div'); G.className = 'guide'; wrap.append(G);
  const tell = (b, i, sel) => parent.postMessage({ type: 'place', index: i, phone: phone(), pos: phone() ? b.mpos : b.pos, select: sel }, '*');
  const start = b => {
    const W = wrap.clientWidth / 100, key = phone() ? 'mpos' : 'pos';
    if (!b[key]) {
      // first move on a phone: keep every block where the column has it now
      for (const [n, q] of placed) if (!q[key]) { const r = n.getBoundingClientRect(), w = wrap.getBoundingClientRect(); q[key] = { x: +((r.left - w.left) / W).toFixed(1), y: +((r.top - w.top) / W).toFixed(1), w: +(r.width / W).toFixed(1) }; }
      placed.forEach(([n, q]) => parent.postMessage({ type: 'place', index: +n.dataset.bi, phone: phone(), pos: q[key] }, '*'));
      lay();
    }
    return b[key];
  };
  for (const [n, b] of placed) {
    const i = +n.dataset.bi;
    const grip = document.createElement('span'); grip.className = 'wgrip'; n.append(grip);
    n.tabIndex = 0;
    const drag = (e, wide) => {
      if (e.button) return;
      e.preventDefault(); e.stopPropagation(); n.focus({ preventScroll: true });
      const W = wrap.clientWidth / 100, sx = e.clientX, sy = e.clientY + scrollY; let o = null, p = null;
      const others = placed.filter(([m]) => m !== n).flatMap(([m]) => { const r = m.getBoundingClientRect(), l = wrap.getBoundingClientRect().left; return [(r.left - l) / W, (r.left + r.width / 2 - l) / W]; }).concat(50);
      const move = ev => {
        const dx = (ev.clientX - sx) / W, dy = (ev.clientY + scrollY - sy) / W;
        if (!p) { if (Math.hypot(dx, dy) * W < 4) return; p = start(b); o = { ...p }; n.classList.add('moving'); }
        if (wide) p.w = Math.max(4, +(o.w + dx).toFixed(1));
        else {
          p.x = +(o.x + dx).toFixed(1); p.y = Math.max(0, +(o.y + dy).toFixed(1));
          let g = null;
          if (!ev.altKey) for (const x of others) { if (Math.abs(p.x - x) < .6) { p.x = +x.toFixed(1); g = x; } else if (Math.abs(p.x + (p.w || 40) / 2 - x) < .6) { p.x = +(x - (p.w || 40) / 2).toFixed(1); g = x; } }
          G.style.left = g + '%'; G.style.display = g === null ? '' : 'block';
        }
        lay();
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); n.classList.remove('moving'); G.style.display = ''; tell(b, i, true); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
    n.addEventListener('pointerdown', e => { if (!e.target.closest('input,select,textarea,.surface')) drag(e, e.target === grip); });
    n.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); }, true);
    n.addEventListener('keydown', e => {
      const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v) return;
      e.preventDefault(); const p = start(b), k = e.shiftKey ? 2 : .2; p.x = +(p.x + v[0] * k).toFixed(1); p.y = Math.max(0, +(p.y + v[1] * k).toFixed(1)); lay(); tell(b, i);
    });
  }
}

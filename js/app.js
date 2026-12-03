/* ════════════════════════════════════════════════════════════════════
   ÚLFUR — the site is a Segulharpa.
   Pages, menu and blocks are drawn from data/site.json. Every page has
   a field (backdrop) and a string; the field listens to the harp.
   In /studio the same code runs inside an iframe with ?preview and
   receives drafts by postMessage.
   ════════════════════════════════════════════════════════════════════ */

import { HARP, Segulharpa, STRINGS } from './harp.js';
import { Fields } from './fields.js';
import { Phrase, Dream } from './play.js';
import { instrumentBlock } from './instrument.js';

const $ = (s, el = document) => el.querySelector(s);
const PREVIEW = new URLSearchParams(location.search).has('preview');
const KEYROWS = 'zxcvbnmasdfghjklqwertyuio'; // 25 keys, low → high
let SITE = null, PAGE = null, fields = null, rings = [], instruments = [], rafOn = false;
const page = $('#page');

/* ── boot ─────────────────────────────────────────────────────────── */
async function boot() {
  fields = window.FIELDS = new Fields($("#fields"));
  fields.onError = msg => PREVIEW && parent.postMessage({ type: 'shader-error', msg }, '*');
  if (PREVIEW) document.body.classList.add('preview');
  try {
    SITE = await (await fetch('data/site.json', { cache: PREVIEW ? 'no-store' : 'default' })).json();
  } catch (e) { page.innerHTML = '<div class="column">The site could not load its data.</div>'; return; }
  applySite();
  addEventListener('hashchange', () => route());
  route(true);
  wireSound();
  wireKeys();
  wireMenu();
  maybeGift();
  document.body.classList.remove('loading');
  if (PREVIEW) {
    addEventListener('message', onStudio);
    parent.postMessage({ type: 'ready' }, '*');
  }
  addEventListener('scroll', () => { fields.scroll = scrollY; }, { passive: true });
}

function applySite() {
  const s = SITE.site, r = document.documentElement.style;
  r.setProperty('--text', s.text || '#fff');
  r.setProperty('--accent', s.accent || '#dff3ff');
  r.setProperty('--ground', s.ground || '#05060a');
  HARP.configure(s.harp || {});
  drawMenu();
}

/* ── routing ──────────────────────────────────────────────────────── */
function slugFromHash() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split(/[?~]/)[0];
  if (!h) return 'index';
  const p = SITE.pages.find(p => p.slug === h || (p.aliases || []).some(a => a.toLowerCase() === h.toLowerCase()));
  return p ? p.slug : h.toLowerCase();
}

async function route(first = false, keepScroll = false) {
  const slug = slugFromHash();
  let next = SITE.pages.find(p => p.slug === slug && (!p.hidden || PREVIEW)) || SITE.pages[0];
  const changed = next !== PAGE;
  const wasLens = fields.type === 'kaleidoscope';
  if (!first && changed) {
    page.classList.add('out');
    if (wasLens && fields.ok) {
      // UNFOLD: the mirrors open out to a single pane while the next picture pours in
      if (next.backdrop?.image) fields.preview(next.backdrop.image, 300);
      fields.tween('slices', 1, 760); fields.tween('zoom', 90, 760);
      await wait(700);
    } else await wait(260);
  }
  PAGE = next;
  document.title = PAGE.slug === 'index' ? SITE.site.title : `${PAGE.title.replace(/<[^>]+>/g, '')} — ${SITE.site.title}`;
  if (changed && !first && !wasLens) { $('#fields').classList.add('out'); await wait(380); }
  fields.cur = {}; fields.tw = {}; fields.preview(null, 10); fields.mix = 0;
  const err = await fields.set(PAGE.backdrop || { type: 'none' });
  if (fields.type === 'kaleidoscope' && changed && !first) {
    // FOLD: arriving in a kaleidoscope, the single pane folds into its mirrors
    fields.cur.slices = 1; fields.cur.zoom = 90;
    fields.tween('slices', null, 1300); fields.tween('zoom', null, 1300);
  }
  if (PREVIEW) parent.postMessage({ type: 'route', slug: PAGE.slug, shaderError: err }, '*');
  render();
  $('#fields').classList.remove('out');
  page.classList.remove('out');
  if (!keepScroll && changed) scrollTo(0, 0);
  drawMenu(); drawPin(); drawHud();
  if (HARP.on && changed && !first) HARP.strike(PAGE.string ?? 0, 0.35);
  if (HARP.on) HARP.setDrone(!!PAGE.drone && droneWanted());
}

/* ── the reading strip: where the field holds still ───────────────── */
function placeGlass() {
  const col = page.querySelector('.column');
  if (!col || SITE.site.glass === false || PAGE.glass === false) { fields.glassT = 0; return; }
  const r = col.getBoundingClientRect();
  const phone = innerWidth < 760;
  fields.slit = { x0: r.left, x1: r.right, blur: phone ? 3.4 : 4.4, dark: phone ? 0.52 : 0.44, bevel: phone ? 14 : 28 };
  fields.glassT = 1;
}
addEventListener('resize', () => PAGE && placeGlass());

/* ── pictures pour into the field as you reach them ───────────────── */
let feedObs = null;
function wireFeed() {
  feedObs?.disconnect();
  if (!PAGE.feed) return;
  const seen = new Set();
  feedObs = new IntersectionObserver(es => {
    for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
    const img = [...seen].pop();
    fields.preview(img ? img.currentSrc || img.src : null, img ? 1400 : 900);
  }, { rootMargin: '-38% 0px -38% 0px' });
  page.querySelectorAll('figure img').forEach(i => feedObs.observe(i));
}

/* ── the readout: a hardware screen in the corner ─────────────────── */
function drawHud() {
  const h = $('#hud'); if (!h) return;
  const list = SITE.pages.filter(p => !p.hidden);
  const i = list.indexOf(PAGE);
  h.querySelector('.n').textContent = `${String(Math.max(0, i)).padStart(2, '0')} / ${String(list.length - 1).padStart(2, '0')}`;
  h.querySelector('.t').textContent = PAGE.slug === 'index' ? 'ÚLFUR HANSSON' : (PAGE.menuTitle || PAGE.title).replace(/<[^>]+>/g, '').toUpperCase();
}
function hudTick() {
  const h = $('#hud .c'); if (!h || !fields) return;
  const f = fields, ty = f.type;
  let txt = '';
  if (ty === 'kaleidoscope') txt = `${Math.round(f.P('slices'))} × MIRROR   ${(f.kmouse[0] * .005).toFixed(3)} ${(f.kmouse[1] * .005).toFixed(3)}`;
  else if (ty === 'ripple') txt = `MELT ${f.P('scaleX')}   FLOW ${((f.flowDir ?? -f.P('direction') * Math.PI / 180) * -180 / Math.PI % 360 + 360).toFixed(0) % 360}°`;
  else if (ty === 'parallax') txt = `${Math.round(f.P('layers'))} LAYERS   ${f.move[0].toFixed(0)} ${f.move[1].toFixed(0)}`;
  else if (ty === 'cymatics') txt = `${Math.round(f.P('grains'))}K GRAINS`;
  else if (ty === 'field') txt = `25 MAGNETS`;
  if (HARP.on) txt += `   ${'▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(HARP.level * 8))]}`;
  if (txt !== h.textContent) h.textContent = txt;
}

/* hovering a way into a page shows that page through the mirrors */
function previewPage(p, on) {
  if (!p || !fields.ok) return;
  if (on) {
    if (p.backdrop?.image) fields.preview(p.backdrop.image, 600);
    if (fields.type === 'kaleidoscope') fields.tween('slices', p.lens?.slices ?? (3 + ((p.string ?? 0) % 9)), 900);
  } else {
    fields.preview(null, 700);
    if (fields.type === 'kaleidoscope') fields.tween('slices', null, 1100);
  }
}

/* ── menu, pin ────────────────────────────────────────────────────── */
function drawMenu() {
  const L = $('#links'); L.innerHTML = '';
  for (const m of SITE.site.menu || []) {
    if (m.hidden && !PREVIEW) continue;
    if (!m.label) { L.append(el('div', 'sep')); continue; }
    const a = el('a'); a.textContent = m.label;
    const ext = /^(https?:|mailto:)/.test(m.to);
    a.href = ext ? m.to : '#' + m.to;
    if (ext) { a.target = '_blank'; a.rel = 'noopener'; }
    else {
      const p = SITE.pages.find(p => p.slug === m.to);
      if (p === PAGE) a.classList.add('here');
      a.addEventListener('pointerenter', () => { previewPage(p, true); HARP.on && p && HARP.strike(p.string ?? 0, 0.18); });
      a.addEventListener('pointerleave', () => previewPage(p, false));
    }
    L.append(a);
  }
  $('#dot').onclick = () => {
    if (matchMedia('(max-width: 760px)').matches) {
      const open = $('#menu').classList.toggle('open');
      $('#dot').setAttribute('aria-expanded', open);
    } else location.hash = '';
  };
}
function wireMenu() {
  $('#links').addEventListener('click', e => { if (e.target.closest('a')) $('#menu').classList.remove('open'); });
}

function drawPin() {
  const pin = $('#pin'); pin.innerHTML = '';
  if (!SITE.site.footer || PAGE.slug === 'index') return;
  const list = SITE.pages.filter(p => !p.hidden);
  const i = list.indexOf(PAGE), nx = list[(i + 1) % list.length];
  const a = el('a'); a.href = '#'; a.textContent = 'Index';
  const b = el('a'); b.href = '#' + (nx.slug === 'index' ? '' : nx.slug); b.textContent = 'Next →';
  b.addEventListener('pointerenter', () => HARP.on && HARP.strike(nx.string ?? 0, 0.2));
  pin.append(a, b);
}

/* ── blocks ───────────────────────────────────────────────────────── */
function render() {
  rings = []; instruments = [];
  page.innerHTML = '';
  const wrap = el('div', PAGE.layout === 'stage' ? 'stage' : PAGE.layout === 'index' ? 'index' : 'column');
  const grid = PAGE.layout === 'stage' ? wrap : el('div', 'grid');
  if (grid !== wrap) wrap.append(grid);
  (PAGE.blocks || []).forEach((b, i) => {
    if (b.hidden && !PREVIEW) return;
    const node = BLOCKS[b.type] ? BLOCKS[b.type](b, i) : null;
    if (!node) return;
    node.classList.add('blk');
    if (b.width && b.width !== 'full') node.classList.add(b.width);
    if (b.align) node.classList.add(b.align);
    if (b.hidden) { node.classList.add('hiddenblk'); node.dataset.note = b.note || ''; }
    node.dataset.bi = i;
    grid.append(node);
  });
  page.append(wrap);
  requestAnimationFrame(() => { placeGlass(); wireFeed(); });
  if (PREVIEW) page.querySelectorAll('[data-bi]').forEach(n => n.addEventListener('click', e => {
    if (e.target.closest('a,button,.face,.float,iframe')) return;
    parent.postMessage({ type: 'pick', index: +n.dataset.bi }, '*');
  }));
  startTick();
}

const BLOCKS = {
  text: b => html('div', 'text' + (b.big ? ' big' : ''), md(b.text)),
  small: b => html('div', 'small', md(b.text)),
  mono: b => html('div', 'mono', md(b.text)),
  html: b => html('div', 'raw', b.html || ''),
  space: b => { const d = el('div', 'space'); d.style.setProperty('--n', b.size ?? 1); return d; },
  bullets: b => html('div', 'bullets', Array(b.count || 1).fill('•').join('<br>')),
  image: b => {
    const f = el('figure');
    const im = el('img'); im.src = b.src; im.alt = b.alt || ''; im.loading = 'lazy'; im.decoding = 'async';
    if (b.scale) im.style.width = b.scale + '%';
    f.append(im);
    if (b.caption) f.append(html('small', 'caption', md(b.caption)));
    return f;
  },
  embed: b => embed(b),
  list: b => {
    const ul = el('ul', 'list ' + (b.style || 'works'));
    (b.items || []).forEach((it, k) => {
      if (it.hidden && !PREVIEW) return;
      const li = el('li');
      const s = (b.string0 ?? PAGE.string ?? 0) + k;
      li.dataset.s = ((s % STRINGS) + STRINGS) % STRINGS;
      const y = html('span', 'y', b.style === 'tracks' ? String(k + 1).padStart(2, '0') : esc(it.year || ''));
      const t = html('span', 't', esc(it.title || ''));
      const body = it.link ? Object.assign(el('a'), { href: it.link, target: /^https?:/.test(it.link) ? '_blank' : '' }) : el('span');
      body.append(t);
      if (it.note) body.append(html('div', 'n', md(it.note)));
      li.append(y, body);
      li.addEventListener('pointerenter', () => {
        if (PAGE.typefeed && fields.ok) fields.preview(fields.typeTexture(it.title || '', [it.year, it.note].filter(Boolean).join(' · ').replace(/<[^>]+>|\*/g, '').slice(0, 30)), 260);
        HARP.on && HARP.strike(+li.dataset.s, 0.14);
      });
      li.addEventListener('pointerleave', () => { if (PAGE.typefeed) fields.preview(null, 900); });
      ul.append(li);
    });
    return ul;
  },
  float: b => {
    const d = el('div', 'float'); d.style.setProperty('--size', b.size || 46);
    const im = el('img'); im.src = b.src; im.alt = b.alt || ''; im.draggable = false;
    d.append(im);
    if (b.playable !== false) {
      const r = new Ring(d, { radius: b.ring ?? 0.47, sensorR: 0.9, strings: false });
      rings.push(r);
      d.append(html('div', 'hint', 'touch · hold · press harder'));
    }
    return d;
  },
  harp: b => {
    const d = el('div', 'harp');
    const face = el('div', 'face');
    d.append(face, html('small', 'caption', md(b.caption || '')));
    rings.push(new Ring(face, { radius: 0.44, strings: true, sensorR: 1.25 }));
    return d;
  },
  resonator: b => resonator(b),
  lens: b => lens(b),
  instrument: b => {
    const { node, inst } = instrumentBlock(b, { soundOn, note, md, harpCfg: () => SITE.site.harp || {} });
    instruments.push(inst);
    return node;
  },
};

/* ── the lens: the index written on rings around the mirrors' centre ── */
function lens(b) {
  const NS = 'http://www.w3.org/2000/svg';
  const d = el('div', 'lens');
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-50 -50 100 100');
  const pages = (SITE.site.menu || []).filter(m => m.label && !/^(https?:|mailto:)/.test(m.to) && !m.hidden)
    .map(m => ({ m, p: SITE.pages.find(p => p.slug === m.to) })).filter(x => x.p && !x.p.hidden);
  const ring = (id, r, cls, dur, rev) => {
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'turn ' + cls);
    g.style.animationDuration = dur + 's'; if (rev) g.style.animationDirection = 'reverse';
    const path = document.createElementNS(NS, 'path'); path.setAttribute('id', id);
    path.setAttribute('d', `M 0 ${r} A ${r} ${r} 0 1 1 0 ${-r} A ${r} ${r} 0 1 1 0 ${r}`); path.setAttribute('fill', 'none');
    const text = document.createElementNS(NS, 'text');
    const tp = document.createElementNS(NS, 'textPath'); tp.setAttribute('href', '#' + id);
    tp.setAttribute('textLength', (2 * Math.PI * r * 0.995).toFixed(2)); tp.setAttribute('lengthAdjust', 'spacing');
    text.append(tp); g.append(path, text); svg.append(g);
    return tp;
  };
  // outer ring: the pages, each a word you can enter
  const outer = ring('lensA', b.radius ?? 41, 'words', b.speed ?? 180, false);
  const cap = el('div', 'lenscap');
  pages.forEach(({ m, p }, i) => {
    const t = document.createElementNS(NS, 'tspan'); t.textContent = m.label.toUpperCase();
    t.setAttribute('class', 'w'); t.dataset.to = p.slug;
    t.addEventListener('pointerenter', () => { previewPage(p, true); cap.innerHTML = `<b>${esc(m.label)}</b>${esc(p.blurb || '')}`; cap.classList.add('on'); HARP.on && HARP.strike(p.string ?? 0, 0.18); });
    t.addEventListener('pointerleave', () => { previewPage(p, false); cap.classList.remove('on'); });
    t.addEventListener('click', () => { location.hash = p.slug; });
    const dot = document.createElementNS(NS, 'tspan'); dot.textContent = '   •   '; dot.setAttribute('class', 'sep');
    outer.append(t, dot);
  });
  // inner ring: who, in mono, turning the other way
  const inner = ring('lensB', b.inner ?? 33.5, 'who', (b.speed ?? 180) * 0.7, true);
  inner.textContent = (b.text || 'ÚLFUR HANSSON · COMPOSER · SOUND ARTIST · MAKER OF THE SEGULHARPA · REYKJAVÍK — NEW YORK ·').toUpperCase();
  d.append(svg, cap);
  // the rings lean toward the cursor, a little
  d.addEventListener('pointermove', e => {
    const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
    svg.style.transform = `perspective(900px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg)`;
  });
  return d;
}

/* ── the Ring: 25 sensors around a circle; play by angle, press by depth ─ */
class Ring {
  constructor(host, o) {
    this.host = host; this.o = o; this.fingers = new Map(); this.hover = -1;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-50 -50 100 100'); svg.classList.add('ring');
    if (o.strings) {
      const wood = document.createElementNS(NS, 'circle'); wood.setAttribute('r', 46); wood.setAttribute('class', 'wood'); svg.append(wood);
      [31, 15].forEach(r => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', r); c.setAttribute('class', 'h'); c.setAttribute('stroke-width', .35); c.setAttribute('opacity', .5); svg.append(c); });
      const hole = document.createElementNS(NS, 'circle'); hole.setAttribute('r', 2.2); hole.setAttribute('cy', -2); hole.setAttribute('fill', '#000'); svg.append(hole);
    }
    this.dots = []; this.lines = []; this.halos = [];
    for (let s = 0; s < STRINGS; s++) {
      const a = this.angle(s);
      if (o.strings) {
        // strings run as chords across the body, like the hidden steel inside
        const l = document.createElementNS(NS, 'line');
        const a2 = a + Math.PI * (0.62 + 0.25 * Math.sin(s * 1.7));
        l.setAttribute('x1', Math.cos(a) * 44); l.setAttribute('y1', Math.sin(a) * 44);
        l.setAttribute('x2', Math.cos(a2) * 44); l.setAttribute('y2', Math.sin(a2) * 44);
        l.setAttribute('class', 'str'); svg.append(l); this.lines.push(l);
      }
      const R = o.strings ? 38 : o.radius * 100;
      const h = document.createElementNS(NS, 'circle');
      h.setAttribute('cx', Math.cos(a) * R); h.setAttribute('cy', Math.sin(a) * R); h.setAttribute('r', 4); h.setAttribute('fill', 'url(#glow)'); h.setAttribute('class', 's'); h.style.opacity = 0;
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', Math.cos(a) * R); c.setAttribute('cy', Math.sin(a) * R); c.setAttribute('r', o.sensorR); c.setAttribute('class', 's');
      svg.append(h, c); this.dots.push(c); this.halos.push(h);
    }
    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = '<radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".35" stop-color="#dff3ff" stop-opacity=".35"/><stop offset="1" stop-color="#dff3ff" stop-opacity="0"/></radialGradient>';
    svg.prepend(defs);
    host.append(svg);
    this.svg = svg;
    host.addEventListener('pointerdown', e => this.down(e));
    host.addEventListener('pointermove', e => this.move(e));
    host.addEventListener('pointerup', e => this.up(e));
    host.addEventListener('pointercancel', e => this.up(e));
    host.addEventListener('pointerleave', e => { this.hover = -1; if (e.pointerType === 'mouse') this.up(e); });
  }
  // string 0 sits at the bottom (like the sensor row on the real harp), rising clockwise
  angle(s) { return Math.PI / 2 + (s / STRINGS) * Math.PI * 2; }
  locate(e) {
    const r = this.host.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    let a = Math.atan2(y, x) - Math.PI / 2; a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const s = Math.round(a / (2 * Math.PI) * STRINGS) % STRINGS;
    const d = Math.hypot(x, y) / 0.5;                       // 0 centre … 1 edge
    let p = 0.25 + 0.75 * (1 - Math.min(1, d));              // nearer the centre = harder
    if (e.pressure && e.pressure !== 0.5 && e.pointerType !== 'mouse') p = Math.max(p * 0.5, e.pressure);
    if (e.shiftKey) p = Math.min(1, p + 0.4);
    return { s, p, d };
  }
  async down(e) {
    e.preventDefault();
    this.host.setPointerCapture?.(e.pointerId);
    Dream.human();
    if (!HARP.on) await soundOn();
    const { s, p } = this.locate(e);
    this.fingers.set(e.pointerId, { s, t0: performance.now() });
    HARP.touch(s, p);
    this.host.classList.add('awake');
  }
  move(e) {
    const { s, p, d } = this.locate(e);
    const f = this.fingers.get(e.pointerId);
    if (f) {
      // pressure grows the longer you hold
      const held = (performance.now() - f.t0) / 1000;
      const pp = Math.min(1, p + held * 0.12);
      if (s !== f.s) { if (![...this.fingers.values()].some(g => g !== f && g.s === f.s)) HARP.release(f.s); f.s = s; f.t0 = performance.now(); }
      HARP.touch(s, pp);
    } else if (HARP.on && e.pointerType === 'mouse' && d < 1.05 && s !== this.hover) {
      if (this.hover >= 0) HARP.strike(s, 0.14);              // brushing across = a breath on each string
      this.hover = s;
    }
  }
  up(e) {
    const f = this.fingers.get(e.pointerId); if (!f) return;
    this.fingers.delete(e.pointerId);
    if (![...this.fingers.values()].some(g => g.s === f.s)) HARP.release(f.s);
  }
  tick() {
    const g = HARP.glow;
    for (let s = 0; s < STRINGS; s++) {
      const v = g[s];
      this.halos[s].style.opacity = Math.min(0.9, v * 1.1);
      this.halos[s].setAttribute('r', 1.6 + v * 4.2);
      this.dots[s].style.fillOpacity = 0.45 + v * 0.55;
      if (this.lines[s]) { this.lines[s].style.stroke = `rgba(223,243,255,${0.22 + v * 0.78})`; this.lines[s].style.strokeWidth = 0.3 + v * 0.5; }
    }
  }
}

function startTick() {
  if (rafOn) return; rafOn = true;
  const loop = () => {
    rings.forEach(r => r.tick());
    hudTick();
    instruments.forEach(i => i.draw());
    page.querySelectorAll('.list li').forEach(li => li.style.setProperty('--e', HARP.glow[+li.dataset.s].toFixed(3)));
    page.querySelectorAll('.meter').forEach(m => [...m.children].forEach((b, s) => b.style.setProperty('--e', HARP.glow[s].toFixed(3))));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/* ── resonator block ─────────────────────────────────────────────── */
function resonator() {
  const d = el('div', 'reso-wrap');
  const row = el('div', 'reso');
  const drone = button('◦ the harp drones', 'Úlfur’s recording, sent through the strings');
  const mic = button('◦ microphone', 'Your room, sent through the strings');
  const file = el('label'); file.textContent = '◦ a sound of yours'; file.title = 'A file from your computer — it stays in your browser';
  const inp = el('input'); inp.type = 'file'; inp.accept = 'audio/*'; inp.hidden = true; file.append(inp);
  const amt = el('label'); amt.innerHTML = 'resonance <input type="range" min="0" max="1" step="0.01">';
  const range = amt.querySelector('input'); range.value = HARP.cfg.resonance;
  range.oninput = () => { HARP.cfg.resonance = +range.value; };
  drone.onclick = async () => { if (!HARP.on) await soundOn(); const on = !HARP.droneOn; await HARP.setDrone(on); setDroneWanted(on); sync(); };
  mic.onclick = async () => { if (!HARP.on) await soundOn(); await HARP.setMic(!HARP.micOn); sync(); };
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (!HARP.on) await soundOn();
    HARP.droneEl.src = URL.createObjectURL(f); HARP.droneEl.loop = true;
    await HARP.setDrone(true); file.firstChild.textContent = '◦ ' + f.name.slice(0, 28) + ' '; sync();
  };
  const sync = () => { drone.classList.toggle('on', !!HARP.droneOn); mic.classList.toggle('on', !!HARP.micOn); };
  HARP.onChange(sync);
  row.append(drone, mic, file, amt);
  const meter = el('div', 'meter'); for (let s = 0; s < STRINGS; s++) meter.append(el('i'));
  d.append(row, meter);
  sync();
  return d;
}

/* ── embeds ───────────────────────────────────────────────────────── */
function embed(b) {
  const u = b.url || '';
  let src = u, kind = 'audio';
  let m;
  if ((m = u.match(/open\.spotify\.com\/(album|track|playlist|artist)\/([\w]+)/))) src = `https://open.spotify.com/embed/${m[1]}/${m[2]}?theme=0`;
  else if (/soundcloud\.com/.test(u) && !/w\.soundcloud/.test(u)) src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(u)}&color=%23ffffff&visual=true&show_comments=false`;
  else if ((m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/))) { src = `https://www.youtube-nocookie.com/embed/${m[1]}`; kind = 'video'; }
  else if ((m = u.match(/vimeo\.com\/(\d+)/))) { src = `https://player.vimeo.com/video/${m[1]}?dnt=1`; kind = 'video'; }
  else if (/bandcamp\.com\/EmbeddedPlayer/.test(u)) src = u;
  const d = el('div', 'embed ' + kind);
  if (b.height) d.style.height = b.height + 'px';
  // outside players load on request: no third-party requests until asked
  const ph = html('div', 'ph', '◦ load player — ' + esc(new URL(src, location.href).hostname.replace('www.', '')));
  ph.onclick = () => { const f = el('iframe'); f.src = src; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.loading = 'lazy'; if (b.height) f.style.height = b.height + 'px'; d.replaceChildren(f); };
  d.append(ph);
  return d;
}

/* ── sound UI ─────────────────────────────────────────────────────── */
function droneWanted() { return localStorage.getItem('ulfur.drone') !== 'off'; }
function setDroneWanted(on) { localStorage.setItem('ulfur.drone', on ? 'on' : 'off'); }

async function soundOn() {
  await HARP.start();
  Dream.watch();
  if (PAGE?.drone && droneWanted()) HARP.setDrone(true);
  $('#snd').classList.add('on'); $('#snd').classList.remove('breathe');
  $('#snd').textContent = '• sound'; $('#sndmore').hidden = false;
  syncSound();
}
function soundOff() {
  Dream.stop(); Phrase.stopPlay();
  HARP.stop(); $('#snd').classList.remove('on'); $('#snd').textContent = '◦ sound'; $('#sndmore').hidden = true;
}
function syncSound() { $('#drone').classList.toggle('on', !!HARP.droneOn); $('#drone').textContent = (HARP.droneOn ? '• ' : '◦ ') + 'drone'; }
function wireSound() {
  $('#snd').classList.add('breathe');
  $('#snd').onclick = () => (HARP.on ? soundOff() : soundOn());
  $('#drone').onclick = async () => { const on = !HARP.droneOn; setDroneWanted(on); await HARP.setDrone(on); };
  $('#keep').onclick = () => {
    const chord = HARP.snapshot();
    if (!chord.length) return note('play something first — then keep it');
    const code = Segulharpa.encode(chord);
    localStorage.setItem('ulfur.chord', code);
    const url = location.href.split('#')[0].split('?')[0] + '?chord=' + code + location.hash;
    navigator.clipboard?.writeText(url).then(() => note('link copied — it plays this chord'), () => prompt('This link plays your chord:', url));
  };
  HARP.onChange(syncSound);
}
function note(t) { const n = $('#note'); n.textContent = t; n.classList.add('show'); clearTimeout(note.t); note.t = setTimeout(() => n.classList.remove('show'), 3200); }

/* someone left a chord: ?chord=… (or your own, from last time) */
async function maybeGift() {
  if (PREVIEW) return;
  const pq = new URLSearchParams(location.search).get('phrase');
  if (pq) {
    const ph = await Phrase.decode(pq);
    if (ph) {
      const g = $('#gift');
      g.innerHTML = `someone left a phrase in the harp · ${(ph.dur / 1000).toFixed(0)} s<button>◦ listen</button>`;
      g.hidden = false;
      g.querySelector('button').onclick = async () => { g.hidden = true; await soundOn(); Phrase.play(ph); };
      return;
    }
  }
  const q = new URLSearchParams(location.search).get('chord');
  const mine = localStorage.getItem('ulfur.chord');
  const code = q || mine; if (!code) return;
  const chord = Segulharpa.decode(code); if (!chord.length) return;
  const g = $('#gift');
  g.innerHTML = (q ? 'someone left a chord in the harp' : 'the harp still holds the chord you left') + '<button>◦ listen</button>';
  g.hidden = false;
  g.querySelector('button').onclick = async () => { g.hidden = true; await soundOn(); HARP.strikeChord(chord.map(([s, a]) => [s, 0.4 + a * 0.6])); };
  setTimeout(() => { g.hidden = true; }, 16000);
}

/* ── keys: every letter is a string ───────────────────────────────── */
function wireKeys() {
  const down = new Map();
  addEventListener('keydown', async e => {
    if (!SITE.site.keys || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.target.closest('input,textarea,select,[contenteditable]')) return;
    const s = KEYROWS.indexOf(e.key.toLowerCase()); if (s < 0) return;
    Dream.human();
    if (!HARP.on) await soundOn();
    const p = e.shiftKey ? 0.95 : 0.45;
    down.set(s, { t: performance.now(), p });
    HARP.touch(s, p);
  });
  addEventListener('keyup', e => {
    const s = KEYROWS.indexOf(e.key.toLowerCase()); if (s < 0 || !down.has(s)) return;
    down.delete(s); HARP.release(s);
  });
  // held keys press harder over time
  setInterval(() => { for (const [s, v] of down) HARP.touch(s, Math.min(1, v.p + (performance.now() - v.t) / 1000 * 0.15)); }, 80);
  addEventListener('blur', () => { down.clear(); HARP.releaseAll(); });
}

/* ── studio link (preview mode) ───────────────────────────────────── */
async function onStudio(e) {
  const m = e.data || {};
  if (m.type === 'site') {
    SITE = m.site;
    applySite();
    const want = m.slug ?? PAGE?.slug;
    const target = '#' + (want === 'index' ? '' : want);
    if (location.hash !== target && !(target === '#' && !location.hash)) { history.replaceState(null, '', target || '#'); }
    PAGE = null;           // force redraw
    await route(true, true);
    if (m.select != null) page.querySelector(`[data-bi="${m.select}"]`)?.classList.add('sel');
  }
  if (m.type === 'backdrop') {
    // fast path for slider drags: no re-render
    const err = await fields.set(m.backdrop);
    parent.postMessage({ type: 'shader-result', error: err }, '*');
  }
  if (m.type === 'harp') HARP.configure(m.harp);
  if (m.type === 'play') { if (!HARP.on) await soundOn(); HARP.strike(m.s, m.a ?? 0.6); }
  if (m.type === 'quality') fields.quality = m.q;
}

/* ── tiny helpers ─────────────────────────────────────────────────── */
function el(tag, cls) { const n = document.createElement(tag); if (cls) n.className = cls; return n; }
function html(tag, cls, h) { const n = el(tag, cls); n.innerHTML = h; return n; }
function button(t, title) { const b = el('button'); b.textContent = t; b.title = title || ''; return b; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
/* markdown-lite: **bold** *italic* [text](url) blank line = paragraph; HTML passes through */
export function md(s = '') {
  return String(s).split(/\n{2,}/).map(par => '<p>' + par
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${u}"${/^(https?:|mailto:)/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`)
    .replace(/\n/g, '<br>') + '</p>').join('');
}

boot();

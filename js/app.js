/* ════════════════════════════════════════════════════════════════════
   ÚLFUR — the site is a Segulharpa.
   Pages, menu and blocks are drawn from data/site.json. Every page has
   a field (backdrop) and a string; the field listens to the harp.
   In /studio the same code runs inside an iframe with ?preview and
   receives drafts by postMessage.
   ════════════════════════════════════════════════════════════════════ */

import { HARP, Segulharpa, STRINGS } from './harp.js?v=20261215141149';
import { Fields } from './fields.js?v=20261215141149';
import { Phrase, Dream } from './play.js?v=20261215141149';
import { instrumentBlock, DISC, FACE } from './instrument.js?v=20261215141149';
import { Drop } from './drop.js?v=20261215141149';
import { TUNE } from './tune.js?v=20261215141149';
import { DESIGN, CODE, freePage } from './design.js?v=20261215141149';

const $ = (s, el = document) => el.querySelector(s);
const PREVIEW = new URLSearchParams(location.search).has('preview');
const KEYROWS = 'zxcvbnmasdfghjklqwertyuio'; // 25 keys, low → high
let playMode = 'play', placePlay = null;
let SITE = null, PAGE = null, fields = null, nav = null, rings = [], instruments = [], rafOn = false, viaPortal = false, portalDone = null;
let magnets = [], drifts = [], strings = null;
const page = $('#page');

/* ── ULFUR: what your own JavaScript can hold on to (studio → Design → Code).
   ULFUR.block('name', (b, i) => node)    a new kind of block  (block type "Your own block")
   ULFUR.layout('name', page => node)     a new page layout    (type its name under Layout)
   ULFUR.on('page', page => …)            every time a page has been drawn ── */
const HOOKS = { page: [], leave: [] };
const API = window.ULFUR = {
  get site() { return SITE; }, get page() { return PAGE; }, get fields() { return fields; },
  harp: HARP, tune: TUNE, md, el, html,
  go: slug => { location.hash = slug === 'index' ? '' : slug; },
  on: (what, f) => { (HOOKS[what] = HOOKS[what] || []).push(f); },
  block: (name, make) => { OWN[name] = make; }, layout: (name, make) => { LAYOUTS[name] = make; },
  mk: (b, i = 0) => mk(b, i),
};
const OWN = {};
const hook = (what, x) => (HOOKS[what] || []).forEach(f => { try { f(x); } catch (e) { CODE.report('site', e); } });

/* ── boot ─────────────────────────────────────────────────────────── */
async function boot() {
  fields = window.FIELDS = new Fields($("#fields"));
  // phones: the mirrors follow the scroll; following the phone's tilt is a
  // choice (the tilt button by the sound), and the floating harp leans with it
  if (fields.touchy) (function lean() {
    requestAnimationFrame(lean);
    const f = $('#stay .float'); if (!f) return;
    const t = fields.tilt;
    if (!t) { if (f.style.getPropertyValue('--rx')) { f.style.removeProperty('--rx'); f.style.removeProperty('--ry'); } return; }
    f.style.setProperty('--rx', (-t[1] * 0.22).toFixed(2) + 'deg'); f.style.setProperty('--ry', (t[0] * 0.22).toFixed(2) + 'deg');
  })();
  fields.onError = msg => PREVIEW && parent.postMessage({ type: 'shader-error', msg }, '*');
  nav = window.DROP = new Drop($('#drop'), {
    energy: o => HARP.glow[SITE?.pages.find(p => p.slug === o.slug)?.string ?? 0] || 0,
    // resolves once the page has arrived behind the picture, so the picture can let go
    onEnter: o => new Promise(res => { portalDone = res; viaPortal = true; location.hash = o.slug; }),
    // a page that does not keep the front harp lets it go as the picture opens
    onStart: o => { const p = SITE.pages.find(p => p.slug === o.slug); if (!(p === SITE.pages[0] || p?.keepFloat)) $('#stay').classList.add('gone'); },
    onHover: (o, prev) => {
      const pg = x => x && SITE.pages.find(p => p.slug === x.slug);
      if (prev && !o) previewPage(pg(prev), false);
      if (o) { previewPage(pg(o), true); HARP.on && HARP.strike(pg(o)?.string ?? 0, 0.18); }
    },
  });
  if (PREVIEW) document.body.classList.add('preview');
  try {
    SITE = await (await fetch('data/site.json', { cache: PREVIEW ? 'no-store' : 'no-cache' })).json();   // no-cache: always ask whether it changed
  } catch (e) { page.innerHTML = '<div class="column">The site could not load its data.</div>'; document.body.classList.remove('booting'); return; }
  applySite();
  // your own code first, so its blocks and layouts are there when the first page is drawn (never waits more than 3 s)
  if (SITE.site.js) await Promise.race([CODE.site(SITE.site.js, API), new Promise(r => setTimeout(r, 3000))]);
  addEventListener('hashchange', () => route());
  // whatever happens below, the page is shown: one failing extra must
  // never leave the content hidden behind the loading veil
  const safe = f => { try { const r = f(); r?.catch?.(e => console.error(e)); } catch (e) { console.error(e); } };
  const first = (async () => { try { await route(true); } catch (e) { console.error(e); } })();
  safe(wireSound); safe(wireTilt); safe(wireKeys); safe(wireMenu); safe(maybeGift);
  document.body.classList.remove('loading');
  reveal(first);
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
  DESIGN.site(s);
  if (fields) { fields.font = DESIGN.fontTitle; fields.monoFont = DESIGN.fontMono; }
  if (nav) { nav.plain = DESIGN.trans !== 'sweep'; nav.pace = DESIGN.speed || 1; }
  HARP.configure(s.harp || {});
  drawMenu();
}

/* ── the first arrival: nothing shows in pieces. Once the field's picture
   and the floating harp are in (never more than 2.5 s), everything fades
   in together. ─────────────────────────────────────────────────────── */
async function reveal(first) {
  const B = document.body;
  if (PREVIEW) { B.classList.remove('booting'); return; }
  const harp = first.then(() => {
    const im = $('#stay .float img') || page.querySelector('.float img');
    if (!im || (im.complete && im.naturalWidth)) return;
    return new Promise(r => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); });
  });
  await Promise.race([Promise.all([first, harp]), wait(2500)]);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // the field has drawn a frame
  B.classList.add('unboot'); B.classList.remove('booting');
  setTimeout(() => B.classList.remove('unboot'), 1600);
  // once the first page is in, get every other page's field ready in idle
  // moments (one at a time), so later page changes have nothing heavy to do
  setTimeout(() => {
    const todo = (SITE?.pages || []).filter(p => p.backdrop && !p.hidden && p !== PAGE).map(p => p.backdrop);
    const idle = window.requestIdleCallback || (f => setTimeout(f, 200));
    const step = () => { const bd = todo.shift(); if (!bd) return; Promise.resolve(fields.warm?.(bd)).finally(() => idle(step, { timeout: 2000 })); };
    idle(step, { timeout: 2000 });
  }, 3500);
}

/* ── routing ──────────────────────────────────────────────────────── */
function slugFromHash() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split(/[?~]/)[0];
  if (!h) return 'index';
  const p = SITE.pages.find(p => p.slug === h || (p.aliases || []).some(a => a.toLowerCase() === h.toLowerCase()));
  return p ? p.slug : h.toLowerCase();
}

/* a pause in a page change, at the pace set in the studio */
const beat = ms => wait(ms * DESIGN.speed);
async function route(first = false, keepScroll = false) {
  let slug = slugFromHash();
  if (slug === 'resonance' && SITE.pages.find(p => p.slug === 'resonance')?.hidden && !PREVIEW) { playMode = 'resonance'; history.replaceState(null, '', '#play'); slug = 'play'; }
  let next = SITE.pages.find(p => p.slug === slug && (!p.hidden || PREVIEW)) || SITE.pages[0];
  const changed = next !== PAGE;
  if (!first && changed && !(next === SITE.pages[0] || next.keepFloat)) $('#stay').classList.add('gone');
  const wasLens = fields.type === 'kaleidoscope';
  const portal = viaPortal; viaPortal = false;
  // a page that opens already folded (Works) is never shown as a flat picture
  const straight = next.fold === false;
  // the next page's picture starts loading now, while this one leaves
  const ready = !first && changed && next.backdrop ? fields.warm?.(next.backdrop) : null;
  if (!first && changed) {
    page.classList.add('out');
    if (portal) await beat(60);
    else if (DESIGN.trans === 'sweep' && wasLens && fields.ok && !next.backdrop?.text && !straight) {
      // UNFOLD: the mirrors open out to a single pane while the next picture pours in
      if (next.backdrop?.image) fields.preview(next.backdrop.image, 300);
      fields.tween('slices', 1, 760); fields.tween('zoom', 90, 760);
      await beat(700);
    } else await beat(420);
  }
  if (PAGE || first) { CODE.leave(); if (PAGE) hook('leave', PAGE); }
  PAGE = next;
  DESIGN.page(PAGE);
  document.body.classList.toggle('nopin', !!(PAGE.work || PAGE.hidePin));
  document.title = PAGE.slug === 'index' ? SITE.site.title : `${PAGE.title.replace(/<[^>]+>/g, '')} — ${SITE.site.title}`;
  // the field goes all the way out (its whole fade) before it is swapped, so the swap never shows
  if (changed && !first && (!wasLens || straight || DESIGN.trans !== 'sweep') && !portal) { $('#fields').classList.add('out'); await Promise.all([beat(560), ready]); }
  else if (ready) await Promise.race([ready, wait(1200)]);
  // from a name in the mirrors to that work's own page: the name stays, and
  // the bright hovered copy settles into the page's quieter one
  const carry = !first && PAGE.backdrop?.text && fields.tex2?.type && fields.mix > 0.2;
  fields.cur = {}; fields.tw = {};
  if (!carry) { fields.preview(null, 10); fields.mix = 0; }
  const err = await fields.set(PAGE.backdrop || { type: 'none' });
  if (carry) fields.preview(null, 1600);
  if (DESIGN.trans === 'sweep' && fields.type === 'kaleidoscope' && changed && !first && PAGE.fold !== false && !PAGE.backdrop?.text) {
    // FOLD: arriving in a kaleidoscope, the single pane folds into its mirrors.
    // Through the dropdown it folds slower, out of the picture that is fading away.
    fields.cur.slices = 1; fields.cur.zoom = 90;
    const t = portal ? 2200 : 1300;
    fields.tween('slices', null, t); fields.tween('zoom', null, t);
  }
  if (PREVIEW) parent.postMessage({ type: 'route', slug: PAGE.slug, shaderError: err }, '*');
  render();
  hook('page', PAGE);
  if (PAGE.js) CODE.page(PAGE.js, API, PAGE);
  if (!keepScroll && changed) scrollTo(0, 0);          // to the top while it is still hidden, never a visible jump
  // one drawn frame of the new field and page before they fade in
  if (changed && !first) await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  $('#fields').classList.remove('out');
  page.classList.remove('out');
  drawMenu(); drawPin(); drawOrbs();
  if (HARP.on && changed && !first) HARP.strike(PAGE.string ?? 0, 0.35);
  // a drone that is playing keeps playing from page to page; a page with its own
  // drone starts it (unless it was switched off)
  if (HARP.on && !HARP.droneOn && PAGE.drone && droneWanted()) HARP.setDrone(true);
  if (portal) { portalDone?.(); portalDone = null; }
}

/* ── the reading strip: where the field holds still ───────────────── */
function placeGlass() {
  const col = page.querySelector('.column');
  // phones: the column is the whole width, so the glass would hide the field; there the text is a card instead (css)
  if (!col || SITE.site.glass === false || PAGE.glass === false || innerWidth < 760) { fields.glassT = 0; return; }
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

/* ── the menu: every page is a string under the home link ── */
function drawOrbs() {
  if (!nav?.ok) return;
  const items = (SITE.site.menu || []).filter(m => m.label && !m.hidden && !/^(https?:|mailto:)/.test(m.to))
    .map(m => ({ m, p: SITE.pages.find(p => p.slug === m.to) })).filter(x => x.p && (!x.p.hidden || PREVIEW))
    .map(({ m, p }) => ({ slug: p.slug, label: m.label, blurb: p.blurb || '', image: p.lens?.image || p.backdrop?.image || 'images/quarry-texture.jpg', slices: p.lens?.slices ?? 6, here: p === PAGE,
      kal: p.fold === false && p.backdrop?.type === 'kaleidoscope' ? (p.backdrop.params?.slices ?? 24) : 0,
      melt: p.fold === false && p.backdrop?.type === 'ripple' }));
  nav.set(items);
  nav.setMode(PAGE.slug === 'index' ? 'home' : 'dock');
  document.body.dataset.page = PAGE.slug;
  document.body.dataset.layout = PAGE.layout || 'column';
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
    if (ext) { a.target = '_blank'; a.rel = 'noopener'; a.classList.add('ext'); }
    else {
      const p = SITE.pages.find(p => p.slug === m.to);
      if (p === PAGE) a.classList.add('here');
      a.addEventListener('pointerenter', () => { previewPage(p, true); HARP.on && p && HARP.strike(p.string ?? 0, 0.18); });
      a.addEventListener('pointerleave', () => previewPage(p, false));
    }
    L.append(a);
  }
  $('#dot').onclick = () => { location.hash = ''; };
}
function wireMenu() {
  $('#links').addEventListener('click', e => { if (e.target.closest('a')) $('#menu').classList.remove('open'); });
}

function drawPin() {
  const pin = $('#pin'); pin.innerHTML = '';
  // the small record player comes first; it is the same element on every page
  pin.append(TUNE.node()); TUNE.set(SITE.site.music);
  for (const m of SITE.site.menu || []) {
    if (!m.label || m.hidden || !/^(https?:|mailto:)/.test(m.to)) continue;
    const a = el('a'); a.href = m.to; a.target = '_blank'; a.rel = 'noopener'; a.textContent = m.label;
    pin.append(a);
  }
}

/* ALBUM PLAYER: play/pause, the song that is on, a line to move in it, and
   the track list itself as the playlist. It drives the one site player
   (js/tune.js), so the song goes on when you leave the page. */
function albumPlayer(A, ul) {
  const box = el('div', 'album');
  box.innerHTML = '<div class="ahead"><button class="ap" type="button" aria-label="Play the album"><i></i></button>'
    + '<div class="anow"><b></b><span class="atime"></span></div></div><div class="abar" aria-hidden="true"><i></i></div>';
  box.append(ul);
  const mine = () => TUNE.album === A.tag;
  const play = j => TUNE.queue(A.tag, A.songs, j);
  box.querySelector('.ap').onclick = () => mine() ? TUNE.toggle() : play(0);
  ul.querySelectorAll('li.asong').forEach(li => {
    const go = () => play(+li.dataset.k);
    li.addEventListener('click', go);
    li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
  box.querySelector('.abar').onclick = e => {
    const a = TUNE.a; if (!mine() || !a.duration) return;
    const r = e.currentTarget.getBoundingClientRect(); a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * a.duration;
  };
  const t2 = v => isFinite(v) ? Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0') : '–:––';
  const draw = () => {
    if (!box.isConnected && box.dataset.built) { TUNE.a.removeEventListener('timeupdate', draw); document.removeEventListener('tune', draw); return; }
    if (box.isConnected) box.dataset.built = 1;
    const on = mine(), j = on ? TUNE.i : 0, a = TUNE.a, playing = on && TUNE.playing;
    box.classList.toggle('on', playing);
    box.querySelector('.ap').setAttribute('aria-label', playing ? 'Pause' : 'Play the album');
    box.querySelector('.anow b').textContent = A.songs[j]?.title || '';
    box.querySelector('.atime').textContent = on && a.duration ? t2(a.currentTime) + ' / ' + t2(a.duration) : A.songs.length + (A.songs.length > 1 ? ' songs' : ' song');
    box.querySelector('.abar i').style.transform = `scaleX(${on && a.duration ? a.currentTime / a.duration : 0})`;
    ul.querySelectorAll('li.asong').forEach(li => li.classList.toggle('now', on && +li.dataset.k === TUNE.i));
  };
  TUNE.a.addEventListener('timeupdate', draw); document.addEventListener('tune', draw);
  draw();
  return box;
}

function markSong() {
  const m = TUNE.now, on = TUNE.playing;
  page.querySelectorAll('.list li.song').forEach(li => li.classList.toggle('now', on && !!m && TUNE.find(li.querySelector('.t')?.textContent) === TUNE.i));
}
document.addEventListener('tune', markSong);

/* on a work's own page the text is a card over the mirrors: a click anywhere
   outside it closes it, back to the list of works */
let navWasOpen = false;
addEventListener('pointerdown', () => { navWasOpen = !!nav?.open; }, true);
addEventListener('click', e => {
  if (!PAGE?.work || e.defaultPrevented || navWasOpen) return;
  if (e.target.closest('a,button,input,select,label,textarea,iframe,#drop,#menu,#pin,#sound,#stay,#gift')) return;
  const col = page.querySelector('.column'); if (!col) return;
  const phone = innerWidth < 760, card = phone ? col.querySelector('.grid') || col : col;
  const r = card.getBoundingClientRect();
  if (e.clientX >= r.left && e.clientX <= r.right && (!phone || (e.clientY >= r.top && e.clientY <= r.bottom))) return;   // inside the text
  const back = (PAGE.blocks || []).map(b => /\]\((#[\w-]+)\)/.exec(b.text || '')?.[1]).find(Boolean);
  location.hash = back || '#works';
});

/* the small line written above a name in the mirrors */
const typeSub = it => [it.year, it.note].filter(Boolean).join(' · ').replace(/<[^>]+>|\*/g, '').slice(0, 30);

/* ── blocks ───────────────────────────────────────────────────────── */
function mk(b, i) {
  if (b.hidden && !PREVIEW) return null;
  let node = null;
  try { node = b.type === 'custom' ? OWN[b.name]?.(b, i) : BLOCKS[b.type] ? BLOCKS[b.type](b, i) : null; } catch (e) { console.error(e); }
  if (b.type === 'custom' && !node && PREVIEW) node = html('div', 'small', 'no block called \u201c' + esc(b.name || '') + '\u201d yet: add it with ULFUR.block() in Design \u2192 Code');
  if (!node) return null;
  node.classList.add('blk');
  if (b.width && b.width !== 'full') node.classList.add(b.width);
  if (b.align) node.classList.add(b.align);
  if (b.hidden) { node.classList.add('hiddenblk'); node.dataset.note = b.note || ''; }
  node.dataset.bi = i;
  DESIGN.block(node, b);
  return node;
}
/* ── STAY: the front page's floating harp lives outside the page, so on the
   pages that keep it (the front page, and any page with keepFloat, e.g.
   Segulharpa) it does not move or flicker while everything else changes ── */
const frontFloat = () => (SITE.pages[0].blocks || []).find(b => b.type === 'float' && !b.hidden);
function placeStay() {
  const S = $('#stay'), fb = frontFloat();
  const home = PAGE === SITE.pages[0];
  // on a free or blank front page the harp is a block like any other, placed with the rest
  const own = home && /^(free|blank)$/.test(PAGE.layout || '');
  const keep = fb && !own && (home || PAGE.keepFloat);
  if (keep && (!S.firstChild || S.dataset.src !== JSON.stringify(fb))) {
    S.replaceChildren(BLOCKS.float(fb)); S.dataset.src = JSON.stringify(fb);
  }
  S.classList.toggle('gone', !keep);
  S.dataset.mode = home ? 'home' : PAGE.floatLink ? 'door' : 'guest';
  const f = S.querySelector('.float');
  if (f) {
    let hint = f.querySelector('.hint'); if (!hint) { hint = el('span', 'hint'); f.append(hint); }
    hint.textContent = !home && PAGE.floatLink ? (PAGE.floatHint || 'play') : '';
  }
  stayScroll();
}
// on a guest page the harp sits where it was, then rides up with the page as you scroll
function stayScroll() {
  const S = $('#stay'); if (!S) return;
  S.style.transform = S.dataset.mode !== 'home' ? `translateY(${-scrollY}px)` : '';
}
addEventListener('scroll', stayScroll, { passive: true });
// phones: on the front page the menu's push moves the mirrors' centre with the harp
document.addEventListener('menupush', e => { if (fields?.ok && (PAGE === SITE.pages[0] || fields.pushY)) fields.push(PAGE === SITE.pages[0] ? e.detail.px : 0, e.detail.open); });

/* WORKS on a phone (no hover): an invisible line a little above the middle of
   the screen. The work that crosses it as you scroll is the one selected —
   it steps out, shows its note, and the field types its name, as a hover does. */
let selLi = null;
function scrollSelect() {
  if (!matchMedia('(hover: none)').matches) return;
  const wrap = page?.querySelector('.index'); 
  const rows = wrap ? [...wrap.querySelectorAll('.list li')] : [];
  if (!rows.length) { selLi = null; return; }
  // the line sits a little higher at the very top, so the first work is in focus as the page opens
  const line = innerHeight * (0.3 + 0.12 * Math.min(1, scrollY / (innerHeight * 0.3)));
  let best = null, bd = Infinity;
  for (const li of rows) {
    const r = (li.querySelector('.t') || li).getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - line);
    if (d < bd) { bd = d; best = li; }
  }
  // between the lists nothing is selected; past either end of the list the
  // first / last work stays selected (else at the very bottom its note opening
  // and closing would change the page's length and make it flicker)
  if (bd > innerHeight * 0.16) {
    const r = (best.querySelector('.t') || best).getBoundingClientRect(), c = (r.top + r.bottom) / 2;
    const past = (best === rows[rows.length - 1] && c < line) || (best === rows[0] && c > line);
    if (!past) best = null;
  }
  // a little stickiness: the note opening and closing moves the rows, so the
  // selection only moves on when the next row is clearly nearer the line
  if (best && selLi && best !== selLi && selLi.isConnected) {
    const r = (selLi.querySelector('.t') || selLi).getBoundingClientRect();
    if (Math.abs((r.top + r.bottom) / 2 - line) < bd + 28) best = selLi;
  }
  if (best === selLi) return;
  selLi?.classList.remove('sel'); selLi = best;
  wrap.classList.toggle('focusing', !!best);
  if (best) { best.classList.add('sel'); best.dispatchEvent(new PointerEvent('pointerenter')); }
  else if (PAGE.typefeed && fields?.ok) fields.preview(null, 900);
}
addEventListener('scroll', scrollSelect, { passive: true });

function render() {
  rings = []; instruments = []; magnets = []; drifts = []; strings = null;
  selLi = null; setTimeout(scrollSelect, 700);       // works on a phone: the row on the line is selected
  TUNE.node(); TUNE.set(SITE.site.music);            // before the lists, so their names know their songs
  page.innerHTML = '';
  const L = PAGE.layout || 'column';
  if (LAYOUTS[L]) page.append(LAYOUTS[L](PAGE));
  else {
    const wrap = el('div', L === 'stage' ? 'stage' : L === 'index' ? 'index' : 'column');
    const grid = L === 'stage' ? wrap : el('div', 'grid');
    if (grid !== wrap) wrap.append(grid);
    (PAGE.blocks || []).forEach((b, i) => {
      if (b === frontFloat() && PAGE === SITE.pages[0]) return;      // it lives in #stay, outside the page
      const n = mk(b, i); n && grid.append(n);
    });
    page.append(wrap);
  }
  placeStay();
  requestAnimationFrame(() => { placeGlass(); wireFeed(); measure(); });
  if (L === 'play') setPlayMode(playMode); else placePlay = null;
  document.fonts?.ready.then(() => requestAnimationFrame(measure));
  if (PREVIEW) page.querySelectorAll('[data-bi]').forEach(n => n.addEventListener('click', e => {
    if (e.target.closest('a,button,.face,.float,iframe') && !page.querySelector('.arrange')) return;
    parent.postMessage({ type: 'pick', index: +n.dataset.bi }, '*');
  }));
  startTick();
}

/* ════ the page layouts ════════════════════════════════════════════ */
const LAYOUTS = {
  /* FREE — every block stands exactly where it was put (js/design.js) */
  free: P => freePage(P, mk, drifts, PREVIEW && !!window.ARRANGE),
  /* BLANK — only the blocks, one after another, with no layout of ours */
  blank(P) { const w = el('div', 'blank'); (P.blocks || []).forEach((b, i) => { const n = mk(b, i); n && w.append(n); }); return w; },

  /* ORBIT — a title as big as the screen, then text carried in glass
     lenses and pictures, drifting at different depths as you scroll */
  orbit(P) {
    const wrap = el('div', 'orbit' + (P.keepFloat ? ' above' : ''));   // with the front harp in the middle, the title goes above it
    const all = (P.blocks || []).map((b, i) => [b, i]).filter(([b]) => !b.hidden || PREVIEW);
    const hero = el('section', 'hero');
    let k = 0;
    if (all[0] && all[0][0].type === 'text') {
      const t = mk(...all[0]); hero.append(t); k = 1;
      hero.style.setProperty('--n', Math.max(6, (t.querySelector('b')?.textContent || t.textContent).trim().length));
    }
    if (all[k] && all[k][0].type === 'text' && (all[k][0].text || '').length < 140 && /\]\(/.test(all[k][0].text)) { const n = mk(...all[k]); n.classList.add('herolink'); hero.append(n); k++; }
    // a picture marked "hero" sits under the title and fills the rest of the first screen
    if (all[k] && all[k][0].type === 'image' && all[k][0].hero) {
      const f = mk(...all[k]); f.classList.add('heropic'); f.querySelector('img').loading = 'eager';
      f.querySelector('img').style.width = ''; hero.append(f); wrap.classList.add('pichero'); k++;
    }
    hero.append(el('div', 'cue'));
    wrap.append(hero);
    const flow = el('div', 'flow');
    let side = 0, n = 0, leaves = 0;
    for (const [b, i] of all.slice(k)) {
      if (b.type === 'space' || b.type === 'bullets') continue;
      let node = mk(b, i); if (!node) continue;
      if (['text', 'small', 'mono'].includes(b.type)) {
        const short = node.textContent.trim().length < 60;
        node = leafOf(node, b.type);
        if (short) node.classList.add('mini');
      }
      else if (b.type === 'image') node.classList.add('pic');
      else node.classList.add('wide');
      const lone = node.classList.contains('wide');
      node.classList.add(lone ? 'C' : side ? 'R' : 'L');
      if (!lone) side ^= 1;
      node.style.setProperty('--o', ((n * 37) % 9) + 'vw');
      if (n && !lone && node.classList.contains('disc')) node.classList.add('rise');
      drifts.push({ el: node, depth: lone ? 0 : [0.08, -0.06, 0.14, -0.1, 0.04][n % 5] });
      flow.append(node); n++;
    }
    wrap.append(flow);
    return wrap;
  },

  /* MANIFESTO — the words themselves are filings in a field: they lean
     away from the cursor. Names are hollow until you touch them. */
  manifesto(P) {
    const wrap = el('div', 'manifesto');
    const left = el('div', 'mtext'), right = el('div', 'mside');
    let titled = false;
    (P.blocks || []).forEach((b, i) => {
      if (b.type === 'space' || b.type === 'bullets') return;
      const n = mk(b, i); if (!n) return;
      if (b.type === 'text' && !titled && /^\*\*[^*]+\*\*$/.test((b.text || '').trim())) { titled = true; n.classList.add('vtitle'); wrap.style.setProperty('--n', n.textContent.trim().length); wrap.append(n); return; }
      if (b.type === 'image' && b.under) { n.classList.add('under'); left.append(n); return; }
      if (b.type === 'image') { n.classList.add('capsule'); right.append(n); return; }
      if (b.type === 'text') { n.classList.add('filings'); filings(n); }
      if (b.type === 'small') n.classList.add('coda');
      left.append(n);
    });
    wrap.append(left); if (right.children.length) wrap.append(right); else wrap.classList.add('solo');
    return wrap;
  },

  /* PLAY — the quarry photograph, and the instrument sitting exactly where
     it stands in it, playable. A giant word and a few lines above, the
     controls below; RESONANCE is the second way to play it: outside sound
     sent through the strings, with the sand on its plate around the disc. */
  play(P) {
    const wrap = el('div', 'playroom'); wrap.dataset.mode = playMode;
    const photo = el('img', 'quarry'); photo.src = DISC.photo; photo.alt = ''; photo.setAttribute('aria-hidden', 'true');
    const vig = el('div', 'vignette');
    const disc = el('div', 'pdisc');
    const head = el('header', 'phead'), foot = el('footer', 'pfoot');
    const tabs = el('div', 'ptabs'), right = el('div', 'pright');
    // (on a phone there is no PLAY pill: RESONANCE is a toggle, tap it again to go back to playing)
    const tab = (m, label) => { const t = button(label); t.dataset.m = m; t.onclick = () => setPlayMode(m === 'resonance' && playMode === 'resonance' && innerWidth < 760 ? 'play' : m); tabs.append(t); return t; };
    tab('play', 'play'); tab('resonance', 'resonance');
    const playCtl = el('div', 'pctl play'), resoCtl = el('div', 'pctl resonance');
    let titled = false;
    (P.blocks || []).forEach((b, i) => {
      if (b.type === 'space') return;
      if (b.type === 'resonator') { resoCtl.append(resonator(b)); return; }
      const n = mk(b, i); if (!n) return;
      if (b.type === 'instrument') {
        disc.append(n.querySelector('.surface-wrap'));
        n.querySelector('.caption')?.remove();
        playCtl.append(...n.children);
        return;
      }
      if (b.type === 'text' && !titled) { titled = true; n.classList.add('ptitle'); head.append(n); return; }
      n.classList.add(/resonance|outside sound|microphone/i.test(n.textContent) ? 'for-resonance' : 'for-play');
      head.append(n);
    });
    // one footer line: play | resonance | tuning, and in resonance the three
    // sources as the same pills, with the resonance slider at the end of the line
    // …and in play, every instrument button on that same line too
    const tun = playCtl.querySelector('.tuning');
    playCtl.querySelectorAll('.controls > button').forEach(b => { b.classList.add('pill', 'play-only'); tabs.append(b); });
    playCtl.querySelector('.controls')?.remove();
    const con = resoCtl.querySelector('.console');
    if (con) {
      con.querySelectorAll('.src').forEach(s => { s.classList.add('pill', 'reso-only'); tabs.append(s); });
      const amt = con.querySelector('.amt'); if (amt) { amt.classList.add('reso-only', 'pamt'); right.append(amt); }
      con.remove();
    }
    // tuning sits at the far right of the line, after the resonance slider
    if (tun) { tun.classList.add('pill'); right.append(tun); }
    foot.append(right);
    foot.append(tabs, playCtl, resoCtl);
    // a quick loading mark until the photograph and the harp's face are in
    const wait = el('div', 'ploading'); wait.innerHTML = '<i></i><span>loading</span>';
    wrap.classList.add('loading');
    const face = new Image(); face.src = FACE.src;
    const ready = im => im.complete && im.naturalWidth ? Promise.resolve() : new Promise(r => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); });
    Promise.race([Promise.all([ready(photo), ready(face)]), new Promise(r => setTimeout(r, 8000))])
      .then(() => requestAnimationFrame(() => wrap.classList.remove('loading')));
    wrap.append(photo, vig, disc, head, foot, wait);
    // the photo is scaled so the disc is a good size, and placed so the disc is
    // in the middle of the screen; the playable disc is laid exactly on it
    const place = () => {
      const W = innerWidth, H = innerHeight, phone = W < 760;
      // phones: the 25 sensors are what you play, so their arc (the lower part
      // of the disc, about 1.25 r wide) fills the width of the screen, in the
      // space between the words above and the buttons below
      const band = phone && [H * 0.34, H - 125], bandR = phone && Math.min(W * 0.72, (band[1] - band[0]) / 0.6);
      const D = phone ? 2 * bandR : Math.min(H * 0.5, W * 0.4);
      const s = Math.max(D / (2 * DISC.r), W / DISC.w, H / DISC.h);
      const want = phone ? [W / 2 - 0.033 * DISC.r * s, (band[0] + band[1]) / 2 - 0.635 * DISC.r * s] : [W / 2, H * 0.5];
      const L = Math.min(0, Math.max(W - DISC.w * s, want[0] - DISC.cx * s));
      const T = Math.min(0, Math.max(H - DISC.h * s, want[1] - DISC.cy * s));
      Object.assign(photo.style, { width: DISC.w * s + 'px', height: DISC.h * s + 'px', left: L + 'px', top: T + 'px' });
      const x = L + DISC.cx * s, y = T + DISC.cy * s, r = DISC.r * s;
      Object.assign(disc.style, { left: x - r + 'px', top: y - r + 'px', width: 2 * r + 'px', height: 2 * r + 'px' });
      wrap.style.setProperty('--dx', x + 'px'); wrap.style.setProperty('--dy', y + 'px'); wrap.style.setProperty('--dr', r + 'px');
      // the sand plate (resonance) is centred on the disc, a little larger
      const m = Math.min(W, H);
      // (on a phone the sand lies ON the harp, exactly its size and centred on it;
      // the harp fades to a ghost under it, so the whole plate shows and plays)
      const pr = phone ? r : r * 1.55;
      wrap.style.setProperty('--pr', pr + 'px'); wrap.style.setProperty('--pin', phone ? 0 : 1 / 1.55);
      Object.assign(fields.cur, { plateX: (x / W - 0.5) * 2, plateY: -(y / H - 0.5) * 2, plate: pr / (m / 2) });
      // (the backdrop's own picture under the plate would sit off the harp there: the ghost harp replaces it)
      if (phone) fields.cur.image = 0; else delete fields.cur.image;
    };
    placePlay = place;
    requestAnimationFrame(place);
    return wrap;
  },

  /* SAND — the plate is the page: a giant word, the strings standing
     over the sand, and a console of lenses at the bottom */
  sand(P) {
    const wrap = el('div', 'sandpage');
    let titled = false, smalls = 0;
    (P.blocks || []).forEach((b, i) => {
      if (b.type === 'space' || b.type === 'bullets') return;
      const n = mk(b, i); if (!n) return;
      if (b.type === 'text' && !titled) { titled = true; n.classList.add('stitle'); }
      else if (b.type === 'small') n.classList.add(smalls++ ? 'fine' : 'intro');
      wrap.append(n);
    });
    strings = el('div', 'strings'); strings.setAttribute('aria-hidden', 'true');
    for (let s = 0; s < STRINGS; s++) strings.append(el('i'));
    wrap.append(strings);
    return wrap;
  },
};

function setPlayMode(m) {
  playMode = m;
  page.querySelector('.playroom')?.setAttribute('data-mode', m);
  page.querySelectorAll('.ptabs button[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  // resonance: twice the sand, a little brighter
  if (fields) { fields.cur.grains = m === 'resonance' ? 128 : 64; fields.cur.bright = m === 'resonance' ? 0.62 : 0.5; }
}

/* SAND THAT SOUNDS: in resonance, dragging through the sand plays the strings.
   Around the plate is the string (the 25 lit points on its rim), the distance
   from the rim is the harmonic, and how fast you move is how hard you press. */
const sandHand = new Map();
function sandAt(e) {
  const room = page.querySelector('.playroom[data-mode="resonance"]'); if (!room) return null;
  const cs = getComputedStyle(room), cx = parseFloat(cs.getPropertyValue('--dx')), cy = parseFloat(cs.getPropertyValue('--dy')), R = parseFloat(cs.getPropertyValue('--pr')) || parseFloat(cs.getPropertyValue('--dr')) * 1.55;
  const x = (e.clientX - cx) / R, y = (e.clientY - cy) / R, r = Math.hypot(x, y);
  if (!(r < 1.05)) return null;
  let a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI;              // clockwise from the top, as the rim is drawn
  const s = Math.round(a / (2 * Math.PI) * STRINGS) % STRINGS;
  // the disc covers the middle of the plate (not on a phone), so depth is measured across the sand that shows
  const pin = parseFloat(cs.getPropertyValue('--pin')), inner = isNaN(pin) ? 1 / 1.55 : pin, u = Math.max(0, Math.min(1, (r - inner) / (1 - inner)));
  const h = 1 + Math.min(5, Math.floor((1 - u) * 6));                    // deeper towards the disc, higher harmonics
  return { s, h, r: u };
}

/* …and with a drone (or your own sound) playing, the sand also BENDS it:
   towards the middle of the plate the recording slows and sinks, up to an
   octave, like a tape held back, and pours more of itself into the strings.
   Let go and it drifts back to where it was. */
let droneWant = 1, droneSendWant = 0.8;
function bendDrone(r) {
  if (!HARP.droneOn || !HARP.droneEl) return;
  droneWant = 0.5 * Math.pow(2, r);                                      // rim: as recorded · middle: an octave down
  droneSendWant = 0.8 + (1 - r) * 1.0;
}
setInterval(() => {
  const d = HARP.droneEl; if (!d || !HARP.on) return;
  const held = sandHand.size && HARP.droneOn;
  const want = held ? droneWant : 1, send = held ? droneSendWant : 0.8;
  const now = d.playbackRate || 1;
  if (Math.abs(want - now) < 0.002) { if (now !== want) d.playbackRate = want; }
  else {
    d.preservesPitch = d.webkitPreservesPitch = d.mozPreservesPitch = false;   // pitch moves with speed, like tape
    d.playbackRate = now + (want - now) * (held ? 0.12 : 0.04);
  }
  if (HARP.droneOn && HARP.droneSend) HARP.droneSend.gain.setTargetAtTime(send, HARP.ctx.currentTime, 0.3);
}, 40);
addEventListener('pointerdown', async e => {
  if (PAGE?.layout !== 'play' || e.button > 0) return;
  if (e.target.closest?.('a,button,input,select,label,.pdisc,#drop,#sound,#menu,.ptabs,.pfoot')) return;
  const at = sandAt(e); if (!at) return;
  if (!HARP.on) await soundOn();
  sandHand.set(e.pointerId, { ...at, x: e.clientX, y: e.clientY, t: performance.now(), p: 0.35 });
  HARP.touch(at.s, 0.35, at.h);
  bendDrone(at.r);
});
addEventListener('pointermove', e => {
  const hd = sandHand.get(e.pointerId); if (!hd) return;
  const at = sandAt(e);
  if (!at) { HARP.release(hd.s); sandHand.delete(e.pointerId); return; }
  const now = performance.now(), v = Math.hypot(e.clientX - hd.x, e.clientY - hd.y) / Math.max(8, now - hd.t);
  const p = Math.min(1, 0.25 + v * 0.6);
  if (at.s !== hd.s) { HARP.release(hd.s); hd.s = at.s; }
  hd.p += (p - hd.p) * 0.4; hd.h = at.h; hd.x = e.clientX; hd.y = e.clientY; hd.t = now;
  HARP.touch(hd.s, hd.p, hd.h);
  bendDrone(at.r);
}, { passive: true });
const sandUp = e => { const hd = sandHand.get(e.pointerId); if (hd) { HARP.release(hd.s); sandHand.delete(e.pointerId); } };
addEventListener('pointerup', sandUp); addEventListener('pointercancel', sandUp);
addEventListener('resize', () => PAGE?.layout === 'play' && placePlay?.());

/* text on a leaf: a plain pane of smoked glass with a hairline, centred */
function leafOf(node, kind) {
  const d = el('div', 'leaf ' + kind);
  d.append(node);
  d.addEventListener('pointerenter', () => HARP.on && HARP.strike((PAGE.string ?? 0) + (+node.dataset.bi % 5), 0.12));
  return d;
}
/* text in a glass lens: two floats shaped as the outside of a circle */
function discOf(node, kind) {
  const d = el('div', 'disc ' + kind);
  d.append(el('span', 'sl'), el('span', 'sr'), node);
  d.addEventListener('pointerenter', () => HARP.on && HARP.strike((PAGE.string ?? 0) + (+node.dataset.bi % 5), 0.12));
  return d;
}
function fitDisc(d) {
  if (innerWidth < 760 || d.classList.contains('mini')) { d.style.removeProperty('--d'); return; }
  const len = d.textContent.length;
  let lo = 200, hi = 900;
  const fits = D => { d.style.setProperty('--d', D + 'px'); return d.scrollHeight <= d.clientHeight + 1; };
  if (!fits(hi)) return;
  for (let it = 0; it < 9; it++) { const m = (lo + hi) / 2; fits(m) ? hi = m : lo = m; }
  fits(Math.ceil(hi * 1.04 + (len < 120 ? 30 : 0)));
}

/* split a paragraph's words into spans; names (capitalised mid-sentence) are marked */
function filings(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = []; while (walk.nextNode()) texts.push(walk.currentNode);
  let start = true;
  for (const t of texts) {
    if (t.previousSibling?.nodeName === 'BR' || (!t.previousSibling && t.parentElement.tagName === 'P')) start = true;
    const inEm = !!t.parentElement.closest('i,em,b,a');
    const frag = document.createDocumentFragment();
    for (const tok of t.textContent.split(/(\s+)/)) {
      if (!tok) continue;
      if (/^\s+$/.test(tok)) { frag.append(tok); continue; }
      const w = el('span', 'w'); w.textContent = tok;
      const cap = /^[A-ZÁÉÍÓÚÝÞÆÖÐ‘’“"(]/.test(tok) && /[A-Za-zÀ-ÿ]/.test(tok);
      if (inEm || (cap && !start)) w.classList.add('nm');
      start = /[.!?]["’”)]?$/.test(tok);
      frag.append(w);
    }
    t.replaceWith(frag);
  }
  // a name that opens a sentence: its first word is capitalised for two reasons
  root.querySelectorAll('.w.nm').forEach(w => {
    const pv = w.previousElementSibling;
    if (pv && !pv.classList.contains('nm') && /^[A-ZÁÉÍÓÚÝÞÆÖÐ]/.test(pv.textContent) && !/^(The|A|An|He|She|It|Recent|His|Her|In|On|At)$/.test(pv.textContent)) pv.classList.add('nm');
  });
  // connectors inside a name (of, the, de) belong to it
  root.querySelectorAll('.w').forEach(w => {
    if (w.classList.contains('nm')) return;
    if (/^(of|the|de|De|du|la)$/.test(w.textContent)) {
      const nx = w.nextElementSibling, pv = w.previousElementSibling;
      if (nx?.classList.contains('nm') && pv?.classList.contains('nm')) w.classList.add('nm');
    }
  });
  root.querySelectorAll('br').forEach(br => br.replaceWith(el('span', 'brk')));
  root.querySelectorAll('.w.nm').forEach(w => w.addEventListener('pointerenter', () => HARP.on && HARP.strike((w.textContent.length * 7) % STRINGS, 0.1)));
}

/* positions are measured once per layout; the tick reads them */
let mouseXY = [-1e4, -1e4];
const TOUCH = matchMedia('(hover: none)').matches;
addEventListener('pointermove', e => { mouseXY = [e.clientX, e.clientY]; }, { passive: true });
// a finger that lifts (or turns into a scroll) stops pushing the words
if (TOUCH) ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, e => { if (e.pointerType !== 'mouse') mouseXY = [-1e4, -1e4]; }, { passive: true }));
function measure() {
  page.querySelectorAll('.disc').forEach(fitDisc);
  drifts.forEach(d => { d.el.style.translate = ''; const r = d.el.getBoundingClientRect(); d.y0 = r.top + scrollY + r.height / 2; });
  const ws = [...page.querySelectorAll('.filings .w')];
  ws.forEach(w => { w.style.transform = ''; });          // measure where each word rests
  magnets = ws.map(w => {
    const r = w.getBoundingClientRect();
    const m = { w, x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, ox: 0, oy: 0, vx: 0, vy: 0, r: 0, vr: 0, mx: 0, my: 0, mr: 0, drag: null, on: false };
    w._m = m; return m;
  });
}

/* throwing words: grab one, fling it, and it drifts slowly home */
page.addEventListener('pointerdown', e => {
  const w = e.target.closest?.('.filings .w'); if (!w || !w._m) return;
  e.preventDefault();
  const m = w._m;
  w.setPointerCapture?.(e.pointerId);
  m.drag = { id: e.pointerId, px: e.clientX, py: e.clientY, t: performance.now() };
  m.vx = m.vy = m.vr = 0;
  w.classList.add('held');
  HARP.on && HARP.strike((w.textContent.length * 7) % STRINGS, 0.12);
});
page.addEventListener('pointermove', e => {
  const w = e.target.closest?.('.filings .w'); const m = w?._m;
  if (!m?.drag || m.drag.id !== e.pointerId) return;
  const now = performance.now(), dt = Math.max(1, now - m.drag.t) / 1000;
  const dx = e.clientX - m.drag.px, dy = e.clientY - m.drag.py;
  m.ox += dx; m.oy += dy;
  // keep a smoothed velocity for the throw
  m.vx = m.vx * 0.5 + (dx / dt) * 0.5; m.vy = m.vy * 0.5 + (dy / dt) * 0.5;
  m.r += dx * 0.15; m.vr = m.vr * 0.5 + (dx / dt) * 0.08;
  m.drag.px = e.clientX; m.drag.py = e.clientY; m.drag.t = now;
});
const letGo = e => {
  const w = e.target.closest?.('.filings .w'); const m = w?._m;
  if (!m?.drag || m.drag.id !== e.pointerId) return;
  if (performance.now() - m.drag.t > 80) { m.vx = m.vy = 0; }   // held still before letting go: no throw
  const v = Math.hypot(m.vx, m.vy), cap = 3200;
  if (v > cap) { m.vx *= cap / v; m.vy *= cap / v; }
  m.vr = Math.max(-900, Math.min(900, m.vr));
  m.drag = null; w.classList.remove('held');
};
page.addEventListener('pointerup', letGo);
page.addEventListener('pointercancel', letGo);
let lastTick = performance.now();
addEventListener('resize', () => PAGE && requestAnimationFrame(measure));
function tickLayouts() {
  const mid = scrollY + innerHeight / 2;
  for (const d of drifts) if (d.y0 != null) d.el.style.translate = `0 ${((mid - d.y0) * d.depth).toFixed(1)}px`;
  const now = performance.now(), dt = Math.min(0.05, (now - lastTick) / 1000); lastTick = now;
  if (magnets.length) {
    const px = mouseXY[0], py = mouseXY[1] + scrollY, R = 240, PUSH = 64;
    // a soft spring: a thrown word swings out, then drifts home (on a phone, it comes home quickly)
    const k = TOUCH ? 30 : 2.2, c = 2 * Math.sqrt(k) * (TOUCH ? 0.9 : 0.82);
    const ease = 1 - Math.exp(-dt * (TOUCH ? 18 : 9));
    for (const m of magnets) {
      if (!m.drag) {
        m.vx += (-k * m.ox - c * m.vx) * dt; m.vy += (-k * m.oy - c * m.vy) * dt;
        m.vr += (-k * m.r - c * m.vr) * dt;
        m.ox += m.vx * dt; m.oy += m.vy * dt; m.r += m.vr * dt;
      }
      // the cursor pushes words away from where they are now
      let tx = 0, ty = 0, tr = 0;
      if (!m.drag) {
        const dx = m.x + m.ox - px, dy = m.y + m.oy - py, d = Math.hypot(dx, dy);
        if (d < R) {
          const f = (1 - d / R) ** 2, ux = dx / (d + 1e-3), uy = dy / (d + 1e-3);
          tx = ux * f * PUSH; ty = uy * f * PUSH; tr = ux * uy * f * 55;
        }
      }
      m.mx += (tx - m.mx) * ease; m.my += (ty - m.my) * ease; m.mr += (tr - m.mr) * ease;
      const X = m.ox + m.mx, Y = m.oy + m.my, Rot = m.r + m.mr;
      const moving = Math.abs(X) + Math.abs(Y) + Math.abs(Rot) > 0.05 || Math.abs(m.vx) + Math.abs(m.vy) > 0.5 || m.drag;
      if (moving) { m.w.style.transform = `translate(${X.toFixed(1)}px, ${Y.toFixed(1)}px) rotate(${Rot.toFixed(1)}deg)`; m.on = true; }
      else if (m.on) { m.w.style.transform = ''; m.on = false; m.ox = m.oy = m.r = m.vx = m.vy = m.vr = m.mx = m.my = m.mr = 0; }
    }
  }
  if (strings) {
    const t = performance.now() / 1000, g = HARP.glow;
    [...strings.children].forEach((l, s) => {
      const e = g[s];
      l.style.opacity = (0.06 + e * 0.9).toFixed(3);
      l.style.transform = `translateX(${(Math.sin(t * (31 + s * 7)) * e * 7).toFixed(2)}px) scaleX(${(1 + e * 2).toFixed(2)})`;
    });
  }
}

const BLOCKS = {
  text: b => html('div', 'text' + (b.big ? ' big' : ''), md(b.text)),
  small: b => html('div', 'small', md(b.text)),
  mono: b => html('div', 'mono', md(b.text)),
  html: b => { const d = html('div', 'raw', b.html || ''); CODE.wake(d); return d; },
  video: b => {
    const f = el('figure', 'film'), v = el('video');
    v.src = b.src || ''; v.playsInline = true; v.controls = !!b.controls; v.loop = !!b.loop; v.preload = 'metadata';
    if (b.poster) v.poster = b.poster;
    if (b.auto) { v.muted = true; v.autoplay = true; }                 // browsers only start a film by themselves when it is silent
    f.append(v); if (b.caption) f.append(html('small', 'caption', md(b.caption)));
    return f;
  },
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
    // a track list whose rows have songs uploaded is the album's own player
    const withSong = b.style === 'tracks' ? (b.items || []).map((it, k) => [it, k]).filter(([it]) => it.src && (!it.hidden || PREVIEW)) : [];
    const album = withSong.length ? { tag: 'album:' + PAGE.slug + ':' + (PAGE.blocks || []).indexOf(b), songs: withSong.map(([it]) => ({ title: it.title || '', src: it.src })), idx: new Map(withSong.map(([, k], j) => [k, j])) } : null;
    ul.addEventListener('pointerleave', () => { if (PAGE.typefeed) fields.preview(null, 900); });
    (b.items || []).forEach((it, k) => {
      if (it.hidden && !PREVIEW) return;
      const li = el('li');
      const s = (b.string0 ?? PAGE.string ?? 0) + k;
      li.dataset.s = ((s % STRINGS) + STRINGS) % STRINGS;
      const y = html('span', 'y', b.style === 'tracks' ? String(k + 1).padStart(2, '0') : esc(it.year || ''));
      const t = html('span', 't', esc(it.title || ''));
      // a link to one of the site's own pages only shows while that page is switched on
      const own = /^#/.test(it.link || '') && SITE.pages.find(p => p.slug === it.link.slice(1));
      const live = it.link && (!own || !own.hidden || PREVIEW);
      const body = live ? Object.assign(el('a'), { href: it.link, target: /^https?:/.test(it.link) ? '_blank' : '' }) : el('span');
      body.append(t);
      if (it.note) body.append(html('div', 'n', md(it.note)));
      li.append(y, body);
      // a track with its own song is part of the album player (below)
      if (album && it.src) { li.classList.add('asong'); li.tabIndex = 0; li.setAttribute('role', 'button'); li.dataset.k = album.idx.get(k); }
      // a name with an uploaded song plays it
      else if (!live && TUNE.find(it.title) >= 0) {
        li.classList.add('song'); li.tabIndex = 0; li.setAttribute('role', 'button');
        const go = () => TUNE.pick(TUNE.find(it.title));
        li.addEventListener('click', go);
        li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      }
      li.addEventListener('pointerenter', () => {
        // within a list one name gives way to the next; the picture only
        // comes back when you leave the list (between RECORDS and COMPOSITIONS)
        if (PAGE.typefeed && fields.ok) fields.swapText(fields.typeTexture(it.title || '', typeSub(it)));
        HARP.on && HARP.strike(+li.dataset.s, 0.14);
      });
      ul.append(li);
    });
    return album ? albumPlayer(album, ul) : ul;
  },
  float: b => {
    // the floating harp: it leans a little toward you, and a click lets
    // one slow ring go out from it (and, with sound on, one soft string)
    const d = el('div', 'float'); d.style.setProperty('--size', b.size || 46);
    const tilt = el('div', 'tilt'), im = el('img');
    im.alt = b.alt || ''; im.draggable = false;
    // shown only once the whole picture is decoded, so it never paints in
    // from the top (which looked like it dropping into place)
    d.classList.add('wait');
    const show = () => d.classList.remove('wait');
    im.addEventListener('load', show, { once: true }); im.addEventListener('error', show, { once: true });
    setTimeout(show, 6000);                               // never leave it hidden
    im.src = b.src;
    if (im.complete && im.naturalWidth) show();
    tilt.append(im); d.append(tilt);
    d.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const r = d.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      d.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg'); d.style.setProperty('--ry', (x * 6).toFixed(2) + 'deg');
    });
    d.addEventListener('pointerleave', () => { d.style.setProperty('--rx', '0deg'); d.style.setProperty('--ry', '0deg'); });
    // where the harp is a door, the cursor itself becomes the word (PLAY)
    d.addEventListener('pointermove', e => {
      const r = d.getBoundingClientRect();
      d.style.setProperty('--cx', (e.clientX - r.left) + 'px'); d.style.setProperty('--cy', (e.clientY - r.top) + 'px');
    });
    // the front page: the harp is also the menu. A page that keeps it (Segulharpa)
    // can make it a door instead (floatLink, e.g. #play)
    let wasOpen = false;
    d.addEventListener('pointerdown', () => { wasOpen = nav?.open; });     // before the menu's own outside-click closes it
    d.addEventListener('click', () => {
      if (PAGE !== SITE.pages[0] && PAGE.floatLink) { location.hash = PAGE.floatLink.replace(/^#/, ''); return; }
      if (PAGE === SITE.pages[0] && nav?.ok !== false) nav?.toggle(!wasOpen);
      d.classList.add('press'); clearTimeout(d.kt); d.kt = setTimeout(() => d.classList.remove('press'), 420);
      const w = el('i', 'wave'); d.append(w); setTimeout(() => w.remove(), 2900);
      if (HARP.on) HARP.strike(PAGE.string ?? 0, 0.32);
    });
    return d;
  },
  gallery: b => {
    // a picture section: several pictures packed together; upright ones take two rows
    const d = el('div', 'gallery');
    for (const p of (b.images || []).filter(p => p && p.src)) {
      const f = el('figure'), im = el('img');
      im.src = p.src; im.alt = p.alt || ''; im.loading = 'lazy'; im.decoding = 'async';
      const fit = () => f.classList.toggle('tall', im.naturalHeight > im.naturalWidth * 1.15);
      im.complete ? fit() : im.addEventListener('load', fit, { once: true });
      f.append(im); d.append(f);
    }
    d.dataset.n = d.children.length;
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
  instrument: b => {
    const { node, inst } = instrumentBlock(b, { soundOn, note, md, harpCfg: () => SITE.site.harp || {} });
    instruments.push(inst);
    return node;
  },
};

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
    tickLayouts();
    instruments.forEach(i => i.draw());
    page.querySelectorAll('.list li').forEach(li => li.style.setProperty('--e', HARP.glow[+li.dataset.s].toFixed(3)));
    page.querySelectorAll('.meter').forEach(m => [...m.children].forEach((b, s) => b.style.setProperty('--e', HARP.glow[s].toFixed(3))));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/* ── resonator block: a console of three lenses and a long string ── */
const ICONS = {
  drone: '<svg viewBox="-20 -20 40 40"><path d="M-14 0 Q-10.5 -9 -7 0 T0 0 T7 0 T14 0"/><path d="M-14 0 Q-10.5 6 -7 0 T0 0 T7 0 T14 0" opacity=".45"/></svg>',
  mic: '<svg viewBox="-20 -20 40 40"><circle r="3.2" class="f"/><circle r="8"/><circle r="13" opacity=".45"/></svg>',
  file: '<svg viewBox="-20 -20 40 40"><path d="M0 -10 V10 M-10 0 H10"/><circle r="15" opacity=".35"/></svg>',
};
function resonator() {
  const d = el('div', 'console');
  const src = (key, label, title, tag = 'button') => {
    const b = el(tag, 'src ' + key); b.title = title;
    b.innerHTML = `<span class="ico">${ICONS[key]}</span><span class="lb">${label}</span>`;
    return b;
  };
  const drone = src('drone', 'harp drones', 'Úlfur’s recording, sent through the strings');
  const mic = src('mic', 'microphone', 'Your room, sent through the strings');
  const file = src('file', 'your sound', 'A file from your computer — it stays in your browser', 'label');
  const inp = el('input'); inp.type = 'file'; inp.accept = 'audio/*'; inp.hidden = true; file.append(inp);
  const amt = el('label', 'amt'); amt.innerHTML = '<span>resonance</span><input type="range" min="0" max="1" step="0.01"><output></output>';
  const range = amt.querySelector('input'), out = amt.querySelector('output');
  const show = () => { out.textContent = Math.round(range.value * 100); amt.style.setProperty('--v', range.value); };
  range.value = HARP.cfg.resonance; show();
  range.oninput = () => { HARP.cfg.resonance = +range.value; show(); };
  drone.onclick = async () => { if (!HARP.on) await soundOn(); const on = !HARP.droneOn; await HARP.setDrone(on); setDroneWanted(on); sync(); };
  mic.onclick = async () => { if (!HARP.on) await soundOn(); await HARP.setMic(!HARP.micOn); sync(); };
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (!HARP.on) await soundOn();
    HARP.droneEl.src = URL.createObjectURL(f); HARP.droneEl.loop = true;
    await HARP.setDrone(true); file.querySelector('.lb').textContent = f.name.slice(0, 22); sync();
  };
  const sync = () => { drone.classList.toggle('on', !!HARP.droneOn); mic.classList.toggle('on', !!HARP.micOn); };
  HARP.onChange(sync);
  const row = el('div', 'srcs'); row.append(drone, mic, file);
  d.append(row, amt);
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
  // outside players load by themselves as they come near the screen (lazy), no click needed
  const f = el('iframe'); f.src = src; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.loading = 'lazy';
  f.title = new URL(src, location.href).hostname.replace('www.', '') + ' player';
  if (b.height) f.style.height = b.height + 'px';
  d.append(f);
  return d;
}

/* ── sound UI ─────────────────────────────────────────────────────── */
function droneWanted() { return localStorage.getItem('ulfur.drone') !== 'off'; }
function setDroneWanted(on) { localStorage.setItem('ulfur.drone', on ? 'on' : 'off'); }

async function soundOn() {
  await HARP.start();
  if (PAGE?.drone && droneWanted()) HARP.setDrone(true);
  syncSound();
}
function soundOff() {
  Dream.stop(); Phrase.stopPlay();
  HARP.stop(); syncSound();
}
/* the speaker shows whatever the harp is doing, whoever turned it on */
function syncSound() {
  const on = !!HARP.on, b = $('#snd');
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
  b.setAttribute('aria-label', on ? 'Sound on. Turn it off.' : "Sound off. Turn the site's sound on.");
  $('#sndmore').hidden = !on;
  $('#drone').classList.toggle('on', !!HARP.droneOn); $('#drone').textContent = (HARP.droneOn ? '• ' : '◦ ') + 'drone';
}
function wireSound() {
  // sound is off until someone asks for it
  $('#snd').onclick = () => (HARP.on ? soundOff() : soundOn());
  $('#drone').onclick = async () => { const on = !HARP.droneOn; setDroneWanted(on); await HARP.setDrone(on); };
  HARP.onChange(syncSound);
  syncSound();
}
/* tilt: off by default (the mirrors follow the scroll). The button says what
   it does before the phone asks, and the choice is remembered. */
function wireTilt() {
  const b = $('#tilt');
  if (!b || PREVIEW || !fields.tiltable) return;
  b.hidden = false;
  const KEY = 'ulfur.tilt';
  const store = v => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch {} };
  const wanted = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const sync = () => { const on = !!fields.tilt || !!fields._onTilt; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Stop steering by tilt. The mirrors will follow the scroll.' : 'Steer the mirrors by tilting the phone'); };
  b.onclick = async () => {
    if (fields._onTilt) { fields.tiltOff(); store(false); sync(); note('the mirrors follow the scroll'); return; }
    note('tilt to steer the mirrors');
    const ok = await fields.tiltOn();
    store(ok); sync();
    if (!ok) note('the mirrors follow the scroll');
  };
  if (wanted() === '1') {
    if (!DeviceOrientationEvent.requestPermission) fields.tiltOn().then(sync);
    // iOS only lets a tap ask; someone who chose tilt before gets it back on their first tap
    else addEventListener('touchend', function again() { removeEventListener('touchend', again); fields.tiltOn().then(ok => { store(ok); sync(); }); }, { passive: true });
  } else if (wanted() === null && !(() => { try { return localStorage.getItem(KEY + '.hint'); } catch { return 1; } })()) {
    // first visit on a phone: say once, quietly, what the button is for
    try { localStorage.setItem(KEY + '.hint', '1'); } catch {}
    setTimeout(() => { if (!fields._onTilt) { b.classList.add('hint'); note('tilt to steer the mirrors'); setTimeout(() => b.classList.remove('hint'), 3600); } }, 3500);
  }
  sync();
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
  const code = q; if (!code) return;            // old ?chord= links still play
  const chord = Segulharpa.decode(code); if (!chord.length) return;
  const g = $('#gift');
  g.innerHTML = 'someone left a chord in the harp<button>◦ listen</button>';
  g.hidden = false;
  g.querySelector('button').onclick = async () => { g.hidden = true; await soundOn(); HARP.strikeChord(chord.map(([s, a]) => [s, 0.4 + a * 0.6])); };
  setTimeout(() => { g.hidden = true; }, 16000);
}

/* ── keys: every letter is a string ───────────────────────────────── */
function wireKeys() {
  const down = new Map();
  addEventListener('keydown', async e => {
    if (!SITE.site.keys || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    const s = KEYROWS.indexOf(e.key.toLowerCase()); if (s < 0) return;
    Dream.human();
    if (!HARP.on) {                                        // sound is off: the keys stay quiet…
      if (PAGE?.layout !== 'play') return;                 // …except on Play, where the keyboard is an instrument
      await soundOn(); if (!HARP.on) return;
    }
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
  if (m.type === 'arrange') { window.ARRANGE = m.on; if (PAGE?.layout === 'free') render(); return; }
  if (m.type === 'design') { SITE.site = m.site; applySite(); dispatchEvent(new Event('resize')); return; }     // a slider in the Design panel: no redraw
  if (m.type === 'css') { PAGE.css = m.css; PAGE.look = m.look; DESIGN.page(PAGE); return; }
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

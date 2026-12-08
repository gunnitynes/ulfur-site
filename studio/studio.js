/* ════════════════════════════════════════════════════════════════════
   STUDIO — shape the site while it plays.
   The draft lives in this browser (localStorage) until you publish.
   Publish = one commit to GitHub (data/site.json + any new files),
   made with your own GitHub key. GitHub Pages rebuilds in ~1 minute.
   ════════════════════════════════════════════════════════════════════ */

import { BACKDROPS, SHADER_TEMPLATE } from '../js/fields.js?v=20261208102851';
import { TUNINGS, DEFAULTS, STRINGS, parseTuning } from '../js/harp.js?v=20261208102851';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const LS = { draft: 'ulfur.studio.draft', base: 'ulfur.studio.base', token: 'ulfur.studio.token', repo: 'ulfur.studio.repo', keyid: 'ulfur.studio.keyid' };
const DEFAULT_REPO = { owner: 'gunnitynes', repo: 'ulfur-site', branch: 'main' };

let DRAFT = null;          // the site being edited
let BASE = '';             // JSON of what was loaded/published (to know if dirty)
let BASE_SHA = null;       // GitHub blob sha of data/site.json when loaded
let MEDIA = { images: [], audio: [] };
const PENDING = new Map(); // path → { blob, url, b64, kind }
const DELETED = new Set(JSON.parse(localStorage.getItem('ulfur.studio.deleted') || '[]'));   // published files to remove at the next publish
const saveDeleted = () => localStorage.setItem('ulfur.studio.deleted', JSON.stringify([...DELETED]));
// files the site's own code uses, whatever the content says
const CODE_FILES = ['images/quarry.jpg', 'images/quarry-texture.jpg', 'images/segulharpa-face.jpg', 'media/harp_drones.mp3'];
const UI = { panel: 'page', page: 0, tab: 'blocks', sel: null, folded: new Set() };
const UNDO = [], REDO = [];
const pv = $('#pv');
let pvReady = false;

/* ── boot ─────────────────────────────────────────────────────────── */
async function boot() {
  try { MEDIA = await (await fetch('../data/media.json', { cache: 'no-store' })).json(); } catch { }
  await loadKeyFile();
  const saved = localStorage.getItem(LS.draft);
  const published = await loadPublished();
  const pub = JSON.stringify(published), oldBase = localStorage.getItem(LS.base);
  if (saved && oldBase && saved !== oldBase) {
    // a draft with real edits: if the site has been published since (from
    // another browser, or by a site update), the edits are laid over the
    // site as it is NOW, so nothing published since is undone
    const draft = JSON.parse(saved);
    if (oldBase === pub) { DRAFT = draft; toast('Your unpublished draft is back.'); }
    else {
      const m = rebaseDraft(draft, JSON.parse(oldBase), published);
      DRAFT = m.site;
      toast(m.kept.length ? 'The site was updated since your draft. Your unpublished changes (' + m.kept.join(', ') + ') were kept on top of the new version.' : 'The site was updated since your draft — the studio now shows the new version.');
    }
    BASE = pub;
    localStorage.setItem(LS.draft, JSON.stringify(DRAFT)); localStorage.setItem(LS.base, BASE);
    if (JSON.stringify(DRAFT) === BASE) { localStorage.removeItem(LS.draft); localStorage.removeItem(LS.base); }
  } else {
    // no draft, or one with no edits in it: always the published site as it is now
    DRAFT = published; BASE = pub;
    if (saved) { localStorage.removeItem(LS.draft); localStorage.removeItem(LS.base); }
  }
  await restorePending();
  wire();
  renderAll();
  status();
  if (pvReady) sendSite();
}

/* Three-way: take the published site, and put back only what the draft
   changed compared with the version it started from — per site setting and
   per page (matched by its address). Returns the names of what was kept. */
function rebaseDraft(draft, base, pub) {
  const J = x => JSON.stringify(x), out = JSON.parse(J(pub)), kept = [];
  const S = { ...draft.site }, B = base.site || {};
  for (const k of new Set([...Object.keys(S), ...Object.keys(B)])) {
    if (J(S[k]) === J(B[k])) continue;
    if (S[k] === undefined) delete out.site[k]; else out.site[k] = S[k];
    kept.push('site: ' + k);
  }
  const bySlug = list => new Map((list || []).map(p => [p.slug, p]));
  const D = bySlug(draft.pages), Bp = bySlug(base.pages);
  out.pages = out.pages.filter(p => !(Bp.has(p.slug) && !D.has(p.slug) && (kept.push('removed ' + p.title), true)));
  out.pages = out.pages.map(p => {
    const d = D.get(p.slug), b = Bp.get(p.slug);
    if (d && b && J(d) !== J(b)) { kept.push(d.title || d.slug); return d; }
    return p;
  });
  for (const d of draft.pages || []) if (!Bp.has(d.slug) && !out.pages.some(p => p.slug === d.slug)) { out.pages.push(d); kept.push('new page ' + (d.title || d.slug)); }
  return { site: out, kept };
}

async function loadPublished() {
  const tok = token();
  if (tok) {
    try {
      const r = await gh(`/contents/data/site.json?ref=${repo().branch}`);
      BASE_SHA = r.sha;
      return JSON.parse(b64dec(r.content));
    } catch (e) { console.warn(e); }
  }
  return await (await fetch('../data/site.json', { cache: 'no-store' })).json();
}

/* ── change plumbing ──────────────────────────────────────────────── */
let undoTimer = 0, lastSnap = null;
function changed(kind = 'site', { rerender = false } = {}) {
  localStorage.setItem(LS.draft, JSON.stringify(DRAFT));
  if (!localStorage.getItem(LS.base)) localStorage.setItem(LS.base, BASE);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    const snap = JSON.stringify(DRAFT);
    if (snap !== lastSnap) { if (lastSnap) UNDO.push(lastSnap); lastSnap = snap; REDO.length = 0; if (UNDO.length > 200) UNDO.shift(); }
  }, 450);
  if (kind === 'backdrop') sendBackdrop();
  else if (kind === 'harp') send({ type: 'harp', harp: DRAFT.site.harp });
  else sendSite();
  if (rerender) renderAll();
  status();
}
function undo(dir = -1) {
  const from = dir < 0 ? UNDO : REDO, to = dir < 0 ? REDO : UNDO;
  if (!from.length) return;
  to.push(JSON.stringify(DRAFT));
  DRAFT = JSON.parse(from.pop()); lastSnap = JSON.stringify(DRAFT);
  localStorage.setItem(LS.draft, lastSnap);
  UI.page = Math.min(UI.page, DRAFT.pages.length - 1);
  renderAll(); sendSite(); status();
}
function dirty() { return JSON.stringify(DRAFT) !== BASE || PENDING.size > 0 || DELETED.size > 0; }
function status(msg) {
  const s = $('#status');
  s.textContent = msg || (dirty() ? `draft — not published yet${PENDING.size ? ` · ${PENDING.size} new file${PENDING.size > 1 ? 's' : ''}` : ''}${DELETED.size ? ` · ${DELETED.size} to remove` : ''}` : 'everything is published');
  s.classList.toggle('dirty', !msg && dirty());
  $('#publish').disabled = !dirty();
  $('#account').textContent = token() ? (localStorage.getItem(LS.keyid) ? '● signed in' : '● github') : '○ sign in';
}

/* ── preview link ─────────────────────────────────────────────────── */
function send(m) { pv.contentWindow?.postMessage(m, '*'); }
let siteTimer = 0;
function sendSite(select) {
  clearTimeout(siteTimer);
  siteTimer = setTimeout(() => {
    if (!pvReady) return;
    const pg = DRAFT.pages[UI.page];
    send({ type: 'site', site: withBlobs(DRAFT), slug: UI.panel === 'page' ? pg?.slug : undefined, select: select ?? UI.sel });
  }, 180);
}
function sendBackdrop() {
  const pg = DRAFT.pages[UI.page]; if (!pg) return;
  send({ type: 'backdrop', backdrop: withBlobs(pg.backdrop || { type: 'none' }) });
}
function withBlobs(obj) {
  if (!PENDING.size) return obj;
  return JSON.parse(JSON.stringify(obj), (k, v) => (typeof v === 'string' && PENDING.has(v) ? PENDING.get(v).url : v));
}
addEventListener('message', e => {
  if (e.source !== pv.contentWindow) return;
  const m = e.data || {};
  if (m.type === 'ready') { pvReady = true; if (DRAFT) sendSite(); }
  if (!DRAFT) return;
  if (m.type === 'route') {
    $('#pvPath').textContent = '/#' + (m.slug === 'index' ? '' : m.slug);
    const i = DRAFT.pages.findIndex(p => p.slug === m.slug);
    if (i >= 0 && i !== UI.page && UI.panel === 'page') { UI.page = i; UI.sel = null; renderAll(); }
    showShaderError(m.shaderError);
  }
  if (m.type === 'shader-result') showShaderError(m.error);
  if (m.type === 'shader-error') showShaderError(m.msg);
  if (m.type === 'pick') {
    UI.panel = 'page'; UI.tab = 'blocks'; UI.sel = m.index; UI.folded.delete(m.index);
    renderEditor();
    $(`.card[data-i="${m.index}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
});

/* ── layout wiring ────────────────────────────────────────────────── */
function wire() {
  $('#undo').onclick = () => undo(-1);
  $('#redo').onclick = () => undo(1);
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.target.closest('textarea,input')) { e.preventDefault(); undo(e.shiftKey ? 1 : -1); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (dirty()) publish(); }
  });
  $('#addPage').onclick = addPage;
  $$('[data-panel]').forEach(b => b.onclick = () => { UI.panel = b.dataset.panel; renderAll(); });
  $$('[data-dev]').forEach(b => b.onclick = () => {
    $$('[data-dev]').forEach(x => x.classList.toggle('on', x === b));
    $('#pvFrameWrap').classList.toggle('phone', b.dataset.dev === 'phone');
  });
  $('#pvOpen').onclick = () => { const w = open('../index.html?preview' + (DRAFT.pages[UI.page] ? '#' + DRAFT.pages[UI.page].slug : ''), '_blank'); w && w.addEventListener('load', () => setTimeout(() => w.postMessage({ type: 'site', site: withBlobs(DRAFT) }, '*'), 400)); };
  $('#exportBtn').onclick = () => download('site.json', JSON.stringify(DRAFT, null, 1) + '\n');
  $('#importFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!d.pages || !d.site) throw new Error('not a site.json'); DRAFT = d; changed('site', { rerender: true }); toast('Imported ' + f.name); }
    catch (err) { toast('Could not read that file: ' + err.message); }
  };
  $('#discard').onclick = async () => {
    if (!dirty() || !confirm('Throw away the draft and load the published site?')) return;
    localStorage.removeItem(LS.draft); localStorage.removeItem(LS.base);
    PENDING.clear(); await idbClear(); DELETED.clear(); saveDeleted();
    DRAFT = await loadPublished(); BASE = JSON.stringify(DRAFT);
    renderAll(); sendSite(); status();
  };
  $('#account').onclick = accountDialog;
  $('#publish').onclick = publish;
  $('#history').onclick = historyDialog;
  const keys = $('#miniKeys');
  for (let s = 0; s < STRINGS; s++) {
    const i = document.createElement('i'); i.title = 'string ' + s;
    i.onpointerdown = () => send({ type: 'play', s, a: 0.8 });
    i.onpointerenter = e => e.buttons && send({ type: 'play', s, a: 0.6 });
    keys.append(i);
  }
}

function renderAll() { renderPages(); renderEditor(); $$('[data-panel]').forEach(b => b.classList.toggle('on', UI.panel === b.dataset.panel)); }

/* ── pages list ───────────────────────────────────────────────────── */
function renderPages() {
  const ol = $('#pages'); ol.innerHTML = '';
  DRAFT.pages.forEach((p, i) => {
    const li = h('li', { class: (i === UI.page && UI.panel === 'page' ? 'sel ' : '') + (p.hidden ? 'hid' : ''), draggable: i > 0 });
    li.innerHTML = `<span class="grip">${i > 0 ? '⠿' : '•'}</span><span class="nm"></span><span class="bd">${(p.backdrop?.type || 'none').slice(0, 5)}</span><span class="str">${p.string ?? ''}</span>`;
    $('.nm', li).textContent = i === 0 ? 'Front page' : (p.menuTitle || p.title);
    li.onclick = () => { UI.panel = 'page'; UI.page = i; UI.sel = null; renderAll(); sendSite(); };
    if (i > 0) dragSort(li, i, ol, (from, to) => {
      if (to === 0) to = 1;
      const [m] = DRAFT.pages.splice(from, 1); DRAFT.pages.splice(to, 0, m);
      if (UI.page === from) UI.page = to;
      changed('site', { rerender: true });
    });
    ol.append(li);
  });
}

function addPage() {
  const title = prompt('Title of the new page?'); if (!title) return;
  let slug = slugify(title), n = 2;
  while (DRAFT.pages.some(p => p.slug === slug)) slug = slugify(title) + '-' + n++;
  const used = new Set(DRAFT.pages.map(p => p.string));
  let s = 0; while (used.has(s) && s < 24) s++;
  DRAFT.pages.push({ slug, title, layout: 'column', string: s, backdrop: { type: 'field', image: '', params: {} }, blocks: [{ type: 'text', text: `**${title}**` }, { type: 'space', size: 2 }, { type: 'small', text: 'Write here.' }] });
  if (confirm('Add it to the menu too?')) {
    const at = DRAFT.site.menu.findIndex(m => /^https?:/.test(m.to));
    DRAFT.site.menu.splice(at < 0 ? DRAFT.site.menu.length : at, 0, { label: title, to: slug });
  }
  UI.panel = 'page'; UI.page = DRAFT.pages.length - 1; UI.tab = 'blocks';
  changed('site', { rerender: true });
}

/* ── editor ───────────────────────────────────────────────────────── */
function renderEditor() {
  const ed = $('#editor'); ed.innerHTML = '';
  ({ page: pageEditor, harp: harpEditor, site: siteEditor, media: mediaEditor, help: helpPanel })[UI.panel](ed);
}

function pageEditor(ed) {
  const pg = DRAFT.pages[UI.page]; if (!pg) return;
  ed.append(h('h2', {}, UI.page === 0 ? 'Front page' : esc(pg.title), h('small', {}, '#' + pg.slug)));
  if (UI.page !== 0) {
    // on / off: an off page disappears from the site, and any list row that
    // points to it (e.g. on Works) simply stops being a link
    const on = !pg.hidden;
    const sw = h('button', { class: 'onoff' + (on ? ' on' : ''), title: on ? 'Switch this page off' : 'Switch this page on' },
      on ? '● page is ON — visitors can open it' : '○ page is OFF — only you can see it here');
    sw.onclick = () => { if (pg.hidden) delete pg.hidden; else pg.hidden = true; changed('site', { rerender: true }); renderAll(); };
    ed.append(sw);
  }
  const tabs = h('div', { class: 'tabs' });
  [['blocks', 'Content'], ['field', 'Field (backdrop)'], ['page', 'Page']].forEach(([k, l]) => {
    const b = h('button', { class: UI.tab === k ? 'on' : '' }, l); b.onclick = () => { UI.tab = k; renderEditor(); }; tabs.append(b);
  });
  ed.append(tabs);
  ({ blocks: blocksTab, field: fieldTab, page: pageTab })[UI.tab](ed, pg);
}

/* ── blocks ── */
const BLOCK_TYPES = {
  text:    { label: 'Text', fields: [['text', 'textarea', 'Text — **bold**, *italic*, [link](https://…), blank line = new paragraph'], ['big', 'bool', 'Large'], ...layoutFields()] },
  small:   { label: 'Small text (mono)', fields: [['text', 'textarea', 'Text'], ...layoutFields()] },
  mono:    { label: 'Mono, larger', fields: [['text', 'textarea', 'Text'], ...layoutFields()] },
  image:   { label: 'Picture', fields: [['src', 'image', 'Picture'], ['alt', 'text', 'Description (for screen readers)'], ['caption', 'text', 'Caption'], ['scale', 'number', 'Size % (empty = full)'], ['hero', 'bool', 'Under the title, filling the first screen (big-title pages, as the 2nd block)'], ['under', 'bool', 'Under the moving text (Information-style pages)'], ...layoutFields()] },
  embed:   { label: 'Player / video', fields: [['url', 'url', 'Link — Spotify, SoundCloud, YouTube, Vimeo, Bandcamp embed'], ['height', 'number', 'Height px (optional)'], ...layoutFields()] },
  list:    { label: 'List (works, tracks)', fields: [['style', ['works', 'tracks'], 'Style'], ['items', 'items', 'Rows'], ['string0', 'number', 'First string (hovering a row plays it)'], ...layoutFields()] },
  harp:    { label: 'Playable harp', fields: [['caption', 'textarea', 'Caption beside it'], ...layoutFields()] },
  float:   { label: 'Floating object (front)', fields: [['src', 'image', 'Picture or GIF'], ['alt', 'text', 'Description'], ['size', 'number', 'Size (% of screen)'], ['ring', 'number', 'Sensor ring radius (0.3–0.6)'], ['playable', 'bool', 'Playable']] },
  resonator: { label: 'Resonance controls', fields: [] },
  instrument:{ label: 'The instrument (playable, with recorder and looper)', fields: [['caption', 'textarea', 'Caption']] },
  gallery: { label: 'Picture section (several pictures together)', fields: [['images', 'pictures', 'Pictures — upright ones take two rows']] },
  bullets: { label: '• bullets', fields: [['count', 'number', 'How many'], ...layoutFields()] },
  space:   { label: 'Space', fields: [['size', 'number', 'Lines']] },
  html:    { label: 'Raw HTML', fields: [['html', 'code', 'HTML'], ...layoutFields()] },
};
function layoutFields() { return [['width', ['full', 'half', 'third'], 'Width'], ['align', ['', 'center', 'right'], 'Align']]; }

function blocksTab(ed, pg) {
  pg.blocks = pg.blocks || [];
  const wrap = h('div', { class: 'cards' });
  pg.blocks.forEach((b, i) => wrap.append(blockCard(pg, b, i, wrap)));
  ed.append(wrap);
  const add = h('div', { class: 'addbar' });
  for (const [k, t] of Object.entries(BLOCK_TYPES)) {
    const btn = h('button', {}, '+ ' + t.label);
    btn.onclick = () => {
      const nb = { type: k };
      if (k === 'text' || k === 'small' || k === 'mono') nb.text = '';
      if (k === 'list') nb.items = [{ year: '', title: '' }];
      if (k === 'space') nb.size = 2;
      const at = UI.sel != null ? UI.sel + 1 : pg.blocks.length;
      pg.blocks.splice(at, 0, nb); UI.sel = at;
      changed('site', { rerender: true });
      setTimeout(() => $(`.card[data-i="${at}"] textarea, .card[data-i="${at}"] input`)?.focus(), 30);
    };
    add.append(btn);
  }
  ed.append(h('label', { class: 'k' }, 'Add a block' + (UI.sel != null ? ' (after the selected one)' : '')), add);
  ed.append(h('p', { class: 'hint' }, 'Click anything in the preview to jump to it here. Drag ⠿ to reorder.'));
}

function blockCard(pg, b, i, list) {
  const t = BLOCK_TYPES[b.type] || { label: b.type, fields: [] };
  const c = h('div', { class: 'card' + (UI.sel === i ? ' sel' : '') + (b.hidden ? ' hid' : '') + (UI.sel === i ? '' : ' folded'), 'data-i': i, draggable: true });
  const head = h('header');
  head.append(h('span', { class: 'grip' }, '⠿'), h('span', { class: 'ty' }, t.label), h('span', { class: 'pv' }, preview(b)));
  const hide = h('button', { title: b.hidden ? 'Show on the site' : 'Hide from the site' }, b.hidden ? 'hidden' : 'shown');
  hide.onclick = e => { e.stopPropagation(); b.hidden = !b.hidden || undefined; changed('site', { rerender: true }); };
  const dup = h('button', { title: 'Duplicate' }, '⧉');
  dup.onclick = e => { e.stopPropagation(); pg.blocks.splice(i + 1, 0, JSON.parse(JSON.stringify(b))); changed('site', { rerender: true }); };
  const del = h('button', { title: 'Delete' }, '✕');
  del.onclick = e => { e.stopPropagation(); if (!confirm('Delete this block? (Undo brings it back.)')) return; pg.blocks.splice(i, 1); UI.sel = null; changed('site', { rerender: true }); };
  head.append(hide, dup, del);
  head.onclick = () => { UI.sel = UI.sel === i ? null : i; renderEditor(); sendSite(UI.sel); };
  c.append(head);
  const body = h('div', { class: 'body' });
  for (const [k, kind, label] of t.fields) body.append(field(b, k, kind, label, () => { $('.pv', head).textContent = preview(b); }));
  if (b.note !== undefined || b.hidden) body.append(field(b, 'note', 'text', 'Private note (only seen here)'));
  c.append(body);
  dragSort(c, i, list, (from, to) => { const [m] = pg.blocks.splice(from, 1); pg.blocks.splice(to, 0, m); UI.sel = to; changed('site', { rerender: true }); });
  return c;
}
function preview(b) {
  const s = b.text || b.caption || b.url || b.src || (b.items ? b.items.map(x => x.title).join(' · ') : '') || b.html || (b.size != null ? b.size + ' lines' : '');
  return String(s).replace(/[*[\]]|\(http\S+\)/g, '').slice(0, 80);
}

/* generic field editor */
function field(obj, key, kind, label, onInput) {
  const wrap = h('div');
  if (label) wrap.append(h('label', { class: 'k' }, label));
  const set = v => { if (v === '' || v === undefined || v === null) delete obj[key]; else obj[key] = v; onInput && onInput(); changed('site'); };
  let inp;
  if (Array.isArray(kind)) {
    inp = h('select'); kind.forEach(o => inp.append(h('option', { value: o }, o || '—')));
    inp.value = obj[key] ?? ''; inp.onchange = () => set(inp.value);
  } else if (kind === 'textarea' || kind === 'code') {
    inp = h('textarea', { class: kind === 'code' ? 'code' : '', rows: Math.min(14, Math.max(3, String(obj[key] || '').split('\n').length + 1)) });
    inp.value = obj[key] ?? ''; inp.oninput = () => set(inp.value);
    if (kind === 'code') tabby(inp);
  } else if (kind === 'bool') {
    inp = h('input', { type: 'checkbox' }); inp.checked = !!obj[key]; inp.onchange = () => set(inp.checked || (key === 'playable' ? false : undefined));
    if (key === 'playable') inp.checked = obj[key] !== false;
  } else if (kind === 'number') {
    inp = h('input', { type: 'number', step: 'any' }); inp.value = obj[key] ?? ''; inp.oninput = () => set(inp.value === '' ? undefined : +inp.value);
  } else if (kind === 'image') {
    inp = h('div', { class: 'row' });
    const t = h('input', { type: 'text' }); t.value = obj[key] || ''; t.oninput = () => set(t.value);
    const pick = h('button', {}, 'choose / upload…'); pick.onclick = () => pickMedia('images', obj[key], v => { t.value = v; set(v); renderEditor(); });
    inp.append(t, pick);
  } else if (kind === 'items') {
    inp = itemsEditor(obj, onInput);
  } else if (kind === 'pictures') {
    inp = picturesEditor(obj);
  } else {
    inp = h('input', { type: kind === 'url' ? 'url' : 'text' }); inp.value = obj[key] ?? ''; inp.oninput = () => set(inp.value);
  }
  wrap.append(inp);
  return wrap;
}

function picturesEditor(b) {
  const box = h('div', { class: 'items' });
  const draw = () => {
    box.innerHTML = '';
    (b.images = b.images || []).forEach((p, i) => {
      const row = h('div', { class: 'row' });
      const fig = h('figure', { style: `width:56px;height:40px;margin:0;background:#111 center/cover url(${src(p.src || '')})` });
      const alt = h('input', { type: 'text', placeholder: 'description' }); alt.value = p.alt || '';
      alt.oninput = () => { p.alt = alt.value || undefined; changed('site'); };
      const pick = h('button', {}, 'change…'); pick.onclick = () => pickMedia('images', p.src, v => { p.src = v; draw(); changed('site', { rerender: true }); });
      const up = h('button', { title: 'Move earlier' }, '↑'); up.onclick = () => { if (i) { b.images.splice(i - 1, 0, b.images.splice(i, 1)[0]); draw(); changed('site', { rerender: true }); } };
      const del = h('button', { title: 'Remove' }, '✕'); del.onclick = () => { b.images.splice(i, 1); draw(); changed('site', { rerender: true }); };
      row.append(fig, alt, pick, up, del); box.append(row);
    });
    const add = h('button', {}, '+ picture'); add.onclick = () => pickMedia('images', '', v => { b.images.push({ src: v }); draw(); changed('site', { rerender: true }); });
    box.append(add);
  };
  draw();
  return box;
}
function itemsEditor(b, onInput) {
  const box = h('div', { class: 'items' });
  const draw = () => {
    box.innerHTML = '';
    const tr = b.style === 'tracks';
    box.append(h('div', { class: 'it hint' + (tr ? ' tr' : '') }, h('span', {}, 'year'), h('span', {}, 'title'), h('span', {}, 'note'), h('span', {}, 'link'), ...(tr ? [h('span', {}, 'song'), h('span')] : []), h('span')));
    if (tr) box.append(h('p', { class: 'hint' }, 'Add a song to a track and this list becomes the album\u2019s own player on the site: a play button, the song that is on, and every track clickable. It keeps playing if the visitor goes to another page. mp3 is best.'));
    (b.items || []).forEach((it, i) => {
      const row = h('div', { class: 'it' });
      for (const k of ['year', 'title', 'note', 'link']) {
        const x = h('input', { type: 'text', placeholder: k }); x.value = it[k] || '';
        x.oninput = () => { if (x.value) it[k] = x.value; else delete it[k]; onInput && onInput(); changed('site'); };
        row.append(x);
      }
      // tracks: each row can have its own song — the list then becomes the album's player on the site
      if (b.style === 'tracks') {
        row.classList.add('tr');
        const name = it.src ? it.src.split('/').pop() : '';
        const song = h('button', { title: it.src ? 'Song: ' + it.src + ' — click to change' : 'Upload or choose this track\u2019s song' }, it.src ? '♪ ' + name : '♪ add song…');
        song.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px' + (it.src ? '' : ';opacity:.7');
        song.onclick = () => pickMedia('audio', it.src, v => { it.src = v; draw(); changed('site', { rerender: true }); });
        const off = h('button', { title: 'Take the song off this track (the file stays in Media)' }, '−');
        off.disabled = !it.src; off.onclick = () => { delete it.src; draw(); changed('site', { rerender: true }); };
        row.append(song, off);
      }
      const del = h('button', { title: 'Remove row' }, '✕'); del.onclick = () => { b.items.splice(i, 1); draw(); changed('site'); };
      row.append(del); box.append(row);
    });
    const add = h('button', {}, '+ row'); add.onclick = () => { (b.items = b.items || []).push({ title: '' }); draw(); changed('site'); };
    box.append(add);
  };
  draw();
  return box;
}

/* ── field (backdrop) tab ── */
function fieldTab(ed, pg) {
  const bd = pg.backdrop = pg.backdrop || { type: 'none' };
  bd.params = bd.params || {};
  const sel = h('select');
  for (const [k, v] of Object.entries(BACKDROPS)) sel.append(h('option', { value: k }, v.label));
  sel.value = bd.type;
  sel.onchange = () => {
    bd.type = sel.value;
    if (bd.type === 'shader' && !bd.code) bd.code = SHADER_TEMPLATE;
    changed('backdrop'); changed('site'); renderEditor();
  };
  ed.append(h('label', { class: 'k' }, 'Kind of field'), sel);
  // what a click on the empty field does (fields.js: bd.click)
  const CLICKS = [['', 'the usual for this kind'], ['singularity', 'a burst — the picture folds into spinning mirrors'], ['shatter', 'shatter — it cracks into shards that settle back'],
    ...(bd.type === 'ripple' ? [['drop', 'a stone — rings go out through the liquid']] : []), ...(bd.type === 'field' ? [['shape', 'a new shape for the magnet ring']] : []), ['none', 'nothing']];
  const ck = h('select'); CLICKS.forEach(([v, l]) => ck.append(h('option', { value: v }, l)));
  ck.value = CLICKS.some(([v]) => v === bd.click) ? bd.click || '' : '';
  ck.onchange = () => { if (ck.value) bd.click = ck.value; else delete bd.click; changed('backdrop'); changed('site'); };
  if (bd.type !== 'none') ed.append(h('label', { class: 'k' }, 'A click on the background (computers — on phones a touch steers the field instead)'), ck);
  ed.append(h('p', { class: 'hint' }, 'Every field listens to the harp: string energies and loudness reach the shader, so what visitors play changes what they see.'));

  if (bd.type === 'kaleidoscope') {
    ed.append(field(bd, 'text', 'text', 'Words in the mirrors instead of a picture (leave empty to use the picture)', () => { if (!bd.text) delete bd.text; changed('backdrop'); }));
    if (bd.text) ed.append(field(bd, 'sub', 'text', 'Small line above the words', () => changed('backdrop')));
  }
  if (bd.type !== 'none' && !bd.text) {
    ed.append(h('label', { class: 'k' }, 'Picture it uses'));
    const row = h('div', { class: 'row' });
    const cur = h('div', { class: 'thumbs' });
    const fig = h('figure', { style: bd.image ? `background-image:url(${src(bd.image)})` : '' }, h('figcaption', {}, bd.image || 'none'));
    cur.append(fig);
    const btns = h('div');
    const pick = h('button', {}, 'choose / upload…'); pick.onclick = () => pickMedia('images', bd.image, v => { bd.image = v; changed('backdrop'); changed('site'); renderEditor(); });
    const none = h('button', {}, 'no picture'); none.onclick = () => { bd.image = ''; changed('backdrop'); changed('site'); renderEditor(); };
    btns.append(pick, ' ', none);
    row.append(cur, btns); ed.append(row);
  } else {
    ed.append(h('label', { class: 'k' }, 'Colour'));
    const c = h('input', { type: 'color' }); c.value = bd.color || DRAFT.site.ground || '#05060a';
    c.oninput = () => { bd.color = c.value; changed('backdrop'); }; ed.append(c);
  }

  const spec = BACKDROPS[bd.type]?.params || {};
  if (Object.keys(spec).length) {
    ed.append(h('label', { class: 'k' }, 'Settings — drag and watch'));
    for (const [k, s] of Object.entries(spec)) ed.append(param(bd.params, k, s, () => changed('backdrop')));
    const reset = h('button', {}, 'reset to defaults'); reset.onclick = () => { bd.params = {}; changed('backdrop'); changed('site'); renderEditor(); };
    const rnd = h('button', {}, 'surprise me'); rnd.onclick = () => {
      for (const [k, s] of Object.entries(spec)) {
        if (s.type === 'bool') bd.params[k] = Math.random() > 0.5;
        else if (s.type === 'color') continue;
        else if (s.type === 'select') bd.params[k] = s.options[Math.floor(Math.random() * s.options.length)][0];
        else bd.params[k] = +(s.min + Math.random() * (s.max - s.min)).toFixed(s.step < 1 ? 2 : 0);
      }
      changed('backdrop'); changed('site'); renderEditor();
    };
    ed.append(h('div', { class: 'addbar' }, reset, rnd));
  }

  if (bd.type === 'shader') {
    ed.append(h('label', { class: 'k' }, 'GLSL — Shadertoy style. ⌘↵ or pause typing to run.'));
    const ta = h('textarea', { class: 'code', spellcheck: false }); ta.value = bd.code || SHADER_TEMPLATE; tabby(ta);
    let t = 0;
    const run = () => { bd.code = ta.value; changed('backdrop'); changed('site'); };
    ta.oninput = () => { clearTimeout(t); t = setTimeout(run, 500); };
    ta.onkeydown = e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); run(); } };
    ed.append(ta, h('div', { id: 'shaderMsg' }));
    ed.append(h('p', { class: 'hint' }, 'Available: iTime, iResolution, iMouse, iChannel0 (the picture), iLevel (how loud the harp is, 0–1), iString(i) (energy of string i, 0–24). Most single-pass Shadertoy shaders paste straight in.'));
    const tpl = h('button', {}, 'start again from the template'); tpl.onclick = () => { ta.value = SHADER_TEMPLATE; run(); };
    ed.append(tpl);
  }
  ed.append(h('div', { id: 'shaderMsg2' }));
}
function showShaderError(err) {
  const box = $('#shaderMsg') || $('#shaderMsg2'); if (!box) return;
  box.className = err ? 'err' : 'ok'; box.textContent = err ? err : (DRAFT.pages[UI.page]?.backdrop?.type === 'shader' ? 'compiled ✓' : '');
}
function param(obj, k, s, on) {
  const row = h('div', { class: 'param' + (s.type === 'bool' ? ' bool' : '') });
  row.append(h('span', {}, s.label || k));
  const v = obj[k] ?? s.def;
  if (s.type === 'bool') {
    const c = h('input', { type: 'checkbox' }); c.checked = !!v; c.onchange = () => { obj[k] = c.checked; on(); }; row.append(c);
  } else if (s.type === 'select') {
    const c = h('select'); s.options.forEach(([val, lab]) => c.append(h('option', { value: val }, lab))); c.value = v;
    c.onchange = () => { obj[k] = c.value; on(); }; row.append(c);
  } else if (s.type === 'color') {
    const c = h('input', { type: 'color' }); c.value = v; c.oninput = () => { obj[k] = c.value; on(); }; row.append(c, h('output', {}, ''));
  } else {
    const r = h('input', { type: 'range', min: s.min, max: s.max, step: s.step }); r.value = v;
    const o = h('output', {}, fmt(v));
    r.oninput = () => { obj[k] = +r.value; o.textContent = fmt(+r.value); on(); };
    r.ondblclick = () => { delete obj[k]; r.value = s.def; o.textContent = fmt(s.def); on(); };
    r.title = 'double-click to reset';
    row.append(r, o);
  }
  return row;
}
const fmt = v => (Math.abs(v) < 10 && v % 1 ? (+v).toFixed(2) : String(Math.round(v * 10) / 10));

/* ── page tab ── */
function pageTab(ed, pg) {
  const isFront = UI.page === 0;
  ed.append(field(pg, 'title', 'text', 'Title'));
  if (!isFront) {
    ed.append(field(pg, 'menuTitle', 'text', 'Shorter name for the menu (optional)'));
    const s = field(pg, 'slug', 'text', 'Address — ulfurhansson.com/#…');
    $('input', s).onchange = e => {
      const old = pg.slug, nu = slugify(e.target.value) || old;
      pg.slug = nu; e.target.value = nu;
      DRAFT.site.menu.forEach(m => { if (m.to === old) m.to = nu; });
      DRAFT.pages.forEach(q => (q.blocks || []).forEach(b => (b.items || []).forEach(it => { if (it.link === '#' + old) it.link = '#' + nu; })));
      if (old !== nu) (pg.aliases = pg.aliases || []).push(old);
      changed('site', { rerender: true });
    };
    $('input', s).oninput = null;
    ed.append(s);
  }
  ed.append(field(pg, 'layout', ['orbit', 'manifesto', 'sand', 'index', 'play', 'column', 'stage'], 'Layout — orbit (a title as big as the screen, then text on numbered smoked-glass panes and drifting pictures), manifesto (giant words that lean away from the cursor and can be thrown), sand (a giant word, strings over the field, controls at the bottom — for the resonator), index (a catalogue of giant titles), play (the instrument in the middle of one screen, the words above it and its controls below), column (a frosted glass strip on the right) or stage (one object in the middle)'));
  ed.append(field(pg, 'blurb', 'text', 'One line shown beside this page’s lens when someone comes close'));
  const ln = pg.lens = pg.lens || {};
  ed.append(field(ln, 'slices', 'number', 'Mirrors — how many slices this page’s lens (and the home kaleidoscope, while hovered) folds into', () => { if (!Object.keys(ln).length) delete pg.lens; }));
  ed.append(field(pg, 'feed', 'bool', 'Pictures pour into the field as you scroll past them'));
  ed.append(field(pg, 'typefeed', 'bool', 'Hovering a list row writes its title into the field (best on a kaleidoscope)'));
  if (!isFront) {
    ed.append(h('label', { class: 'k' }, 'Arrives with its field already moving — never shown as a flat picture first'));
    const fo = h('input', { type: 'checkbox' }); fo.checked = pg.fold === false;
    fo.onchange = () => { if (fo.checked) pg.fold = false; else delete pg.fold; changed('site'); };
    ed.append(fo);
    ed.append(field(pg, 'hidePin', 'bool', 'Hide the Twitter / Instagram links on this page (the music player stays)'));
  }
  ed.append(h('label', { class: 'k' }, 'Glass strip behind the text'));
  const gl = h('input', { type: 'checkbox' }); gl.checked = pg.glass !== false;
  gl.onchange = () => { if (gl.checked) delete pg.glass; else pg.glass = false; changed('site'); };
  ed.append(gl);
  const sw = h('div');
  sw.append(h('label', { class: 'k' }, 'Its string — sounds when the page opens and when its menu link is touched'));
  const row = h('div', { class: 'param' });
  const r = h('input', { type: 'range', min: 0, max: 24, step: 1 }); r.value = pg.string ?? 0;
  const o = h('output', {}, String(pg.string ?? 0));
  r.oninput = () => { pg.string = +r.value; o.textContent = r.value; send({ type: 'play', s: +r.value, a: 0.6 }); changed('site'); };
  row.append(h('span', {}, 'string'), r, o); sw.append(row); ed.append(sw);
  ed.append(field(pg, 'drone', 'bool', 'Play the drone recording on this page (when sound is on)'));
  if (!isFront) ed.append(field(pg, 'keepFloat', 'bool', 'Keep the front page’s floating picture, in exactly the same place (it stays still while the page changes around it)'));
  if (!isFront && pg.keepFloat) ed.append(field(pg, 'floatLink', 'text', 'Clicking that picture here opens… (e.g. #play — leave empty for nothing)'), field(pg, 'floatHint', 'text', 'Word shown under it on hover (default: play it)'));
  if (!isFront) ed.append(field(pg, 'hidden', 'bool', 'Hidden — only visible here in the studio'));
  if (!isFront) {
    const del = h('button', {}, 'delete this page');
    del.onclick = () => {
      if (!confirm(`Delete “${pg.title}”? (Undo brings it back.)`)) return;
      DRAFT.site.menu = DRAFT.site.menu.filter(m => m.to !== pg.slug);
      DRAFT.pages.splice(UI.page, 1); UI.page = 0; changed('site', { rerender: true });
    };
    const dup = h('button', {}, 'duplicate');
    dup.onclick = () => {
      const c = JSON.parse(JSON.stringify(pg)); c.slug = pg.slug + '-copy'; c.title += ' (copy)'; delete c.aliases;
      DRAFT.pages.splice(UI.page + 1, 0, c); UI.page++; changed('site', { rerender: true });
    };
    ed.append(h('div', { class: 'addbar', style: 'margin-top:24px' }, dup, del));
  }
}

/* ── harp panel ───────────────────────────────────────────────────── */
const HARP_SPEC = {
  root:       { min: 20, max: 330, step: 0.5, label: 'Root Hz' },
  attack:     { min: 0.03, max: 4, step: 0.01, label: 'Magnet attack s' },
  decay:      { min: 0.5, max: 30, step: 0.1, label: 'Decay s' },
  coupling:   { min: 0, max: 1.5, step: 0.01, label: 'Bridge coupling (strings answer each other)' },
  harmonics:  { min: 1, max: 9, step: 1, label: 'Highest harmonic at full pressure' },
  brightness: { min: 0, max: 1, step: 0.01, label: 'Magnet saturation (overtones)' },
  beating:    { min: 0, max: 1.5, step: 0.01, label: 'Beating (two planes)' },
  stiffness:  { min: 0, max: 1, step: 0.01, label: 'Steel stiffness' },
  body:       { min: 0, max: 1.5, step: 0.01, label: 'Wooden body' },
  dream:      { type: 'bool', label: 'Dreams when left alone (plays itself after a minute)' },
  reverb:     { min: 0, max: 1, step: 0.01, label: 'Reverb' },
  volume:     { min: 0, max: 1, step: 0.01, label: 'Volume' },
  droneVolume:{ min: 0, max: 1, step: 0.01, label: 'Drone volume' },
  resonance:  { min: 0, max: 1.5, step: 0.01, label: 'Sympathetic resonance' },
};
function harpEditor(ed) {
  const H = DRAFT.site.harp = { ...DEFAULTS, ...(DRAFT.site.harp || {}) };
  ed.append(h('h2', {}, 'The harp'));
  ed.append(h('p', { class: 'hint' }, 'One instrument runs under the whole site: a physical model of 25 steel strings, each with a magnet that listens to its string through a filter and pushes back — pressure chooses which harmonic the magnet feeds. All strings stand on one bridge and one wooden body, so they ring in sympathy. Visitors play it with the floating harp, the letters on their keyboard, the menu and lists. Tune it here and play it with the strip on the left.'));
  const sel = h('select');
  [...Object.keys(TUNINGS), 'custom'].forEach(k => sel.append(h('option', { value: k }, k)));
  sel.value = H.tuning;
  sel.onchange = () => { H.tuning = sel.value; changed('harp'); changed('site'); renderEditor(); };
  ed.append(h('label', { class: 'k' }, 'Tuning'), sel);
  if (H.tuning === 'custom') {
    const ta = field(H, 'custom', 'textarea', 'Custom — 25 values: Hz (220), ratios of the root (3/2) or cents above it (702c)');
    $('textarea', ta).oninput = e => { H.custom = e.target.value; changed('harp'); changed('site'); drawViz(); };
    ed.append(ta);
  }
  const viz = h('div', { class: 'tuneviz', title: 'the 25 strings, low to high (log scale)' }); ed.append(viz);
  const drawViz = () => {
    const f = H.tuning === 'custom' && H.custom ? parseTuning(H.custom, H.root) : (TUNINGS[H.tuning] || TUNINGS.harmonic)(H.root);
    viz.innerHTML = '';
    const lo = Math.log2(20), hi = Math.log2(5000);
    f.slice(0, 25).forEach((hz, s) => {
      const x = (Math.log2(hz) - lo) / (hi - lo) * 100;
      const i = h('i', { style: `left:${x}%;height:${30 + (s % 5) * 8}px`, title: `string ${s}: ${hz.toFixed(1)} Hz` }); viz.append(i);
    });
    [55, 110, 220, 440, 880, 1760, 3520].forEach(hz => viz.append(h('b', { style: `left:${(Math.log2(hz) - lo) / (hi - lo) * 100}%` }, hz)));
  };
  drawViz();
  for (const [k, s] of Object.entries(HARP_SPEC)) ed.append(param(H, k, { ...s, def: DEFAULTS[k] }, () => { changed('harp'); localStorage.setItem(LS.draft, JSON.stringify(DRAFT)); if (k === 'root') drawViz(); }));
  ed.append(h('label', { class: 'k' }, 'Drone recording'));
  const row = h('div', { class: 'row' });
  const t = h('input', { type: 'text' }); t.value = H.drone || ''; t.oninput = () => { H.drone = t.value; changed('harp'); changed('site'); };
  const pick = h('button', {}, 'choose / upload…'); pick.onclick = () => pickMedia('audio', H.drone, v => { H.drone = v; changed('harp'); changed('site'); renderEditor(); });
  row.append(t, pick); ed.append(row);
  const sweep = h('button', {}, 'play all 25, slowly');
  sweep.onclick = async () => { for (let s = 0; s < STRINGS; s++) { send({ type: 'play', s, a: 0.55 }); await new Promise(r => setTimeout(r, 140)); } };
  const chord = h('button', {}, 'strike 5 at random');
  chord.onclick = () => { for (let k = 0; k < 5; k++) send({ type: 'play', s: Math.floor(Math.random() * 25), a: 0.5 + Math.random() * 0.5 }); };
  ed.append(h('div', { class: 'addbar', style: 'margin-top:16px' }, sweep, chord));
  ed.append(field(DRAFT.site, 'keys', 'bool', 'Visitors can play with their keyboard (z…m, a…l, q…o = strings 0–24)'));
}

/* ── site panel ───────────────────────────────────────────────────── */
function siteEditor(ed) {
  const S = DRAFT.site;
  ed.append(h('h2', {}, 'Site'));
  ed.append(field(S, 'title', 'text', 'Name (browser tab)'));
  ed.append(field(S, 'description', 'textarea', 'Description (search engines, link previews)'));
  const colours = h('div', { class: 'row3' });
  [['text', 'Text'], ['accent', 'Glow / accent'], ['ground', 'Ground']].forEach(([k, l]) => {
    const w = h('div'); w.append(h('label', { class: 'k' }, l));
    const c = h('input', { type: 'color' }); c.value = S[k] || '#ffffff'; c.oninput = () => { S[k] = c.value; changed('site'); };
    w.append(c); colours.append(w);
  });
  ed.append(colours);
  ed.append(field(S, 'footer', 'bool', 'Show “Index  Next →” at the bottom of pages'));
  ed.append(h('label', { class: 'k' }, 'Menu (top left)'));
  const box = h('div', { class: 'cards' });
  const draw = () => {
    box.innerHTML = '';
    S.menu.forEach((m, i) => {
      const c = h('div', { class: 'card', draggable: true, 'data-i': i });
      const row = h('div', { class: 'body', style: 'display:grid;grid-template-columns:20px 1fr 1fr 28px;gap:6px;align-items:center;padding:6px 8px' });
      const lab = h('input', { type: 'text', placeholder: '(empty = a gap)' }); lab.value = m.label || ''; lab.oninput = () => { m.label = lab.value; changed('site'); };
      const to = h('select');
      DRAFT.pages.forEach(p => to.append(h('option', { value: p.slug }, 'page: ' + (p.menuTitle || p.title))));
      to.append(h('option', { value: '__url' }, 'another address…'));
      const isPage = DRAFT.pages.some(p => p.slug === m.to);
      to.value = isPage ? m.to : '__url';
      const url = h('input', { type: 'url', placeholder: 'https://…', style: isPage ? 'display:none' : '' }); url.value = isPage ? '' : (m.to || '');
      to.onchange = () => { if (to.value === '__url') { url.style.display = ''; url.focus(); } else { m.to = to.value; url.style.display = 'none'; changed('site'); } };
      url.oninput = () => { m.to = url.value; changed('site'); };
      const del = h('button', {}, '✕'); del.onclick = () => { S.menu.splice(i, 1); draw(); changed('site'); };
      const tw = h('div'); tw.append(to, url);
      row.append(h('span', { class: 'grip' }, '⠿'), lab, tw, del);
      c.append(row); box.append(c);
      dragSort(c, i, box, (from, t) => { const [x] = S.menu.splice(from, 1); S.menu.splice(t, 0, x); draw(); changed('site'); });
    });
  };
  draw();
  const add = h('button', {}, '+ menu item'); add.onclick = () => { S.menu.push({ label: 'New', to: DRAFT.pages[1]?.slug || '' }); draw(); changed('site'); };
  ed.append(box, h('div', { class: 'addbar' }, add));
  musicEditor(ed);
}

/* names in track lists (rows without a link) — the same matching as js/tune.js */
const normName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/<[^>]+>|\*/g, '').toLowerCase().replace(/[^a-z0-9þðæö]+/g, ' ').trim();
function trackNames() {
  const out = [];
  DRAFT.pages.forEach(p => (p.blocks || []).forEach(b => {
    if (b.type !== 'list' || b.hidden) return;
    (b.items || []).forEach((it, k) => { if (it.title && !it.link && !it.hidden && !it.src) out.push({ page: p.title, n: String(k + 1).padStart(2, '0'), title: it.title }); });
  }));
  return out;
}
/* the small record player in the header: songs to upload, in playing order */
function musicEditor(ed) {
  const S = DRAFT.site;
  ed.append(h('label', { class: 'k' }, 'Music player (top right, before the links)'));
  ed.append(h('p', { class: 'hint' }, 'Upload songs here (mp3 is best — under 40 MB each). Visitors press play in the header; it keeps playing from page to page and goes on to the next song. A song whose title is the same as a name in a track list (on Arborescence, for example) plays when that name is clicked. With no songs, the player is hidden.'));
  const box = h('div', { class: 'cards' });
  const names = trackNames();
  const dl = h('datalist', { id: 'trackNames' }); names.forEach(x => dl.append(h('option', { value: x.title }, x.page)));
  const spare = h('p', { class: 'hint' });
  const draw = () => {
    box.innerHTML = '';
    const used = new Set((S.music || []).map(m => normName(m.title)));
    const without = names.filter(x => !used.has(normName(x.title)));
    spare.textContent = without.length ? 'Track names with no song yet: ' + without.map(x => x.title).join(', ') : names.length ? 'Every track name has a song.' : '';
    (S.music || []).forEach((m, i) => {
      const c = h('div', { class: 'card', draggable: true, 'data-i': i });
      const row = h('div', { class: 'body', style: 'display:grid;grid-template-columns:20px 1fr 1fr auto 28px;gap:6px;align-items:center;padding:6px 8px' });
      const t = h('input', { type: 'text', placeholder: 'title', list: 'trackNames' }); t.value = m.title || '';
      const where = h('div', { class: 'hint', style: 'grid-column:2/-1;margin:0' });
      const say = () => {
        const hit = names.filter(x => normName(x.title) === normName(m.title));
        where.textContent = hit.length ? '▸ plays when visitors click ' + hit.map(x => `“${x.title}” (${x.page} · ${x.n})`).join(', ') : 'Only in the player — no track name matches this title. Pick one from the suggestions to link it.';
        where.style.color = hit.length ? '' : '#c9a24a';
      };
      say();
      t.oninput = () => { m.title = t.value; say(); changed('site'); };
      t.onchange = () => draw();
      const f = h('input', { type: 'text', placeholder: 'media/song.mp3' }); f.value = m.src || ''; f.oninput = () => { m.src = f.value; changed('site'); };
      const pick = h('button', {}, 'choose / upload…');
      pick.onclick = () => pickMedia('audio', m.src, v => { m.src = v; if (!m.title) m.title = v.split('/').pop().replace(/\.[^.]+$/, '').replace(/-/g, ' '); changed('site'); draw(); });
      const del = h('button', { title: 'Remove song' }, '✕'); del.onclick = () => { S.music.splice(i, 1); if (!S.music.length) delete S.music; draw(); changed('site'); };
      row.append(h('span', { class: 'grip' }, '⠿'), t, f, pick, del, where);
      c.append(row); box.append(c);
      dragSort(c, i, box, (from, to) => { const [x] = S.music.splice(from, 1); S.music.splice(to, 0, x); draw(); changed('site'); });
    });
  };
  draw();
  const add = h('button', {}, '+ song');
  add.onclick = () => pickMedia('audio', '', v => {
    // a file named like a track gets that track's exact name
    const guess = v.split('/').pop().replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]*/, '').replace(/-/g, ' ');
    const hit = names.find(x => normName(x.title) === normName(guess));
    (S.music = S.music || []).push({ title: hit ? hit.title : guess, src: v }); changed('site'); draw();
  });
  ed.append(dl, box, h('div', { class: 'addbar' }, add), spare);
}

/* ── media ────────────────────────────────────────────────────────── */
function mediaEditor(ed) {
  ed.append(h('h2', {}, 'Media'));
  ed.append(h('p', { class: 'hint' }, 'Pictures are resized in your browser before upload (largest side 2400 px). GIFs and SVGs are kept as they are. New files go up with your next publish. ✕ removes a file from the site at the next publish — only files nothing uses can be removed.'));
  ed.append(dropZone('images'), thumbs('images', null, null, true));
  ed.append(h('label', { class: 'k' }, 'Sounds'), dropZone('audio'));
  const list = h('ul', { class: 'sounds' });
  allMedia('audio').forEach(a => {
    const li = h('li', {}, a.src + (PENDING.has(a.src) ? ' — not yet published' : ''));
    li.append(' ', removeBtn(a.src));
    list.append(li);
  });
  ed.append(list);
  if (DELETED.size) {
    const p = h('p', { class: 'hint' }, `Removed at the next publish: ${[...DELETED].join(', ')} `);
    const back = h('button', {}, 'keep them after all'); back.onclick = () => { DELETED.clear(); saveDeleted(); status(); renderEditor(); };
    p.append(back); ed.append(p);
  }
}
/** where a file is used, in words ('' = nowhere) */
function usedBy(path) {
  if (CODE_FILES.includes(path)) return 'the site itself';
  const q = JSON.stringify(path);
  if (JSON.stringify(DRAFT.site).includes(q)) return 'the site settings (menu, harp or music player)';
  const p = DRAFT.pages.find(pg => JSON.stringify(pg).includes(q));
  return p ? `the page “${p.title}”` : '';
}
function removeBtn(path) {
  const b = h('button', { class: 'rm', title: 'Remove this file from the site' }, '✕');
  b.onclick = async e => {
    e.stopPropagation();
    const by = usedBy(path);
    if (by) { toast(`${path} is used by ${by} — take it out there first.`); return; }
    if (PENDING.has(path)) { if (!confirm(`Remove ${path}? It was never published.`)) return; URL.revokeObjectURL(PENDING.get(path).url); PENDING.delete(path); await idbDel(path); }
    else { if (!confirm(`Remove ${path} from the site at the next publish? (Earlier versions keep a copy.)`)) return; DELETED.add(path); saveDeleted(); }
    status(); renderEditor();
  };
  return b;
}
function allMedia(kind) {
  const pend = [...PENDING.entries()].filter(([, v]) => v.kind === kind).map(([src]) => ({ src }));
  return [...pend, ...(MEDIA[kind] || []).filter(m => !PENDING.has(m.src) && !DELETED.has(m.src))];
}
function thumbs(kind, current, choose, removable = false) {
  const g = h('div', { class: 'thumbs' });
  allMedia(kind).forEach(m => {
    const f = h('figure', { class: (m.src === current ? 'on ' : '') + (PENDING.has(m.src) ? 'pending' : ''), style: `background-image:url("${src(m.src)}")`, title: m.src }, h('figcaption', {}, m.src.split('/').pop()));
    if (removable) f.append(removeBtn(m.src));
    if (choose) f.onclick = () => choose(m.src);
    g.append(f);
  });
  return g;
}
function dropZone(kind, after) {
  const z = h('label', { class: 'drop' }, kind === 'images' ? 'drop pictures here, or click' : 'drop a sound file here, or click');
  const inp = h('input', { type: 'file', multiple: true, accept: kind === 'images' ? 'image/*' : 'audio/*', hidden: true });
  z.append(inp);
  const take = async files => { let last; for (const f of files) last = await addUpload(f, kind); if (after && last) after(last); else renderEditor(); };
  inp.onchange = () => take([...inp.files]);
  z.ondragover = e => { e.preventDefault(); z.classList.add('over'); };
  z.ondragleave = () => z.classList.remove('over');
  z.ondrop = e => { e.preventDefault(); z.classList.remove('over'); take([...e.dataTransfer.files]); };
  return z;
}
function pickMedia(kind, current, choose) {
  const body = $('#dlgBody'); body.innerHTML = '';
  body.append(h('h3', {}, kind === 'images' ? 'Choose a picture' : 'Choose a sound'));
  const done = v => { $('#dlg').close(); choose(v); };
  body.append(dropZone(kind, done));
  if (kind === 'images') body.append(thumbs('images', current, done));
  else allMedia('audio').forEach(a => { const b = h('button', { style: 'display:block;margin:4px 0' }, a.src); b.onclick = () => done(a.src); body.append(b); });
  $('#dlg').showModal();
}

async function addUpload(file, kind) {
  let blob = file, ext = (file.name.split('.').pop() || '').toLowerCase();
  if (kind === 'images' && !/gif|svg/.test(file.type)) {
    const im = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(im.width, im.height));
    const keepPng = file.type === 'image/png' && file.size < 1.5e6 && scale === 1;
    if (!keepPng && (scale < 1 || file.size > 900e3 || !/jpe?g|png|webp/.test(ext))) {
      const c = new OffscreenCanvas(Math.round(im.width * scale), Math.round(im.height * scale));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 }); ext = 'jpg';
    }
  }
  if (blob.size > 40e6) { toast('That file is over 40 MB — too big for the site.'); return null; }
  if (kind === 'audio') {
    const mb = (blob.size / 1e6).toFixed(1), raw = /^(wav|aiff?|flac)$/.test(ext);
    if ((raw || blob.size > 15e6) && !confirm(`${file.name} is ${mb} MB${raw ? ' and uncompressed' : ''}. Visitors download all of it before it plays well, and on a phone that is slow. An mp3 at 192 kbps is about 1.5 MB a minute — export one and add that instead?\n\nOK = add this file anyway · Cancel = don't add it`)) return null;
  }
  const dir = kind === 'images' ? 'images/' : 'media/';
  let base = slugify(file.name.replace(/\.[^.]+$/, '')) || 'file', path = `${dir}${base}.${ext}`, n = 2;
  const exists = p => PENDING.has(p) || (MEDIA[kind] || []).some(m => m.src === p);
  while (exists(path)) path = `${dir}${base}-${n++}.${ext}`;
  const b64 = await blobB64(blob);
  PENDING.set(path, { blob, url: URL.createObjectURL(blob), b64, kind });
  await idbPut(path, { blob, kind });
  status(); toast('Added ' + path);
  return path;
}

/* ── publish to GitHub ────────────────────────────────────────────── */
function repo() { return { ...DEFAULT_REPO, ...JSON.parse(localStorage.getItem(LS.repo) || '{}') }; }
function token() { return localStorage.getItem(LS.token) || ''; }
async function gh(path, opt = {}) {
  const R = repo();
  const r = await fetch(`https://api.github.com/repos/${R.owner}/${R.repo}${path}`, {
    ...opt, headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', ...(opt.headers || {}) },
  });
  if (!r.ok) throw new Error(`${r.status} ${(await r.json().catch(() => ({}))).message || r.statusText}`);
  return r.status === 204 ? null : r.json();
}

async function publish() {
  if (!token()) return accountDialog('Sign in first.');
  const msg = prompt('A few words about this change (for the history):', 'Studio edit');
  if (msg === null) return;
  const btn = $('#publish'); btn.disabled = true; status('publishing…');
  try {
    const R = repo();
    const ref = await gh(`/git/ref/heads/${R.branch}`);
    const head = ref.object.sha;
    const remote = await gh(`/contents/data/site.json?ref=${head}`);
    if (BASE_SHA && remote.sha !== BASE_SHA && !confirm('Someone (maybe you, elsewhere) published since this studio loaded. Publishing now replaces their version of the content. Continue?')) throw new Error('stopped — nothing was changed');
    const commit = await gh(`/git/commits/${head}`);
    const tree = [];
    for (const [path, p] of PENDING) {
      const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: p.b64, encoding: 'base64' }) });
      tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      const list = MEDIA[p.kind] = MEDIA[p.kind] || [];
      if (!list.some(m => m.src === path)) {
        const m = { src: path };
        if (p.kind === 'images') { try { const im = await createImageBitmap(p.blob); m.w = im.width; m.h = im.height; } catch { } }
        list.unshift(m);
      }
    }
    for (const path of DELETED) {
      tree.push({ path, mode: '100644', type: 'blob', sha: null });
      for (const k of Object.keys(MEDIA)) MEDIA[k] = (MEDIA[k] || []).filter(m => m.src !== path);
    }
    tree.push({ path: 'data/site.json', mode: '100644', type: 'blob', content: JSON.stringify(DRAFT, null, 1) + '\n' });   // the repo's own format, so a publish only changes what changed
    if (PENDING.size || DELETED.size) tree.push({ path: 'data/media.json', mode: '100644', type: 'blob', content: JSON.stringify(MEDIA, null, 1) + '\n' });
    const nt = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree }) });
    const nc = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: msg || 'Studio edit', tree: nt.sha, parents: [head] }) });
    await gh(`/git/refs/heads/${R.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: nc.sha }) });
    const now = await gh(`/contents/data/site.json?ref=${nc.sha}`);
    BASE_SHA = now.sha; BASE = JSON.stringify(DRAFT);
    PENDING.clear(); await idbClear(); DELETED.clear(); saveDeleted();
    localStorage.removeItem(LS.draft); localStorage.removeItem(LS.base);
    toast('Published. The live site updates in about a minute.');
    status();
  } catch (e) {
    status(); btn.disabled = false;
    // a password sign-in whose key was replaced or revoked: ask for the password again
    if (/^401/.test(e.message) && localStorage.getItem(LS.keyid)) { signOut(); return accountDialog('The saved sign-in stopped working — type the password again.'); }
    toast('Not published: ' + e.message);
  }
}

/* ── the password lock ────────────────────────────────────────────────
   The owner locks a GitHub key with a password: studio/key.json holds the
   key encrypted (AES-GCM, key from PBKDF2-SHA256, 600 000 rounds). Úlfur
   types the password; his browser unlocks the key itself and never shows
   it. The file is public, so the password must be long. ── */
let KEYFILE = null;
const KDF_ROUNDS = 600000;
async function loadKeyFile() {
  try { const r = await fetch('key.json', { cache: 'no-store' }); KEYFILE = r.ok ? await r.json() : null; } catch { KEYFILE = null; }
  // the lock was replaced or removed since this browser signed in: sign in again
  const id = localStorage.getItem(LS.keyid);
  if (id && (!KEYFILE || KEYFILE.data.slice(0, 24) !== id)) signOut();
}
const b64e = u8 => btoa(String.fromCharCode(...u8));
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function kdf(password, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lockKey(payload, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await kdf(password, salt, KDF_ROUNDS);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(payload))));
  return { v: 1, kdf: 'PBKDF2-SHA256', rounds: KDF_ROUNDS, salt: b64e(salt), iv: b64e(iv), data: b64e(data) };
}
async function unlockKey(file, password) {
  const k = await kdf(password, b64d(file.salt), file.rounds);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(file.iv) }, k, b64d(file.data));   // throws on a wrong password
  return JSON.parse(new TextDecoder().decode(plain));
}
function signOut() { localStorage.removeItem(LS.token); localStorage.removeItem(LS.keyid); }
/** a long password: 16+ characters, or four or more words */
function strongEnough(p) { return p.length >= 16 || p.trim().split(/[\s\-_.]+/).filter(w => w.length >= 3).length >= 4; }

function accountDialog(lead) {
  const body = $('#dlgBody'); body.innerHTML = '';
  if (typeof lead !== 'string') lead = '';
  body.append(h('h3', {}, token() ? 'Signed in' : 'Sign in'));
  if (lead) body.append(h('p', { class: 'err' }, lead));
  if (token()) {
    body.append(h('p', { class: 'hint' }, 'This browser can publish. Sign out on a computer that is not yours.'));
    const out = h('button', { type: 'button' }, 'sign out'); out.onclick = () => { signOut(); $('#dlg').close(); status(); toast('Signed out.'); };
    body.append(h('div', { class: 'addbar' }, out));
  } else if (KEYFILE) {
    // Úlfur: just the password
    const pw = h('input', { type: 'password', placeholder: 'password', autocomplete: 'current-password' });
    const say = h('p', { class: 'hint' });
    const go = h('button', { class: 'primary', type: 'button' }, 'sign in');
    const form = h('div', { class: 'pwsign' }, h('label', { class: 'k' }, 'Password'), pw, say, h('div', { class: 'addbar' }, go));
    const tryIt = async e => {
      e?.preventDefault();
      if (!pw.value) return pw.focus();
      go.disabled = true; say.className = 'hint'; say.textContent = 'opening…';
      try {
        const k = await unlockKey(KEYFILE, pw.value);
        localStorage.setItem(LS.token, k.token);
        if (k.owner) localStorage.setItem(LS.repo, JSON.stringify({ owner: k.owner, repo: k.repo, branch: k.branch || 'main' }));
        localStorage.setItem(LS.keyid, KEYFILE.data.slice(0, 24));
        const pub = await loadPublished(); if (!dirty()) { DRAFT = pub; BASE = JSON.stringify(pub); renderAll(); sendSite(); }
        $('#dlg').close(); status(); toast('Signed in — you can publish.');
      } catch {
        await new Promise(r => setTimeout(r, 900));
        say.className = 'err'; say.textContent = 'That password is not right.'; pw.select();
      }
      go.disabled = false;
    };
    go.onclick = tryIt; pw.onkeydown = e => { if (e.key === 'Enter') tryIt(e); };
    body.append(form);
    setTimeout(() => pw.focus(), 50);
  }
  body.append(ownerSetup(!KEYFILE && !token()));
  $('#dlg').showModal();
}

/* the site owner: a GitHub key, tested, and (optionally) locked with a password for Úlfur */
function ownerSetup(open) {
  const R = repo();
  const box = h('details', { class: 'owner' }); box.open = open;
  box.append(h('summary', {}, KEYFILE ? 'Site owner: change the key or the password' : 'Site owner: set up publishing'));
  const guide = h('div', { class: 'keyguide' });
  guide.innerHTML = `<ol class="hint">
    <li>Signed in to GitHub as <b>${R.owner}</b>, open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">a new fine-grained key</a>.</li>
    <li><b>Repository access</b>: <i>Only select repositories</i> → <code>${R.repo}</code>. <b>Permissions</b> → <b>Contents</b>: <i>Read and write</i>. Nothing else.</li>
    <li><b>Generate token</b>, copy it (it starts with <code>github_pat_</code>) and paste it below.</li>
    <li>Choose a long password for Úlfur — four or five random words, e.g. <i>harp-glacier-violet-ninety</i>. The locked key is a public file, so a short password could be guessed.</li>
  </ol>`;
  box.append(guide);
  const t = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' });
  const p1 = h('input', { type: 'password', placeholder: 'password for Úlfur', autocomplete: 'new-password' });
  const p2 = h('input', { type: 'password', placeholder: 'the same again', autocomplete: 'new-password' });
  const rr = h('input', { type: 'text' }); rr.value = `${R.owner}/${R.repo}@${R.branch}`;
  const more = h('details', {}, h('summary', { class: 'hint' }, 'another repository…'), h('label', { class: 'k' }, 'Repository (owner/name@branch)'), rr);
  const say = h('p', { class: 'hint' });
  box.append(h('label', { class: 'k' }, 'GitHub key'), t, h('label', { class: 'k' }, 'Password'), p1, p2, more, say);

  const fail = m => { say.className = 'err'; say.textContent = m; };
  /** set the key in this browser and check that it can write */
  const useKey = async () => {
    const key = t.value.trim();
    if (!key) throw new Error('Paste the GitHub key first.');
    const m = rr.value.match(/^([\w.-]+)\/([\w.-]+)(?:@([\w./-]+))?$/);
    if (!m) throw new Error('The repository should look like owner/name@branch.');
    const target = { owner: m[1], repo: m[2], branch: m[3] || 'main' };
    localStorage.setItem(LS.token, key); localStorage.setItem(LS.repo, JSON.stringify(target)); localStorage.removeItem(LS.keyid);
    try {
      const info = await gh('');
      if (info.permissions && !info.permissions.push) throw new Error('it can read the site but not change it. Give it Contents: Read and write.');
    } catch (e) {
      signOut();
      throw new Error('The key does not work yet: ' + (/401/.test(e.message) ? 'GitHub did not accept it — copied whole? expired?' : /404/.test(e.message) ? `it cannot see ${target.owner}/${target.repo} — choose that repository for it.` : e.message));
    }
    return { key, target };
  };

  const lock = h('button', { class: 'primary', type: 'button' }, 'lock it with the password and publish');
  lock.onclick = async () => {
    if (p1.value !== p2.value) return fail('The two passwords are not the same.');
    if (!strongEnough(p1.value)) return fail('That password is too short to be safe in a public file. Use at least 16 characters, or four or more words.');
    lock.disabled = true; say.className = 'hint'; say.textContent = 'testing the key…';
    try {
      const { key, target } = await useKey();
      say.textContent = 'locking…';
      const file = await lockKey({ token: key, ...target }, p1.value);
      const path = '/contents/studio/key.json';
      let sha; try { sha = (await gh(`${path}?ref=${target.branch}`)).sha; } catch { }
      await gh(path, { method: 'PUT', body: JSON.stringify({ message: KEYFILE ? 'Studio: new locked key' : 'Studio: locked key for password sign-in', content: b64e(new TextEncoder().encode(JSON.stringify(file, null, 1) + '\n')), branch: target.branch, ...(sha ? { sha } : {}) }) });
      KEYFILE = file; localStorage.setItem(LS.keyid, file.data.slice(0, 24));
      $('#dlg').close(); status();
      toast('Done. In about a minute Úlfur can sign in with the password. Send it to him separately from the link.');
    } catch (e) { fail(e.message); }
    lock.disabled = false;
  };
  const only = h('button', { type: 'button' }, 'just use the key in this browser');
  only.onclick = async () => {
    try { await useKey(); const pub = await loadPublished(); if (!dirty()) { DRAFT = pub; BASE = JSON.stringify(pub); renderAll(); sendSite(); } $('#dlg').close(); status(); toast('Key works — you can publish.'); }
    catch (e) { fail(e.message); }
  };
  box.append(h('div', { class: 'addbar' }, lock, only));
  if (KEYFILE) box.append(h('p', { class: 'hint' }, 'To stop the password working at once: delete the key on GitHub (Settings → Developer settings → Personal access tokens). To change the password: make a new key, lock it here with the new password, then delete the old key on GitHub (old locked copies stay in the site’s history, so the old key must go).'));
  return box;
}

async function historyDialog() {
  const body = $('#dlgBody'); body.innerHTML = '<h3>Earlier versions</h3>';
  if (!token()) { body.append(h('p', { class: 'hint' }, 'Sign in with a GitHub key to see the history.')); $('#dlg').showModal(); return; }
  const ul = h('ul', { class: 'hist', style: 'list-style:none;padding:0' }); body.append(h('p', { class: 'hint' }, 'Opening a version loads it as a draft. Nothing changes until you publish.'), ul);
  $('#dlg').showModal();
  try {
    const list = await gh(`/commits?path=data/site.json&per_page=30&sha=${repo().branch}`);
    list.forEach(c => {
      const li = h('li', {}, h('span', {}, `${new Date(c.commit.author.date).toLocaleString()} — ${c.commit.message.split('\n')[0]}`));
      const b = h('button', { type: 'button' }, 'open');
      b.onclick = async () => {
        const f = await gh(`/contents/data/site.json?ref=${c.sha}`);
        DRAFT = JSON.parse(b64dec(f.content)); changed('site', { rerender: true }); $('#dlg').close(); toast('Loaded the version from ' + new Date(c.commit.author.date).toLocaleDateString());
      };
      li.append(b); ul.append(li);
    });
  } catch (e) { ul.append(h('li', {}, 'Could not load: ' + e.message)); }
}

/* ── help ─────────────────────────────────────────────────────────── */
function helpPanel(ed) {
  ed.innerHTML = `<div class="help">
  <h2>How this works</h2>
  <p>The site is one instrument with many rooms. A model of the Segulharpa — 25 strings, each driven by a magnet — runs underneath every page. Each page has a <b>field</b> (a backdrop, drawn by a shader on the graphics card) and a <b>string</b>. The fields listen to the harp: when strings ring, the kaleidoscope's wedges light, the water ripples, the magnetic field lines bloom.</p>
  <h4>Visitors play it by</h4>
  <ul><li>touching the floating harp on the front page — the angle picks the string, closer to the centre presses harder, holding presses harder still</li>
  <li>typing — z…m, a…l, q…o are the 25 strings; Shift presses hard</li>
  <li>touching menu links and list rows — each has its own string</li>
  <li>the Resonance page — the drone, the microphone or their own sound file sent through the strings</li>
  <li>“keep this chord” — copies a link that plays the chord they were holding to whoever opens it</li></ul>
  <h4>Editing</h4>
  <p>Everything you change is a draft, saved in this browser, shown live on the right. Click something in the preview to find it here. ⌘Z undoes. <b>Publish</b> (⌘S) sends it all to GitHub as one commit; the live site follows in about a minute. <b>History</b> brings back any earlier version as a draft.</p>
  <h4>Your own shaders</h4>
  <p>Choose <i>Your own shader</i> in a page's Field tab. Write a Shadertoy-style <code>mainImage</code>. Extra inputs: <code>iLevel</code> (0–1, how loud the harp is) and <code>iString(i)</code> (0–1, energy of string <i>i</i>). The page picture is <code>iChannel0</code>.</p>
  <h4>Underneath</h4>
  <p>Plain files, no build step: <code>data/site.json</code> holds all content; <code>js/harp.js</code> is the instrument, <code>js/fields.js</code> the shaders, <code>js/app.js</code> the pages. Add a new field type by adding an entry to <code>BACKDROPS</code> in fields.js — the studio builds its sliders from the <code>params</code> list automatically. A new block type is a function in <code>BLOCKS</code> (app.js) and an entry in <code>BLOCK_TYPES</code> (studio.js).</p>
  </div>`;
}

/* ── small things ─────────────────────────────────────────────────── */
function h(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue; if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v); }
  for (const k of kids) if (k != null) n.append(k instanceof Node ? k : String(k));
  return n;
}
function esc(s) { return String(s).replace(/<[^>]+>/g, ''); }
function src(p) { return PENDING.has(p) ? PENDING.get(p).url : (/^(https?:|blob:|data:)/.test(p) ? p : '../' + p); }
function slugify(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[þÞ]/g, 'th').replace(/[ðÐ]/g, 'd').replace(/[æÆ]/g, 'ae').replace(/[öÖøØ]/g, 'o').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => n.classList.remove('show'), 4200); }
function download(name, text) { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); a.click(); }
function b64dec(s) { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0))); }
function blobB64(b) { return new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); }); }
function tabby(ta) { ta.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } }); }
function dragSort(node, i, list, done) {
  node.addEventListener('dragstart', e => { if (e.target.closest('input,textarea,select')) { e.preventDefault(); return; } node.classList.add('drag'); e.dataTransfer.setData('text/x-i', String(i)); e.dataTransfer.effectAllowed = 'move'; });
  node.addEventListener('dragend', () => node.classList.remove('drag'));
  node.addEventListener('dragover', e => { e.preventDefault(); node.classList.add('over'); });
  node.addEventListener('dragleave', () => node.classList.remove('over'));
  node.addEventListener('drop', e => { e.preventDefault(); node.classList.remove('over'); const from = +e.dataTransfer.getData('text/x-i'); if (!isNaN(from) && from !== i) done(from, i); });
}

/* uploads survive a reload: IndexedDB */
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('ulfur-studio', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbPut(k, v) { const db = await idb(); return new Promise(r => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(v, k); t.oncomplete = r; }); }
async function idbDel(k) { const db = await idb(); return new Promise(r => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').delete(k); t.oncomplete = r; }); }
async function idbClear() { const db = await idb(); return new Promise(r => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').clear(); t.oncomplete = r; }); }
async function restorePending() {
  try {
    const db = await idb();
    const all = await new Promise(r => { const out = []; const t = db.transaction('files'); const c = t.objectStore('files').openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else r(out); }; });
    for (const [k, v] of all) PENDING.set(k, { blob: v.blob, url: URL.createObjectURL(v.blob), b64: await blobB64(v.blob), kind: v.kind });
  } catch (e) { console.warn(e); }
}

boot();

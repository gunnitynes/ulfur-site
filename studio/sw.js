/* The studio's preview. Only looks after /studio/preview/ — the real site never
   meets it. That address shows the whole site as it would be with the draft in
   it: a file you have changed or added comes from this browser (IndexedDB,
   written by studio.js), everything else from the published site. */
const SCOPE = new URL('preview/', self.location).pathname;          // …/studio/preview/
const ROOT = new URL('../', self.location).pathname;                // …/
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', txt: 'text/plain', glsl: 'text/plain', md: 'text/plain', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm' };
const type = p => TYPES[p.split('.').pop().toLowerCase()] || '';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const open = () => new Promise((res, rej) => { const r = indexedDB.open('ulfur-studio', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function draft(path) {
  let db;
  try { db = await open(); return await new Promise((res, rej) => { const q = db.transaction('files').objectStore('files').get(path); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  catch { return null; } finally { db?.close(); }
}

/* errors in the site's own files are told to the studio, which shows them */
const WATCH = `<script>(function(){if(parent===window)return;var t=function(m,w){parent.postMessage({type:'js-error',where:w||'site files',msg:m},location.origin)};
addEventListener('error',function(e){if(/ResizeObserver loop/.test(e.message))return;if(e.message)t(e.message+(e.filename?' ('+e.filename.split('/').pop().split('?')[0]+':'+e.lineno+')':''));else if(e.target&&e.target.tagName==='SCRIPT')t('could not load '+(e.target.getAttribute('src')||'a script'))},true);
addEventListener('unhandledrejection',function(e){t(String(e.reason&&e.reason.message||e.reason))});})()</script>`;

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || e.request.method !== 'GET') return;
  const rel = u.pathname.startsWith(SCOPE) ? u.pathname.slice(SCOPE.length) : u.pathname.startsWith(ROOT) ? u.pathname.slice(ROOT.length) : null;
  if (rel === null || rel.startsWith('studio/')) return;
  e.respondWith(serve(decodeURIComponent(rel) || 'index.html', e.request));
});

async function serve(path, req) {
  const d = await draft(path), html = /\.html$/.test(path);
  if (d?.gone) return new Response('removed in the draft', { status: 404 });
  if (d?.blob) {
    const head = { 'Content-Type': type(path) || d.blob.type || 'application/octet-stream', 'Cache-Control': 'no-store' };
    if (html) return new Response(watch(await d.blob.text()), { headers: head });
    // sound and film ask for parts of a file
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
    if (m) {
      const a = +m[1], z = Math.min(d.blob.size - 1, m[2] ? +m[2] : d.blob.size - 1);
      return new Response(d.blob.slice(a, z + 1), { status: 206, headers: { ...head, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${z}/${d.blob.size}`, 'Content-Length': String(z - a + 1) } });
    }
    return new Response(d.blob, { headers: head });
  }
  const range = req.headers.get('range');
  const r = await fetch(ROOT + path, { cache: 'no-cache', ...(range ? { headers: { range } } : {}) });
  if (html && r.ok) return new Response(watch(await r.text()), { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' } });
  // a fresh answer, so the file's own address stays the preview's (modules find each other by it)
  const H = new Headers(r.headers); H.delete('content-encoding'); if (r.headers.get('content-encoding')) H.delete('content-length');
  return new Response(r.body, { status: r.status, headers: H });
}
const watch = t => /<head[^>]*>/i.test(t) ? t.replace(/<head[^>]*>/i, m => m + WATCH) : WATCH + t;

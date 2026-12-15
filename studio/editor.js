/* A small code editor with nothing to install: line numbers, colours, Tab and
   ⇧Tab, the indent kept on a new line, ⌘/ to comment, ⌘F to find and replace,
   ⌘↵ to run. The text itself is an ordinary textarea, so undo, dictation and
   spell-free typing all behave as they do everywhere else. */
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const KW = 'const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|null|undefined|true|false|void|uniform|vec2|vec3|vec4|float|int|mat2|mat3|mat4';
const RULES = {
  js: new RegExp(`(\\/\\*[\\s\\S]*?(?:\\*\\/|$)|\\/\\/[^\\n]*)|('(?:\\\\.|[^'\\\\\\n])*'|"(?:\\\\.|[^"\\\\\\n])*"|\`(?:\\\\.|[^\`\\\\])*\`)|\\b(${KW})\\b|\\b(\\d[\\w.]*)|([\\w$]+)(?=\\()`, 'g'),
  css: /(\/\*[\s\S]*?(?:\*\/|$))|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(@[\w-]+|!important)|(#[\da-fA-F]{3,8}\b|-?\b\d*\.?\d+(?:%|[a-z]+)?\b)|([\w-]+)(?=\s*:[^{}]*[;}\n])/g,
  html: /(<!--[\s\S]*?(?:-->|$))|("[^"]*"|'[^']*')|(<\/?[\w-]+|\/?>)|(&[\w#]+;)|([\w-]+)(?==)/g,
};
const CLS = ['c', 's', 'k', 'n', 'f'];
export function paint(text, lang) {
  const re = RULES[lang]; if (!re || text.length > 400000) return esc(text);
  let out = '', at = 0; re.lastIndex = 0;
  for (const m of text.matchAll(re)) { const g = m.slice(1).findIndex(x => x !== undefined); out += esc(text.slice(at, m.index)) + `<i class="${CLS[g]}">${esc(m[0])}</i>`; at = m.index + m[0].length; }
  return out + esc(text.slice(at));
}
export const langOf = p => ({ js: 'js', mjs: 'js', json: 'js', glsl: 'js', css: 'css', html: 'html', svg: 'html', xml: 'html' }[p.split('.').pop().toLowerCase()] || '');

export function codeEditor({ value = '', lang = '', height = '', placeholder = '', onInput, onRun }) {
  const box = document.createElement('div'); box.className = 'ced';
  box.innerHTML = '<div class="cfind" hidden><input type="text" placeholder="find" aria-label="Find"><input type="text" placeholder="replace with" aria-label="Replace with"><span></span><button type="button">next</button><button type="button">replace</button><button type="button">all</button><button type="button" aria-label="Close">✕</button></div><div class="cscroll"><pre class="cgut" aria-hidden="true"></pre><div class="cbody"><pre class="cpaint" aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea></div></div>';
  const ta = box.querySelector('textarea'), pre = box.querySelector('.cpaint'), gut = box.querySelector('.cgut'), sc = box.querySelector('.cscroll');
  const bar = box.querySelector('.cfind'), [q, w] = bar.querySelectorAll('input'), count = bar.querySelector('span'), [bn, b1, ba, bx] = bar.querySelectorAll('button');
  if (height) sc.style.height = height;
  ta.value = value; ta.placeholder = placeholder;
  let lines = 0, raf = 0;
  const draw = () => {
    raf = 0; pre.innerHTML = paint(ta.value, lang) + '\n ';
    const n = ta.value.split('\n').length; if (n !== lines) { lines = n; gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); }
  };
  const fire = () => { raf ||= requestAnimationFrame(draw); onInput?.(ta.value); };
  // through the browser's own editing, so ⌘Z undoes it
  const type = t => { if (!document.execCommand('insertText', false, t)) { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); fire(); } };
  const block = f => {   // change the whole lines that are selected
    const v = ta.value, a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1; let z = v.indexOf('\n', Math.max(a, ta.selectionEnd - (ta.selectionEnd > ta.selectionStart ? 1 : 0))); if (z < 0) z = v.length;
    const t = f(v.slice(a, z).split('\n')).join('\n'); ta.setSelectionRange(a, z); type(t); ta.setSelectionRange(a, a + t.length);
  };
  ta.addEventListener('input', fire);
  ta.addEventListener('keydown', e => {
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === 'Tab') { e.preventDefault(); if (e.shiftKey) block(L => L.map(l => l.replace(/^ {1,2}|^\t/, ''))); else if (ta.value.slice(ta.selectionStart, ta.selectionEnd).includes('\n')) block(L => L.map(l => l && '  ' + l)); else type('  '); }
    else if (cmd && e.key === 'Enter') { e.preventDefault(); onRun?.(ta.value); }
    else if (e.key === 'Enter' && !e.shiftKey) { const a = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, l = ta.value.slice(a, ta.selectionStart); const ind = /^\s*/.exec(l)[0] + (/[{([]\s*$/.test(l) ? '  ' : ''); if (ind) { e.preventDefault(); type('\n' + ind); } }
    else if (cmd && e.key === '/') { e.preventDefault(); const [o, c] = lang === 'css' ? ['/* ', ' */'] : lang === 'html' ? ['<!-- ', ' -->'] : ['// ', '']; block(L => L.every(l => !l.trim() || l.trim().startsWith(o.trim())) ? L.map(l => l.replace(o, '').replace(c && l.endsWith(c) ? c : '\u0000', '')) : L.map(l => l.trim() ? l.replace(/^\s*/, m => m + o) + c : l)); }
    else if (cmd && e.key.toLowerCase() === 'f') { e.preventDefault(); bar.hidden = false; const s = ta.value.slice(ta.selectionStart, ta.selectionEnd); if (s && !s.includes('\n')) q.value = s; q.focus(); q.select(); tally(); }
  });
  const tally = () => { count.textContent = q.value ? ta.value.toLowerCase().split(q.value.toLowerCase()).length - 1 : ''; };
  const show = (a, z) => { ta.focus({ preventScroll: true }); ta.setSelectionRange(a, z); const ln = ta.value.slice(0, a).split('\n').length; sc.scrollTop = Math.max(0, ln * 18.6 - sc.clientHeight / 2); };
  const next = () => { if (!q.value) return false; const v = ta.value.toLowerCase(), s = q.value.toLowerCase(); let i = v.indexOf(s, ta.selectionEnd); if (i < 0) i = v.indexOf(s); if (i < 0) return false; show(i, i + s.length); return true; };
  q.oninput = tally;
  q.onkeydown = w.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); next() && e.target.focus(); } if (e.key === 'Escape') { bar.hidden = true; ta.focus(); } e.stopPropagation(); };
  bn.onclick = next;
  b1.onclick = () => { if (ta.value.slice(ta.selectionStart, ta.selectionEnd).toLowerCase() === q.value.toLowerCase() && q.value) { ta.focus(); type(w.value); } next(); tally(); };
  ba.onclick = () => { if (!q.value) return; const t = ta.value.replace(new RegExp(q.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), () => w.value); if (t !== ta.value) { ta.focus(); ta.select(); type(t); } tally(); };
  bx.onclick = () => { bar.hidden = true; ta.focus(); };
  draw();
  return { node: box, ta, get value() { return ta.value; }, set(v) { ta.value = v; draw(); }, insert(t) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); type(t); sc.scrollTop = sc.scrollHeight; }, line(n) { const L = ta.value.split('\n'); const a = L.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0); show(a, a + (L[n - 1] || '').length); } };
}

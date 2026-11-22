/**
 * Runs only inside the Website Editor's preview iframe. Hover outlines, click-to-select, double-click inline text
 * editing, the page outline (element tree) and navigation are exchanged with the editor through same-origin
 * postMessage. Selection is based on the stable ids put on elements by ContentEffects (data-cms-key / data-cms-img /
 * data-cms-section), never on CSS selectors or text matching.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { defaultOf } from './markers';

const ORIGIN = window.location.origin;
const post = (msg) => window.parent.postMessage({ source: 'aop-preview', ...msg }, ORIGIN);
const PICK = '[data-cms-key],[data-cms-img],[data-cms-attr-key]';
const TOKENS = ['--c-page', '--c-surface', '--c-surface-alt', '--c-tint', '--c-sand', '--c-header', '--c-footer', '--c-text', '--c-muted', '--c-faint',
  '--c-on-dark', '--c-on-dark-muted', '--c-primary', '--c-primary-2', '--c-accent', '--c-cta-text', '--c-nav-active', '--c-line', '--c-line-strong',
  '--c-input-border', '--c-danger', '--c-success', '--c-summary', '--c-hero-bg', '--c-hero-text', '--c-checkout-btn', '--c-checkout-btn-text',
  '--c-banner-bg', '--c-banner-title', '--c-banner-text', '--c-card-image', '--font', '--font-serif', '--radius'];

const OVERLAY_CSS = `
.aop-ov{position:fixed;pointer-events:none;z-index:2147483646;box-sizing:border-box;transition:all .08s ease-out}
.aop-ov-hover{outline:1.5px dashed #6e56cf;outline-offset:2px;background:rgba(110,86,207,.05)}
.aop-ov-sel{outline:2px solid #6e56cf;outline-offset:2px;box-shadow:0 0 0 6px rgba(110,86,207,.14)}
.aop-ov-sec{outline:2px solid #e5484d;outline-offset:-2px}
.aop-ov-tag{position:absolute;left:-2px;top:-26px;height:20px;padding:0 8px;border-radius:4px;background:#6e56cf;color:#fff;font:600 11px/20px system-ui,sans-serif;white-space:nowrap}
.aop-ov-sec .aop-ov-tag{background:#e5484d}
.aop-inline{position:fixed;z-index:2147483647;margin:0;padding:2px 4px;border:2px solid #6e56cf;border-radius:4px;background:rgba(255,255,255,.97);color:#111;resize:none;outline:none;box-shadow:0 12px 40px rgba(0,0,0,.25);overflow:hidden}
html.aop-select *{cursor:default}
html.aop-select [data-cms-key],html.aop-select [data-cms-img]{cursor:pointer}
`;

function describe(el, kind, id) {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const btn = el.matches('a,button') ? el : null;
  return {
    kind, id, tag: el.tagName.toLowerCase(), isButton: !!btn, href: btn && btn.getAttribute('href'),
    text: kind === 'text' ? el.textContent.trim().slice(0, 500) : null, default: kind === 'text' ? defaultOf(id) : undefined,
    src: kind === 'image' ? el.getAttribute('data-cms-orig') : undefined, currentSrc: kind === 'image' ? el.currentSrc || el.src : undefined,
    alt: kind === 'image' ? el.getAttribute('alt') : undefined,
    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    computed: {
      color: cs.color, fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, textAlign: cs.textAlign, lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing, backgroundColor: cs.backgroundColor, borderColor: cs.borderColor, borderRadius: cs.borderRadius,
      objectFit: cs.objectFit, objectPosition: cs.objectPosition, padding: cs.padding, margin: cs.margin, boxShadow: cs.boxShadow,
      width: cs.width, height: cs.height, backgroundImage: cs.backgroundImage,
    },
  };
}

function targetAt(x, y, sectionMode) {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest('.aop-ov, .aop-inline')) continue;
    if (sectionMode) { const s = el.closest('[data-cms-section]'); if (s) return s; continue; }
    const m = el.closest(PICK);
    if (m) return m;
  }
  return null;
}
const kindOf = (el) => (el.hasAttribute('data-cms-section') && !el.hasAttribute('data-cms-key') && !el.hasAttribute('data-cms-img') ? 'section'
  : el.hasAttribute('data-cms-img') ? 'image' : 'text');
const idOf = (el, kind) => (kind === 'section' ? el.getAttribute('data-cms-section') : kind === 'image' ? el.getAttribute('data-cms-img') : (el.getAttribute('data-cms-key') || el.getAttribute('data-cms-attr-key')));
/** Visible box (display:contents wrappers measure their children). */
function rectOf(el) {
  if (getComputedStyle(el).display !== 'contents') return el.getBoundingClientRect();
  const rs = [...el.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width || r.height);
  if (!rs.length) return new DOMRect(0, 0, 0, 0);
  const x = Math.min(...rs.map((r) => r.left)); const y = Math.min(...rs.map((r) => r.top));
  return new DOMRect(x, y, Math.max(...rs.map((r) => r.right)) - x, Math.max(...rs.map((r) => r.bottom)) - y);
}

export default function EditorBridge() {
  const location = useLocation();
  const navigate = useNavigate();
  const st = useRef({ mode: 'select', hover: null, sel: null, inline: null });

  useEffect(() => { post({ type: 'location', path: location.pathname + location.search }); }, [location.pathname, location.search]);

  useEffect(() => {
    const style = document.createElement('style'); style.textContent = OVERLAY_CSS; document.head.appendChild(style);
    const mk = (cls) => { const d = document.createElement('div'); d.className = `aop-ov ${cls}`; d.style.display = 'none'; const t = document.createElement('span'); t.className = 'aop-ov-tag'; d.appendChild(t); document.body.appendChild(d); return d; };
    const hoverBox = mk('aop-ov-hover'); const selBox = mk('aop-ov-sel');
    const s = st.current;
    document.documentElement.classList.add('aop-select');

    const place = (box, el, label) => {
      if (!el || !el.isConnected) { box.style.display = 'none'; return; }
      const r = rectOf(el);
      if (!r.width && !r.height) { box.style.display = 'none'; return; }
      Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      box.firstChild.textContent = label; box.firstChild.style.top = r.top < 28 ? `${r.height + 6}px` : '-26px';
    };
    const label = (el) => { const k = kindOf(el); return `${k === 'image' ? 'Պատկեր' : k === 'section' ? 'Բաժին' : el.matches('a,button') ? 'Կոճակ' : 'Տեքստ'} · ${idOf(el, k)}`; };
    let raf = 0;
    const loop = () => { place(selBox, s.sel, s.sel ? label(s.sel) : ''); selBox.classList.toggle('aop-ov-sec', !!s.sel && kindOf(s.sel) === 'section'); if (s.inline) positionInline(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);

    const select = (el, { scroll = false } = {}) => {
      s.sel = el;
      if (!el) { post({ type: 'select', sel: null }); return; }
      if (scroll) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const kind = kindOf(el);
      const info = describe(getComputedStyle(el).display === 'contents' && el.firstElementChild ? el.firstElementChild : el, kind, idOf(el, kind));
      const sec = el.closest('[data-cms-section]');
      post({ type: 'select', sel: { ...info, section: sec ? sec.getAttribute('data-cms-section') : null } });
    };

    const onMove = (e) => {
      if (s.mode !== 'select' || s.inline) return;
      const el = targetAt(e.clientX, e.clientY, e.altKey);
      s.hover = el; place(hoverBox, el && el !== s.sel ? el : null, el ? label(el) : '');
    };
    const onLeave = () => { s.hover = null; hoverBox.style.display = 'none'; };
    const onClick = (e) => {
      if (s.mode !== 'select') return;
      if (e.target.closest && e.target.closest('.aop-inline')) return;
      e.preventDefault(); e.stopPropagation();
      const el = targetAt(e.clientX, e.clientY, e.altKey);
      select(el);
    };
    const block = (e) => { if (s.mode === 'select' && !(e.target.closest && e.target.closest('.aop-inline'))) { e.preventDefault(); e.stopPropagation(); } };

    /* ---- inline text editing (double-click) ---- */
    let inlineEl = null;
    function positionInline() {
      if (!inlineEl || !s.inline) return;
      const r = s.inline.el.getBoundingClientRect();
      Object.assign(inlineEl.style, { left: `${r.left - 6}px`, top: `${r.top - 4}px`, width: `${Math.max(r.width + 12, 160)}px`, minHeight: `${r.height + 8}px` });
    }
    const closeInline = (commit) => {
      if (!s.inline || !inlineEl) return;
      const cur = s.inline; const box = inlineEl;
      s.inline = null; inlineEl = null; // cleared first: removing the box fires "blur", which must not commit twice
      post({ type: 'inline-edit', key: cur.key, value: commit ? box.value : cur.original, done: true });
      box.remove();
    };
    const onDbl = (e) => {
      if (s.mode !== 'select') return;
      const el = targetAt(e.clientX, e.clientY, false);
      if (!el || kindOf(el) !== 'text' || !el.hasAttribute('data-cms-key')) return;
      e.preventDefault(); e.stopPropagation();
      const key = el.getAttribute('data-cms-key');
      select(el);
      const cs = getComputedStyle(el);
      inlineEl = document.createElement('textarea'); inlineEl.className = 'aop-inline'; inlineEl.setAttribute('aria-label', `Edit ${key}`);
      inlineEl.value = el.textContent; inlineEl.dataset.key = key;
      Object.assign(inlineEl.style, { font: cs.font, letterSpacing: cs.letterSpacing, textAlign: cs.textAlign, lineHeight: cs.lineHeight, textTransform: cs.textTransform });
      document.body.appendChild(inlineEl);
      s.inline = { el, key, original: el.textContent };
      positionInline();
      const grow = () => { inlineEl.style.height = 'auto'; inlineEl.style.height = `${inlineEl.scrollHeight}px`; };
      inlineEl.addEventListener('input', () => { grow(); post({ type: 'inline-edit', key, value: inlineEl.value }); });
      inlineEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); closeInline(false); }
        else if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); closeInline(true); }
      });
      inlineEl.addEventListener('blur', () => closeInline(true));
      grow(); inlineEl.focus(); inlineEl.select();
    };

    /* ---- outline (element tree) ---- */
    let outlineTimer = 0;
    const outline = () => {
      clearTimeout(outlineTimer);
      outlineTimer = setTimeout(() => {
        const items = []; const seen = new Set();
        for (const el of document.querySelectorAll('[data-cms-section],[data-cms-key],[data-cms-img]')) {
          if (el.closest('.aop-ov')) continue;
          const kind = kindOf(el); const id = idOf(el, kind);
          const sec = kind === 'section' ? el.parentElement && el.parentElement.closest('[data-cms-section]') : el.closest('[data-cms-section]');
          const uid = `${kind}:${id}`;
          if (seen.has(uid)) continue; seen.add(uid);
          items.push({ kind, id, section: sec ? sec.getAttribute('data-cms-section') : null, tag: el.tagName.toLowerCase(), isButton: el.matches('a,button'),
            text: kind === 'text' ? el.textContent.trim().slice(0, 80) : null, src: kind === 'image' ? (el.currentSrc || el.getAttribute('src')) : null });
        }
        post({ type: 'outline', path: window.location.pathname, items });
      }, 250);
    };
    const mo = new MutationObserver(outline); mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    outline();

    /* ---- messages from the editor ---- */
    const onMsg = (e) => {
      if (e.origin !== ORIGIN || !e.data || e.data.source !== 'aop-editor') return;
      const m = e.data;
      if (m.type === 'mode') { s.mode = m.mode; document.documentElement.classList.toggle('aop-select', m.mode === 'select'); hoverBox.style.display = 'none'; if (m.mode !== 'select') closeInline(true); }
      if (m.type === 'navigate') navigate(m.path);
      if (m.type === 'select-id') {
        const q = m.kind === 'section' ? `[data-cms-section="${CSS.escape(m.id)}"]` : m.kind === 'image' ? `[data-cms-img="${CSS.escape(m.id)}"]` : `[data-cms-key="${CSS.escape(m.id)}"],[data-cms-attr-key="${CSS.escape(m.id)}"]`;
        const el = document.querySelector(q);
        if (el) select(el, { scroll: true }); else post({ type: 'select-missing', id: m.id });
      }
      if (m.type === 'select-parent' && s.sel) { const p = (s.sel.parentElement || s.sel).closest('[data-cms-section]'); if (p) select(p); }
      if (m.type === 'deselect') select(null);
      if (m.type === 'tokens') {
        const cs = getComputedStyle(document.documentElement);
        post({ type: 'tokens', values: Object.fromEntries(TOKENS.map((t) => [t, cs.getPropertyValue(t).trim()])) });
      }
      if (m.type === 'reselect' && s.sel) select(s.sel);
    };
    window.addEventListener('message', onMsg);
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseleave', onLeave, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('dblclick', onDbl, true);
    /* Focus often sits inside the preview after a click: forward the editor shortcuts to the parent window. */
    const onKey = (e) => {
      if (s.inline || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
      const mod = e.metaKey || e.ctrlKey; const k = (e.key || '').toLowerCase();
      if ((mod && (k === 'z' || k === 'y' || k === 's')) || (k === 'escape' && s.mode === 'select')) {
        e.preventDefault(); post({ type: 'key', key: k, shift: e.shiftKey, mod });
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('submit', block, true);
    document.addEventListener('auxclick', block, true);
    post({ type: 'bridge-ready' });
    return () => {
      cancelAnimationFrame(raf); mo.disconnect(); clearTimeout(outlineTimer);
      window.removeEventListener('message', onMsg);
      document.removeEventListener('mousemove', onMove, true); document.removeEventListener('mouseleave', onLeave, true);
      document.removeEventListener('click', onClick, true); document.removeEventListener('dblclick', onDbl, true); document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('submit', block, true); document.removeEventListener('auxclick', block, true);
      hoverBox.remove(); selBox.remove(); style.remove();
    };
  }, [navigate]);
  return null;
}

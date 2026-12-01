/**
 * «Կայքի խմբագրիչ» — visual Website Editor.
 *
 *   ┌──────────── top bar: page · language · Regular/Christmas · device · mode · undo/redo · status · history · publish ───────────┐
 *   │ left: Pages / Layers / All texts │        centre: live preview (same-origin iframe)          │ right: Properties / Design │
 *   └──────────────────────────────────┴──────────────────────────────────────────────────────────┴────────────────────────────┘
 *
 * The preview is the real website rendered with the *draft* document (sent over postMessage, origin-checked).
 * Elements are addressed by stable identifiers emitted by the site itself (content keys, asset ids, section ids),
 * never by DOM selectors or text matching. Every change is saved to the server draft; visitors only see a draft
 * after "Publish", which creates an immutable revision.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../../../store/ThemeContext';
import { adminApi } from '../../../services/endpoints';
import { useDraft, ops } from './useDraft';
import { PAGES, LOCALES, DICTS, TEXT_KEYS, TOKEN_GROUPS, TOKEN_DEFAULTS, FONT_TOKENS, FONTS } from './catalog';
import { ColorField, TextField, SizeField, SelectField, Segmented, Group, Field, Reset } from './controls';
import { MediaPicker } from './MediaLibrary';
import MediaLibrary from './MediaLibrary';
import s from './editor.module.css';

const ORIGIN = typeof window !== 'undefined' ? window.location.origin : '';
const DEVICES = { desktop: [1440, '🖥', 'Համակարգիչ (1440px)'], tablet: [820, '▭', 'Պլանշետ (820px)'], mobile: [390, '▯', 'Հեռախոս (390px)'] };
const THEME_LABEL = { regular: 'Սովորական', christmas: 'Ամանորյա' };
const PREFIXED = ['hy', 'ru'];
const fullPath = (locale, page) => (PREFIXED.includes(locale) ? (page === '/' ? `/${locale}` : `/${locale}${page}`) : page);
const splitPath = (p) => {
  const path = (p || '/').split('?')[0];
  const m = /^\/(hy|ru)(?=\/|$)/.exec(path);
  if (m) return { locale: m[1], page: path.slice(3) || '/' };
  return { locale: 'en', page: path || '/' };
};
const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
const FONT_WEIGHTS = [['300', '300 Light'], ['400', '400 Regular'], ['500', '500 Medium'], ['600', '600 Semibold'], ['700', '700 Bold']];
const ALIGN = [['left', 'Ձախ'], ['center', 'Կենտրոն'], ['right', 'Աջ'], ['justify', 'Լայնացված']];
const TRANSFORM = [['none', 'Առանց'], ['uppercase', 'ՄԵԾԱՏԱՌ'], ['lowercase', 'փոքրատառ'], ['capitalize', 'Առաջին մեծատառ']];
const FIT = [['cover', 'Cover — լրացնել'], ['contain', 'Contain — ամբողջական'], ['fill', 'Fill — ձգել'], ['none', 'None']];
const BORDER = [['none', 'Առանց'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']];
const SHADOWS = [['none', 'Առանց'], ['0 2px 8px rgba(0,0,0,.08)', 'Թեթև'], ['0 8px 24px rgba(0,0,0,.12)', 'Միջին'], ['0 18px 48px rgba(0,0,0,.18)', 'Ուժեղ']];

/** Plain-text default for a built-in text key in a locale/scope (CMS content defaults are only known in the preview). */
function dictDefault(locale, key, scope) {
  const d = DICTS[locale] || {};
  if (scope === 'christmas' && d[`${key}@christmas`]) return d[`${key}@christmas`];
  if (d[key] != null) return d[key];
  return locale !== 'en' && DICTS.en[key] != null ? DICTS.en[key] : null; // the storefront's t() falls back to English
}
const hasThemeVariant = (key) => LOCALES.some(([l]) => !!DICTS[l][`${key}@christmas`]);

export default function SiteEditor() {
  const draft = useDraft();
  const { liveTheme } = useTheme();
  const [page, setPage] = useState('/');
  const [locale, setLocale] = useState('hy');
  const [theme, setTheme] = useState(liveTheme === 'christmas' ? 'christmas' : 'regular');
  const [device, setDevice] = useState('desktop');
  const [mode, setMode] = useState('select');
  const [leftTab, setLeftTab] = useState('pages');
  const [rightTab, setRightTab] = useState('props');
  const [sel, setSel] = useState(null);
  const [outline, setOutline] = useState([]);
  const [computed, setComputed] = useState({});
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState(null);
  const [modal, setModal] = useState(null); // 'publish' | 'history' | 'discard'
  const [picker, setPicker] = useState(null); // callback receiving a media row
  const [textScope, setTextScope] = useState('all');
  const [styleScope, setStyleScope] = useState('theme'); // 'theme' | 'all'
  const [initialSrc] = useState(() => `${fullPath('hy', '/')}?__editor=1`);
  const frame = useRef(null);
  const frameLoc = useRef('/hy');
  const R = useRef({}); R.current = { draft, locale, theme, mode, textScope, sel };

  const post = useCallback((msg) => {
    const w = frame.current && frame.current.contentWindow;
    if (w) w.postMessage({ source: 'aop-editor', ...msg }, ORIGIN);
  }, []);
  const notify = useCallback((text, tone = 'ok') => { setToast({ text, tone, id: Date.now() }); }, []);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  const sc = styleScope === 'all' ? 'all' : theme; // scope used for styles / images

  /* ---------- text writes (inline + panel) ---------- */
  const scopeFor = useCallback((key) => {
    const { textScope: ts, theme: th, sel: cur } = R.current;
    if (cur && cur.kind === 'text' && cur.id === key) return ts === 'theme' ? th : ts;
    return hasThemeVariant(key) ? th : 'all';
  }, []);
  const writeText = useCallback((loc, key, value, scope) => {
    draft.change((d) => ops.setText(d, loc, scope || scopeFor(key), key, value), `text:${loc}:${key}`);
  }, [draft, scopeFor]);

  /* ---------- messages from the preview ---------- */
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== ORIGIN || !e.data || e.data.source !== 'aop-preview' || !frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data; const cur = R.current;
      switch (m.type) {
        case 'ready':
          setReady(true);
          post({ type: 'theme', theme: cur.theme });
          post({ type: 'doc', doc: cur.draft.doc });
          break;
        case 'bridge-ready':
          post({ type: 'mode', mode: cur.mode });
          setTimeout(() => post({ type: 'tokens' }), 150);
          break;
        case 'location': {
          frameLoc.current = m.path.split('?')[0];
          const p = splitPath(m.path);
          setPage(p.page); setLocale(p.locale); setSel(null);
          setTimeout(() => post({ type: 'tokens' }), 300);
          break;
        }
        case 'select': {
          const prev = cur.sel;
          setSel(m.sel || null);
          // A fresh user selection opens Properties; re-measuring the same element (reselect) keeps the current tab.
          if (m.sel && !(prev && prev.kind === m.sel.kind && prev.id === m.sel.id)) setRightTab('props');
          break;
        }
        case 'inline-edit':
          if (m.key) {
            const def = cur.sel && cur.sel.id === m.key ? cur.sel.default : undefined;
            const v = def != null && m.value === def ? null : m.value;
            writeText(cur.locale, m.key, v);
          }
          break;
        case 'outline': setOutline(m.items || []); break;
        case 'tokens': setComputed(m.values || {}); break;
        case 'key':
          if (m.key === 's') cur.draft.save();
          else if (m.key === 'z') { if (m.shift) cur.draft.redo(); else cur.draft.undo(); }
          else if (m.key === 'y') cur.draft.redo();
          else if (m.key === 'escape') { setSel(null); post({ type: 'deselect' }); }
          break;
        case 'select-missing': break;
        default:
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [post, writeText]);

  /* ---------- state → preview ---------- */
  useEffect(() => { if (ready) post({ type: 'doc', doc: draft.doc }); }, [ready, draft.doc, post]);
  useEffect(() => { if (ready) { post({ type: 'theme', theme }); const t = setTimeout(() => { post({ type: 'tokens' }); post({ type: 'reselect' }); }, 200); return () => clearTimeout(t); } return undefined; }, [ready, theme, post]);
  useEffect(() => { if (ready) post({ type: 'mode', mode }); }, [ready, mode, post]);
  useEffect(() => { if (ready) setTimeout(() => post({ type: 'reselect' }), 60); }, [ready, draft.doc, device, post]);
  const go = useCallback((loc, pg) => {
    const target = fullPath(loc, pg);
    setLocale(loc); setPage(pg); setSel(null);
    if (target !== frameLoc.current) post({ type: 'navigate', path: target });
  }, [post]);

  /* Default text scope follows the selected element. */
  useEffect(() => {
    if (sel && sel.kind === 'text') {
      const d = draft.doc.text;
      const inTheme = d[`${locale}|${theme}|${sel.id}`] != null;
      setTextScope(inTheme || hasThemeVariant(sel.id) ? 'theme' : 'all');
    }
  }, [sel && sel.id, sel && sel.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); draft.save(); return; }
      if (isTyping(document.activeElement)) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) draft.redo(); else draft.undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); draft.redo(); }
      else if (e.key === 'Escape') { setSel(null); post({ type: 'deselect' }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft, post]);

  /* ---------- canvas sizing ---------- */
  const canvasRef = useRef(null);
  const [box, setBox] = useState({ w: 1000, h: 700 });
  useEffect(() => {
    const el = canvasRef.current; if (!el) return undefined;
    const ro = new ResizeObserver(([en]) => setBox({ w: en.contentRect.width, h: en.contentRect.height }));
    ro.observe(el); return () => ro.disconnect();
  }, [draft.loading]);
  const devW = DEVICES[device][0];
  const scale = Math.min(1, (box.w - 40) / devW);
  const frameH = Math.max(400, (box.h - 40) / scale);

  const counts = useMemo(() => ({
    text: Object.keys(draft.doc.text).length, images: Object.keys(draft.doc.images).length, styles: Object.keys(draft.doc.styles).length,
    tokens: Object.values(draft.doc.tokens).reduce((n, t) => n + Object.keys(t || {}).length, 0),
  }), [draft.doc]);
  const unpublished = draft.saveState !== 'saved' || (draft.meta && draft.meta.dirty);

  if (draft.loading && !draft.meta) return <div className={s.loading}>Խմբագրիչը բեռնվում է…</div>;
  if (draft.error && !draft.meta) {
    return (
      <div className={s.loading}>
        <div className={s.note} data-tone="error" data-testid="editor-load-error">
          {draft.error.status === 403 ? 'Դուք չունեք կայքը խմբագրելու իրավունք։' : 'Չհաջողվեց բեռնել խմբագրիչը։'}{' '}
          <button type="button" className={s.linkBtn} onClick={draft.reload}>Կրկնել</button> · <Link to="/admin">Վերադառնալ</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={s.editor} data-testid="site-editor">
      {/* ---------------- top bar ---------------- */}
      <header className={s.top}>
        <div className={s.topLeft}>
          <Link to="/admin" className={s.back} title="Վերադառնալ ադմին վահանակ" aria-label="Back to admin">←</Link>
          <div className={s.brand}><strong>Կայքի խմբագրիչ</strong><span data-testid="publish-state" data-unpublished={!!unpublished}>{unpublished ? 'Կան չհրապարակված փոփոխություններ' : 'Համընկնում է կայքի հետ'}</span></div>
        </div>
        <div className={s.topMid}>
          <select className={s.pageSelect} value={page} onChange={(e) => go(locale, e.target.value)} aria-label="Page" data-testid="page-select">
            {!PAGES.some((g) => g.items.some(([p]) => p === page)) && <option value={page}>{page}</option>}
            {PAGES.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map(([p, l]) => <option key={p} value={p}>{l}</option>)}</optgroup>)}
          </select>
          <Segmented label="Language" testid="locale-switch" value={locale} options={LOCALES} onChange={(l) => go(l, page)} />
          <Segmented label="Theme" testid="theme-switch" value={theme} options={[['regular', 'Սովորական'], ['christmas', '❄ Ամանորյա']]} onChange={setTheme} />
          <Segmented label="Device" testid="device-switch" value={device} options={Object.entries(DEVICES).map(([k, [, i, t]]) => [k, i, t])} onChange={setDevice} />
          <Segmented label="Mode" testid="mode-switch" value={mode} options={[['select', '✎ Խմբագրել', 'Սեղմեք տարրի վրա՝ ընտրելու համար'], ['interact', '☝ Դիտել', 'Կայքը աշխատում է ինչպես այցելուի համար (հղումներ, կոճակներ)']]} onChange={setMode} />
        </div>
        <div className={s.topRight}>
          <button type="button" className={s.iconBtn} onClick={draft.undo} disabled={!draft.canUndo} title="Հետարկել (Ctrl+Z)" aria-label="Undo" data-testid="undo">↶</button>
          <button type="button" className={s.iconBtn} onClick={draft.redo} disabled={!draft.canRedo} title="Կրկնել (Ctrl+Shift+Z)" aria-label="Redo" data-testid="redo">↷</button>
          <span className={s.status} data-state={draft.saveState} data-testid="save-status">
            {draft.saveState === 'saving' ? 'Պահպանվում է…' : draft.saveState === 'dirty' ? 'Չպահպանված' : draft.saveState === 'error' ? 'Սխալ' : 'Պահպանված'}
          </span>
          <button type="button" className={s.iconBtn} onClick={() => setModal('history')} data-testid="open-history" title="Հրապարակումների պատմություն" aria-label="History">🕘</button>
          <button type="button" className={s.btn} onClick={() => setModal('discard')} disabled={!unpublished} data-testid="discard">Չեղարկել</button>
          <a className={s.iconBtn} href={fullPath(locale, page)} target="_blank" rel="noreferrer" title="Բացել հրապարակված կայքը նոր պատուհանում" aria-label="Open live site">↗</a>
          <button type="button" className={s.btnPrimary} onClick={() => setModal('publish')} disabled={draft.conflict} data-testid="publish">Հրապարակել</button>
        </div>
      </header>

      {draft.conflict && (
        <div className={s.banner} data-tone="error" role="alert" data-testid="conflict">
          Սևագիրը փոփոխվել է մեկ այլ պատուհանում կամ խմբագրի կողմից։ Ձեր վերջին փոփոխությունը չի պահպանվել։
          <button type="button" className={s.btn} onClick={draft.reload}>Բեռնել թարմ տարբերակը</button>
        </div>
      )}
      {draft.saveState === 'error' && !draft.conflict && (
        <div className={s.banner} data-tone="error" role="alert" data-testid="save-error">
          Չհաջողվեց պահպանել սևագիրը{draft.saveError && draft.saveError.message ? ` (${draft.saveError.message})` : ''}։ Փոփոխությունները դեռ այստեղ են։
          <button type="button" className={s.btn} onClick={() => draft.save()}>Կրկնել</button>
        </div>
      )}

      <div className={s.body}>
        {/* ---------------- left panel ---------------- */}
        <aside className={s.left}>
          <nav className={s.tabs}>
            {[['pages', 'Էջեր'], ['layers', 'Շերտեր'], ['texts', 'Բոլոր տեքստերը']].map(([k, l]) => (
              <button key={k} type="button" data-active={leftTab === k} onClick={() => setLeftTab(k)} data-testid={`left-${k}`}>{l}</button>
            ))}
          </nav>
          <div className={s.scroll}>
            {leftTab === 'pages' && <PagesList page={page} onGo={(p) => go(locale, p)} />}
            {leftTab === 'layers' && <Layers items={outline} sel={sel} doc={draft.doc} onPick={(it) => post({ type: 'select-id', kind: it.kind, id: it.id })} />}
            {leftTab === 'texts' && <AllTexts locale={locale} doc={draft.doc} onPick={(key) => { setSel({ kind: 'text', id: key, fromList: true, default: dictDefault(locale, key, theme) }); setRightTab('props'); post({ type: 'select-id', kind: 'text', id: key }); }} />}
          </div>
        </aside>

        {/* ---------------- canvas ---------------- */}
        <main className={s.canvas} ref={canvasRef} data-device={device}>
          <div className={s.stage} style={{ width: devW * scale, height: frameH * scale }}>
            <iframe ref={frame} name="aop-editor-preview" title="Կայքի նախադիտում" src={initialSrc} data-testid="preview-frame"
              style={{ width: devW, height: frameH, transform: `scale(${scale})` }} />
          </div>
          {!ready && <div className={s.frameLoading}>Նախադիտումը բեռնվում է…</div>}
          <div className={s.canvasInfo}>{DEVICES[device][2]} · {Math.round(scale * 100)}% · {THEME_LABEL[theme]} · {locale.toUpperCase()}{mode === 'select' ? ' · Կրկնակի սեղմում՝ տեքստը տեղում խմբագրելու համար, Alt+սեղմում՝ բաժինն ընտրելու համար' : ''}</div>
        </main>

        {/* ---------------- right panel ---------------- */}
        <aside className={s.right}>
          <nav className={s.tabs}>
            {[['props', 'Հատկություններ'], ['design', 'Դիզայն և գույներ'], ['media', 'Մեդիա']].map(([k, l]) => (
              <button key={k} type="button" data-active={rightTab === k} onClick={() => setRightTab(k)} data-testid={`right-${k}`}>{l}</button>
            ))}
          </nav>
          <div className={s.scroll}>
            {rightTab === 'props' && (
              <Properties sel={sel} doc={draft.doc} locale={locale} theme={theme} change={draft.change}
                textScope={textScope} setTextScope={setTextScope} styleScope={styleScope} setStyleScope={setStyleScope} sc={sc}
                writeText={writeText} openPicker={setPicker}
                onParent={() => post({ type: 'select-parent' })} onDeselect={() => { setSel(null); post({ type: 'deselect' }); }} />
            )}
            {rightTab === 'design' && <DesignPanel doc={draft.doc} change={draft.change} theme={theme} computed={computed} />}
            {rightTab === 'media' && <MediaLibrary compact />}
          </div>
          <footer className={s.rightFoot}>
            Սևագրում՝ {counts.text} տեքստ · {counts.images} նկար · {counts.styles} ոճ · {counts.tokens} գույն
          </footer>
        </aside>
      </div>

      {toast && <div className={s.toast} data-tone={toast.tone} role="status" data-testid="toast">{toast.text}</div>}
      <MediaPicker open={!!picker} onClose={() => setPicker(null)} onPick={(m) => { if (picker) picker(m); }} />
      {modal === 'publish' && <PublishModal draft={draft} counts={counts} onClose={() => setModal(null)} onDone={(r) => { setModal(null); notify(`Հրապարակված է (տարբերակ #${r.revisionId})։ Այցելուներն արդեն տեսնում են փոփոխությունները։`); }} />}
      {modal === 'history' && <HistoryModal draft={draft} onClose={() => setModal(null)} onDone={(text) => { setModal(null); notify(text); }} />}
      {modal === 'discard' && (
        <Confirm title="Չեղարկե՞լ չհրապարակված փոփոխությունները" text="Սևագիրը կվերադառնա վերջին հրապարակված տարբերակին։ Այս քայլը հետարկել հնարավոր չէ։" danger action="Չեղարկել փոփոխությունները"
          onClose={() => setModal(null)} onConfirm={async () => { await draft.discard(); setModal(null); setSel(null); notify('Փոփոխությունները չեղարկված են։'); }} />
      )}
    </div>
  );
}

/* ====================================================================================== left panel */

function PagesList({ page, onGo }) {
  return (
    <div data-testid="pages-list">
      {PAGES.map((g) => (
        <div key={g.group} className={s.listGroup}>
          <div className={s.listTitle}>{g.group}</div>
          {g.items.map(([p, l]) => (
            <button key={p} type="button" className={s.listItem} data-active={p === page} onClick={() => onGo(p)} data-path={p}>
              <span>{l}</span><small>{p}</small>
            </button>
          ))}
        </div>
      ))}
      <p className={s.hint}>Ապրանքների էջերը խմբագրվում են «Ապրանքներ» բաժնում։ Կարող եք նաև «Փորձարկել» ռեժիմում անցնել ցանկացած էջ։</p>
    </div>
  );
}

const KIND_ICON = { text: 'T', image: '▣', section: '▤' };
function Layers({ items, sel, doc, onPick }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const m = new Map();
    const f = q.trim().toLowerCase();
    for (const it of items) {
      if (f && !(`${it.id} ${it.text || ''}`.toLowerCase().includes(f))) continue;
      const k = it.kind === 'section' ? it.id : (it.section || '—');
      if (!m.has(k)) m.set(k, { section: k, items: [] });
      if (it.kind !== 'section') m.get(k).items.push(it);
    }
    return [...m.values()];
  }, [items, q]);
  const edited = (it) => {
    if (it.kind === 'text') return Object.keys(doc.text).some((k) => k.endsWith(`|${it.id}`)) || Object.keys(doc.styles).some((k) => k.endsWith(`|text:${it.id}`));
    if (it.kind === 'image') return Object.keys(doc.images).some((k) => k.endsWith(`|${it.id}`)) || Object.keys(doc.styles).some((k) => k.endsWith(`|img:${it.id}`));
    return Object.keys(doc.styles).some((k) => k.endsWith(`|section:${it.id}`));
  };
  return (
    <div data-testid="layers">
      <input className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Որոնել էջի տարրերում" aria-label="Filter layers" />
      {!items.length && <p className={s.hint}>Էջի տարրերը բեռնվում են…</p>}
      {groups.map((g) => (
        <div key={g.section} className={s.layerGroup}>
          <button type="button" className={s.layerSection} data-active={sel && sel.kind === 'section' && sel.id === g.section} onClick={() => onPick({ kind: 'section', id: g.section })}>
            <span className={s.kind}>{KIND_ICON.section}</span>{g.section}{edited({ kind: 'section', id: g.section }) && <i className={s.dot} />}
          </button>
          {g.items.map((it) => (
            <button key={`${it.kind}:${it.id}`} type="button" className={s.layer} data-active={sel && sel.kind === it.kind && sel.id === it.id} onClick={() => onPick(it)} title={it.id} data-layer={`${it.kind}:${it.id}`}>
              <span className={s.kind}>{it.isButton ? '▭' : KIND_ICON[it.kind]}</span>
              <span className={s.layerText}>{it.kind === 'text' ? (it.text || it.id) : it.id}</span>
              {edited(it) && <i className={s.dot} />}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function AllTexts({ locale, doc, onPick }) {
  const [q, setQ] = useState(''); const [onlyEdited, setOnlyEdited] = useState(false);
  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    const editedKeys = new Set(Object.keys(doc.text).map((k) => k.split('|').slice(2).join('|')));
    const keys = onlyEdited ? [...new Set([...editedKeys])].sort() : TEXT_KEYS;
    const out = [];
    for (const k of keys) {
      const v = Object.entries(doc.text).find(([dk]) => dk.startsWith(`${locale}|`) && dk.endsWith(`|${k}`));
      const shown = v ? v[1] : (DICTS[locale][k] ?? DICTS.en[k] ?? '');
      if (f && !k.toLowerCase().includes(f) && !String(shown).toLowerCase().includes(f) && !String(DICTS.en[k] || '').toLowerCase().includes(f)) continue;
      out.push([k, shown, editedKeys.has(k)]);
      if (out.length >= 300) break;
    }
    return out;
  }, [q, onlyEdited, doc.text, locale]);
  return (
    <div data-testid="all-texts">
      <input className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Որոնել տեքստ կամ բանալի" aria-label="Search texts" data-testid="texts-search" />
      <label className={s.check}><input type="checkbox" checked={onlyEdited} onChange={(e) => setOnlyEdited(e.target.checked)} /> Միայն փոփոխվածները</label>
      {list.map(([k, v, ed]) => (
        <button key={k} type="button" className={s.textItem} onClick={() => onPick(k)} data-key={k}>
          <small>{k}{ed && <i className={s.dot} />}</small><span>{String(v).slice(0, 90) || '—'}</span>
        </button>
      ))}
      {list.length >= 300 && <p className={s.hint}>Ցուցադրված են առաջին 300 արդյունքները։ Ճշգրտեք որոնումը։</p>}
    </div>
  );
}

/* ====================================================================================== properties */

function ScopeSwitch({ value, onChange, theme, testid, label = 'Կիրառել' }) {
  return (
    <Field label={label}>
      <Segmented testid={testid} value={value} onChange={onChange}
        options={[['theme', `Միայն ${THEME_LABEL[theme]}`], ['all', 'Երկու ռեժիմում']]} />
    </Field>
  );
}

function Properties(props) {
  const { sel, onDeselect, onParent } = props;
  if (!sel) {
    return (
      <div className={s.empty} data-testid="props-empty">
        <div className={s.emptyIcon}>✎</div>
        <strong>Ընտրեք տարր</strong>
        <p>Սեղմեք նախադիտման ցանկացած տեքստի, կոճակի կամ նկարի վրա։ Alt+սեղմումով ընտրվում է ամբողջ բաժինը։ Կրկնակի սեղմումով տեքստը խմբագրվում է անմիջապես էջում։</p>
      </div>
    );
  }
  const kindLabel = sel.kind === 'section' ? 'Բաժին' : sel.kind === 'image' ? 'Նկար' : sel.isButton ? 'Կոճակ / հղում' : 'Տեքստ';
  return (
    <div data-testid="props" data-kind={sel.kind} data-id={sel.id}>
      <div className={s.selHead}>
        <span className={s.chip}>{kindLabel}</span>
        <code title={sel.id}>{sel.id}</code>
        <div className={s.selActions}>
          {sel.kind !== 'section' && !sel.fromList && <button type="button" className={s.linkBtn} onClick={onParent} title="Ընտրել պարունակող բաժինը">↑ Բաժին</button>}
          <button type="button" className={s.iconBtn} onClick={onDeselect} aria-label="Deselect">✕</button>
        </div>
      </div>
      {sel.kind === 'text' && <TextProps {...props} />}
      {sel.kind === 'image' && <ImageProps {...props} />}
      {sel.kind === 'section' && <SectionProps {...props} />}
    </div>
  );
}

function useStyleAccess({ doc, change, sc, sel }) {
  const target = sel.kind === 'text' ? `text:${sel.id}` : sel.kind === 'image' ? `img:${sel.id}` : `section:${sel.id}`;
  const cur = doc.styles[`${sc}|${target}`] || {};
  const c = sel.computed || {};
  const bind = (prop) => ({
    value: cur[prop] || null, fallback: c[prop] || '',
    onChange: (v) => change((d) => ops.setStyle(d, sc, target, prop, v), `style:${sc}:${target}:${prop}`),
    testid: `style-${prop}`,
  });
  const has = Object.keys(cur).length > 0;
  const clear = () => change((d) => ops.clearStyles(d, sc, target));
  return { bind, has, clear };
}

function TextProps({ sel, doc, locale, theme, textScope, setTextScope, styleScope, setStyleScope, sc, change, writeText }) {
  const scope = textScope === 'theme' ? theme : 'all';
  const { bind, has, clear } = useStyleAccess({ doc, change, sc, sel });
  const isCms = !LOCALES.some(([l]) => sel.id in DICTS[l]);
  return (
    <>
      <Group title="Բովանդակություն">
        <ScopeSwitch value={textScope} onChange={setTextScope} theme={theme} testid="text-scope" label="Տեքստը ցույց տալ" />
        {LOCALES.map(([loc, name]) => {
          const ov = doc.text[`${loc}|${scope}|${sel.id}`];
          const def = loc === locale && sel.default != null ? sel.default : dictDefault(loc, sel.id, scope);
          return (
            <TextArea key={loc} label={`${name}${loc === locale ? ' · նախադիտվող' : ''}`} value={ov} def={def}
              placeholder={def == null ? (isCms ? `Կանխադրված տեքստը տեսնելու համար անցեք ${name} լեզվին` : '') : def}
              onChange={(v) => writeText(loc, sel.id, v === '' ? null : v, scope)} onReset={() => writeText(loc, sel.id, null, scope)} testid={`text-${loc}`} />
          );
        })}
        <p className={s.hint}>Հայերեն, անգլերեն և ռուսերեն տարբերակները անկախ են։ Դատարկ դաշտը նշանակում է կանխադրված տեքստ։{sel.isButton && sel.href ? ` Հղում՝ ${sel.href}` : ''}</p>
      </Group>
      <Group title="Ոճ" extra={has ? <Reset onClick={clear} title="Մաքրել բոլոր ոճերը" /> : null}>
        <ScopeSwitch value={styleScope} onChange={setStyleScope} theme={theme} testid="style-scope" />
        <ColorField label="Տեքստի գույն" {...bind('color')} />
        <SelectField label="Տառատեսակ" options={FONTS} {...bind('fontFamily')} fallback={(sel.computed || {}).fontFamily && sel.computed.fontFamily.split(',')[0]} />
        <div className={s.grid2}>
          <SizeField label="Չափ" {...bind('fontSize')} />
          <SelectField label="Հաստություն" options={FONT_WEIGHTS} {...bind('fontWeight')} />
          <SizeField label="Տողերի բարձրություն" {...bind('lineHeight')} units={['-', 'px', 'em']} step={0.05} />
          <SizeField label="Տառերի միջակայք" {...bind('letterSpacing')} units={['px', 'em']} step={0.1} />
        </div>
        <SelectField label="Հավասարեցում" options={ALIGN} {...bind('textAlign')} />
        <div className={s.grid2}>
          <SelectField label="Մեծատառ" options={TRANSFORM} {...bind('textTransform')} />
          <SelectField label="Շեղ" options={[['normal', 'Ոչ'], ['italic', 'Այո']]} {...bind('fontStyle')} />
        </div>
      </Group>
      {sel.isButton && (
        <Group title="Կոճակ">
          <ColorField label="Ֆոնի գույն" {...bind('backgroundColor')} />
          <ColorField label="Եզրագծի գույն" {...bind('borderColor')} />
          <div className={s.grid2}>
            <SizeField label="Եզրագծի հաստություն" {...bind('borderWidth')} units={['px']} />
            <SizeField label="Կլորացում" {...bind('borderRadius')} units={['px', '%']} />
          </div>
          <TextField label="Ներքին լուսանցք (padding)" {...bind('padding')} placeholder="օր.՝ 12px 28px" />
          <div className={s.sub}>Hover (մկնիկը վրան)</div>
          <ColorField label="Տեքստ hover" {...bind('hoverColor')} fallback="" />
          <ColorField label="Ֆոն hover" {...bind('hoverBackgroundColor')} fallback="" />
          <ColorField label="Եզրագիծ hover" {...bind('hoverBorderColor')} fallback="" />
        </Group>
      )}
    </>
  );
}

function TextArea({ label, value, def, placeholder, onChange, onReset, testid }) {
  const [v, setV] = useState(value ?? '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setV(value ?? ''); }, [value]);
  return (
    <Field label={label} action={value != null ? <Reset onClick={onReset} /> : null}>
      <textarea className={s.textarea} rows={Math.min(8, Math.max(2, Math.ceil(String(value ?? def ?? '').length / 34)))} value={v} placeholder={placeholder || ''}
        onFocus={() => { focused.current = true; }} onBlur={() => { focused.current = false; }}
        onChange={(e) => { setV(e.target.value); onChange(e.target.value); }} data-testid={testid} data-overridden={value != null} />
    </Field>
  );
}

function ImageProps({ sel, doc, locale, theme, styleScope, setStyleScope, sc, change, openPicker }) {
  const key = `${sc}|${sel.id}`;
  const ov = doc.images[key] || {};
  const { bind, has, clear } = useStyleAccess({ doc, change, sc, sel });
  const set = (patch, group) => change((d) => ops.setImage(d, sc, sel.id, patch), group);
  const current = ov.src || sel.currentSrc || sel.src;
  return (
    <>
      <Group title="Նկար">
        <ScopeSwitch value={styleScope} onChange={setStyleScope} theme={theme} testid="image-scope" />
        <div className={s.imgPreview}><img src={current} alt="" /></div>
        <div className={s.row}>
          <button type="button" className={s.btnPrimary} data-testid="image-replace"
            onClick={() => openPicker(() => (m) => set({ src: m.url, ...(m.alt_hy && !ov.alt_hy ? { alt_hy: m.alt_hy } : {}), ...(m.alt_en && !ov.alt_en ? { alt_en: m.alt_en } : {}) }))}>Փոխարինել</button>
          {ov.src && <button type="button" className={s.btn} onClick={() => set({ src: null })} data-testid="image-revert">Վերադարձնել բնօրինակը</button>}
        </div>
        <p className={s.hint}>Ինքնության բանալի՝ <code>{sel.id}</code>։ Նույն ֆայլով բոլոր նկարները փոխվում են միասին։</p>
        <TextField mono={false} label="Alt տեքստ (Հայ)" value={ov.alt_hy || null} fallback={locale === 'hy' ? sel.alt : ''} onChange={(v) => set({ alt_hy: v }, `alt:${key}:hy`)} testid="image-alt-hy" />
        <TextField mono={false} label="Alt text (EN)" value={ov.alt_en || null} fallback={locale === 'en' ? sel.alt : ''} onChange={(v) => set({ alt_en: v }, `alt:${key}:en`)} testid="image-alt-en" />
        <TextField mono={false} label="Alt text (RU)" value={ov.alt_ru || null} fallback={locale === 'ru' ? sel.alt : ''} onChange={(v) => set({ alt_ru: v }, `alt:${key}:ru`)} testid="image-alt-ru" />
      </Group>
      <Group title="Դասավորություն" extra={has ? <Reset onClick={clear} title="Մաքրել ոճերը" /> : null}>
        <SelectField label="Լրացում (object-fit)" options={FIT} {...bind('objectFit')} />
        <SelectField label="Դիրք (object-position)" options={[['center', 'Կենտրոն'], ['top', 'Վերև'], ['bottom', 'Ներքև'], ['left', 'Ձախ'], ['right', 'Աջ']]} {...bind('objectPosition')} />
        <div className={s.grid2}>
          <SizeField label="Լայնություն" {...bind('width')} units={['px', '%', 'vw']} />
          <SizeField label="Բարձրություն" {...bind('height')} units={['px', '%', 'vh']} />
          <SizeField label="Կլորացում" {...bind('borderRadius')} units={['px', '%']} />
          <SizeField label="Թափանցիկություն" {...bind('opacity')} units={['-']} step={0.05} />
        </div>
      </Group>
    </>
  );
}

function SectionProps({ sel, doc, theme, styleScope, setStyleScope, sc, change, openPicker }) {
  const { bind, has, clear } = useStyleAccess({ doc, change, sc, sel });
  const bg = bind('backgroundImage');
  return (
    <>
      <Group title="Ֆոն" extra={has ? <Reset onClick={clear} title="Մաքրել բաժնի ոճերը" /> : null}>
        <ScopeSwitch value={styleScope} onChange={setStyleScope} theme={theme} testid="section-scope" />
        <ColorField label="Ֆոնի գույն" {...bind('backgroundColor')} />
        <Field label="Ֆոնային նկար" action={bg.value ? <Reset onClick={() => bg.onChange(null)} /> : null}>
          {bg.value && <div className={s.imgPreview} data-small><img src={bg.value} alt="" /></div>}
          <button type="button" className={s.btn} onClick={() => openPicker(() => (m) => bg.onChange(m.url))} data-testid="section-bg-image">{bg.value ? 'Փոխել նկարը' : 'Ընտրել նկար'}</button>
        </Field>
        <ColorField label="Տեքստի գույն" {...bind('color')} />
      </Group>
      <Group title="Տարածություն">
        <TextField label="Ներքին լուսանցք (padding)" {...bind('padding')} placeholder="օր.՝ 64px 0" />
        <TextField label="Արտաքին լուսանցք (margin)" {...bind('margin')} placeholder="օր.՝ 0 0 40px" />
      </Group>
      <Group title="Եզրագիծ և ստվեր" open={false}>
        <div className={s.grid2}>
          <SelectField label="Տեսակ" options={BORDER} {...bind('borderStyle')} />
          <SizeField label="Հաստություն" {...bind('borderWidth')} units={['px']} />
        </div>
        <ColorField label="Եզրագծի գույն" {...bind('borderColor')} />
        <SizeField label="Կլորացում" {...bind('borderRadius')} units={['px', '%']} />
        <SelectField label="Ստվեր" options={SHADOWS} {...bind('boxShadow')} />
      </Group>
      <p className={s.hint}>Բաժնի դասավորությունը (Figma-ի դիրքերը) խմբագրիչով չի փոխվում՝ կայքի կառուցվածքը պահպանելու համար։</p>
    </>
  );
}

/* ====================================================================================== design tokens */

function DesignPanel({ doc, change, theme, computed }) {
  const [scopeSel, setScopeSel] = useState('theme');
  const scope = scopeSel === 'all' ? 'all' : theme;
  const set = doc.tokens[scope] || {};
  const fallback = (name) => computed[name] || TOKEN_DEFAULTS[theme][name] || TOKEN_DEFAULTS.all[name] || '';
  const onTok = (name) => (v) => change((d) => ops.setToken(d, scope, name, v), `token:${scope}:${name}`);
  const n = Object.keys(set).length;
  return (
    <div data-testid="design-panel">
      <div className={s.designHead}>
        <Field label="Փոփոխությունները կիրառել">
          <Segmented testid="token-scope" value={scopeSel} onChange={setScopeSel} options={[['theme', `${THEME_LABEL[theme]} ռեժիմում`], ['all', 'Երկու ռեժիմում']]} />
        </Field>
        <p className={s.hint}>Գույները պահվում են որպես դիզայնի փոփոխականներ (CSS variables) և միանգամից փոխվում են ամբողջ կայքում։ Սովորական և Ամանորյա ռեժիմները կարգավորվում են առանձին։ Փոխեք ռեժիմը վերևի «Սովորական / Ամանորյա» կոճակով։</p>
        {n > 0 && <button type="button" className={s.linkBtn} onClick={() => change((d) => { d.tokens[scope] = {}; delete d.tokens[scope]; })} data-testid="tokens-reset">Վերականգնել այս ռեժիմի բոլոր {n} գույները</button>}
      </div>
      {TOKEN_GROUPS.map((g) => (
        <Group key={g.title} title={g.title}>
          {g.hint && <p className={s.hint}>{g.hint}</p>}
          {g.tokens.map(([name, label]) => <ColorField key={name} label={label} value={set[name] || null} fallback={fallback(name)} onChange={onTok(name)} testid={`token${name}`} />)}
        </Group>
      ))}
      <Group title="Տառատեսակներ">
        {FONT_TOKENS.map(([name, label]) => <SelectField key={name} label={label} options={FONTS} value={set[name] || null} fallback={fallback(name).split(',')[0]} onChange={onTok(name)} testid={`token${name}`} />)}
      </Group>
    </div>
  );
}

/* ====================================================================================== modals */

function ModalShell({ title, onClose, children, testid }) {
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className={s.modalScrim} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={s.modal} role="dialog" aria-modal="true" aria-label={title} data-testid={testid}>
        <div className={s.modalHead}><strong>{title}</strong><button type="button" className={s.iconBtn} onClick={onClose} aria-label="Փակել">✕</button></div>
        {children}
      </div>
    </div>
  );
}

function Confirm({ title, text, action, danger, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  return (
    <ModalShell title={title} onClose={onClose} testid="confirm">
      <p>{text}</p>
      {err && <div className={s.note} data-tone="error">{err}</div>}
      <div className={s.modalFoot}>
        <button type="button" className={s.btn} onClick={onClose}>Չեղարկել</button>
        <button type="button" className={danger ? s.btnDanger : s.btnPrimary} disabled={busy} data-testid="confirm-ok"
          onClick={async () => { setBusy(true); setErr(null); try { await onConfirm(); } catch (e) { setErr(e.message || 'Սխալ'); setBusy(false); } }}>{busy ? '…' : action}</button>
      </div>
    </ModalShell>
  );
}

function PublishModal({ draft, counts, onClose, onDone }) {
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  return (
    <ModalShell title="Հրապարակել փոփոխությունները" onClose={onClose} testid="publish-modal">
      <p>Սևագրի բոլոր փոփոխությունները կդառնան տեսանելի բոլոր այցելուների համար։ Նախորդ տարբերակը կպահպանվի պատմության մեջ և հնարավոր կլինի վերականգնել։</p>
      <ul className={s.summary}>
        <li><b>{counts.text}</b> տեքստ</li><li><b>{counts.images}</b> նկար</li><li><b>{counts.styles}</b> ոճ</li><li><b>{counts.tokens}</b> գույն / տառատեսակ</li>
      </ul>
      <label className={s.lbl}>Նշում (ըստ ցանկության)<input className={s.input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="օր.՝ Ամանորյա վերնագրեր" data-testid="publish-note" /></label>
      {err && <div className={s.note} data-tone="error" role="alert" data-testid="publish-error">{err}</div>}
      <div className={s.modalFoot}>
        <button type="button" className={s.btn} onClick={onClose}>Չեղարկել</button>
        <button type="button" className={s.btnPrimary} disabled={busy} data-testid="publish-confirm"
          onClick={async () => {
            setBusy(true); setErr(null);
            try { onDone(await draft.publish(note.trim() || undefined)); } catch (e) { setErr(e.status === 409 ? 'Սևագիրը փոփոխվել է այլ տեղում։ Բեռնեք թարմ տարբերակը։' : (e.message || 'Հրապարակումը ձախողվեց։')); setBusy(false); }
          }}>{busy ? 'Հրապարակվում է…' : 'Հրապարակել'}</button>
      </div>
    </ModalShell>
  );
}

function HistoryModal({ draft, onClose, onDone }) {
  const [items, setItems] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(null);
  useEffect(() => { adminApi.get('/site-editor/revisions').then((r) => setItems(r.items)).catch((e) => setErr(e.message || 'Սխալ')); }, []);
  const restore = async (id, publish) => {
    const q = publish ? `Վերականգնե՞լ և անմիջապես հրապարակել #${id} տարբերակը։` : `Բեռնե՞լ #${id} տարբերակը սևագրի մեջ։ Ընթացիկ չհրապարակված փոփոխությունները կփոխարինվեն։`;
    if (!window.confirm(q)) return;
    setBusy(id); setErr(null);
    try { await draft.restore(id, publish); onDone(publish ? `#${id} տարբերակը վերականգնված և հրապարակված է։` : `#${id} տարբերակը բեռնված է սևագրում։ Ստուգեք և հրապարակեք։`); } catch (e) { setErr(e.message || 'Սխալ'); setBusy(null); }
  };
  return (
    <ModalShell title="Հրապարակումների պատմություն" onClose={onClose} testid="history-modal">
      {err && <div className={s.note} data-tone="error">{err}</div>}
      {!items && !err && <p className={s.muted}>Բեռնվում է…</p>}
      {items && !items.length && <p className={s.muted}>Դեռ հրապարակումներ չկան։</p>}
      {items && items.length > 0 && (
        <ol className={s.history}>
          {items.map((r, i) => (
            <li key={r.id} data-testid="revision" data-id={r.id}>
              <div>
                <strong>#{r.id}</strong>{i === 0 && <span className={s.chip} data-tone="ok">Ընթացիկ</span>}
                <div className={s.muted}>{new Date(r.published_at).toLocaleString('hy-AM')} · {r.published_by || '—'}</div>
                {r.note && <div>{r.note}</div>}
                <div className={s.muted}>{r.texts} տեքստ · {r.images} նկար · {r.styles} ոճ{r.restored_from ? ` · վերականգնված #${r.restored_from}-ից` : ''}</div>
              </div>
              <div className={s.historyActions}>
                <button type="button" className={s.btn} disabled={busy != null} onClick={() => restore(r.id, false)} data-testid="restore-draft">Բեռնել սևագրում</button>
                {i > 0 && <button type="button" className={s.btnPrimary} disabled={busy != null} onClick={() => restore(r.id, true)} data-testid="restore-publish">Վերականգնել և հրապարակել</button>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </ModalShell>
  );
}

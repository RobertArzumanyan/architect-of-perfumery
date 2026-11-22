/**
 * Media Library: upload (JPEG/PNG/WebP, validated and re-encoded server-side), search, folders, alt texts (hy/en),
 * usage lookup and safe delete (refused while an image is referenced anywhere, Figma assets are never deletable).
 * Used standalone (/admin/media) and as the image picker inside the Website Editor.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi } from '../../../services/endpoints';
import s from './editor.module.css';

const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_MB = 8;
const errText = (e) => {
  const code = e && e.code;
  const map = {
    MEDIA_IN_USE: 'Նկարը օգտագործվում է կայքում, ջնջել հնարավոր չէ։', MEDIA_PROTECTED: 'Համակարգային (դիզայնի) նկարները չեն ջնջվում։',
    UNSUPPORTED_IMAGE_TYPE: 'Թույլատրված են միայն JPEG, PNG, WebP ֆայլեր։', FILE_TOO_LARGE: `Ֆայլը չափազանց մեծ է (մաքս. ${MAX_MB} ՄԲ)։`,
    PAYLOAD_TOO_LARGE: `Ֆայլը չափազանց մեծ է (մաքս. ${MAX_MB} ՄԲ)։`, INVALID_IMAGE: 'Ֆայլը վավեր նկար չէ։', NETWORK_ERROR: 'Կապի սխալ։ Փորձեք նորից։',
  };
  return map[code] || (e && e.status === 413 ? map.FILE_TOO_LARGE : (e && e.message) || 'Սխալ');
};
const kb = (n) => (n ? (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`) : '—');

export default function MediaLibrary({ onPick, compact }) {
  const [q, setQ] = useState(''); const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [data, setData] = useState(null); const [error, setError] = useState(null);
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const [uploadFolder, setUploadFolder] = useState('site');
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try { setError(null); setData(await adminApi.get('/media', { q: query || undefined, folder: folder || undefined, page_size: 60 })); } catch (e) { setError(e); }
  }, [query, folder]);
  useEffect(() => { load(); }, [load]);

  const upload = async (files) => {
    const list = [...(files || [])]; if (!list.length) return;
    setBusy(true); setMsg(null);
    let last = null;
    for (const f of list) {
      if (!ACCEPT.split(',').includes(f.type)) { setMsg({ tone: 'error', text: `${f.name}: ${errText({ code: 'UNSUPPORTED_IMAGE_TYPE' })}` }); continue; }
      if (f.size > MAX_MB * 1048576) { setMsg({ tone: 'error', text: `${f.name}: ${errText({ status: 413 })}` }); continue; }
      const fd = new FormData(); fd.append('file', f); if (uploadFolder) fd.append('folder', uploadFolder);
      try { last = await adminApi.post('/media', fd); } catch (e) { setMsg({ tone: 'error', text: `${f.name}: ${errText(e)}` }); }
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    await load();
    if (last) { setSel(last); setMsg((m) => m || { tone: 'ok', text: 'Վերբեռնված է։' }); }
  };

  return (
    <div className={s.media} data-compact={!!compact} data-testid="media-library">
      <div className={s.mediaTools}>
        <form onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }} className={s.mediaSearch}>
          <input className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Որոնել ըստ անվան կամ alt տեքստի" aria-label="Search media" data-testid="media-search" />
        </form>
        <select className={s.input} value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder" style={{ maxWidth: 150 }}>
          <option value="">Բոլոր թղթապանակները</option>
          {(data && data.folders || []).map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <input className={s.input} value={uploadFolder} onChange={(e) => setUploadFolder(e.target.value.replace(/[^a-z0-9_-]/gi, '').slice(0, 40))} placeholder="Թղթապանակ" title="Վերբեռնման թղթապանակ" aria-label="Upload folder" style={{ maxWidth: 110 }} />
        <label className={s.btnPrimary} data-busy={busy}>
          {busy ? 'Վերբեռնում…' : '＋ Վերբեռնել'}
          <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => upload(e.target.files)} data-testid="media-upload" disabled={busy} />
        </label>
      </div>
      {msg && <div className={s.note} data-tone={msg.tone} role="status" data-testid="media-msg">{msg.text}</div>}
      <div className={s.mediaBody}>
        <div className={s.mediaGrid}
          onDragOver={(e) => { e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
          {error && <div className={s.note} data-tone="error">Չհաջողվեց բեռնել մեդիան։ <button type="button" className={s.linkBtn} onClick={load}>Կրկնել</button></div>}
          {!data && !error && <div className={s.muted}>Բեռնվում է…</div>}
          {data && !data.items.length && <div className={s.muted}>Նկարներ չկան։ Քաշեք ֆայլերն այստեղ կամ սեղմեք «Վերբեռնել»։</div>}
          {data && data.items.map((m) => (
            <button type="button" key={m.id} className={s.thumb} data-active={sel && sel.id === m.id} onClick={() => setSel(m)} onDoubleClick={() => onPick && onPick(m)}
              title={m.original_name || m.url} data-testid="media-item" data-url={m.url}>
              <img src={m.url} alt={m.alt_hy || m.alt_en || ''} loading="lazy" />
              <span>{(m.original_name || m.url.split('/').pop()).slice(0, 26)}</span>
            </button>
          ))}
        </div>
        {sel && <MediaDetail key={sel.id} m={sel} onPick={onPick} onChanged={(nm) => { setSel(nm); load(); }} onDeleted={() => { setSel(null); load(); setMsg({ tone: 'ok', text: 'Ջնջված է։' }); }} />}
      </div>
    </div>
  );
}

function MediaDetail({ m, onPick, onChanged, onDeleted }) {
  const [altHy, setAltHy] = useState(m.alt_hy || ''); const [altEn, setAltEn] = useState(m.alt_en || '');
  const [usage, setUsage] = useState(null); const [err, setErr] = useState(null); const [saving, setSaving] = useState(false);
  useEffect(() => { adminApi.get(`/media/${m.id}/usage`).then((r) => setUsage(r.usedIn)).catch(() => setUsage(null)); }, [m.id]);
  const saveAlt = async () => {
    setSaving(true); setErr(null);
    try { onChanged(await adminApi.patch(`/media/${m.id}`, { alt_hy: altHy || null, alt_en: altEn || null })); } catch (e) { setErr(errText(e)); } finally { setSaving(false); }
  };
  const del = async () => {
    if (!window.confirm('Ջնջե՞լ նկարը։ Գործողությունը անդառնալի է։')) return;
    setErr(null);
    try { await adminApi.del(`/media/${m.id}`); onDeleted(); } catch (e) { setErr(errText(e)); }
  };
  const protectedAsset = m.source !== 'upload';
  return (
    <aside className={s.mediaDetail} data-testid="media-detail">
      <img src={m.url} alt="" />
      <dl className={s.meta}>
        <dt>Ֆայլ</dt><dd title={m.url}>{m.original_name || m.url.split('/').pop()}</dd>
        <dt>Չափս</dt><dd>{m.width && m.height ? `${m.width}×${m.height}` : '—'} · {kb(m.size_bytes)}</dd>
        <dt>Տեսակ</dt><dd>{m.mime || '—'}{protectedAsset ? ' · դիզայնի նկար' : ''}</dd>
        <dt>Օգտագործում</dt><dd data-testid="media-usage">{usage == null ? '…' : usage.length ? usage.join(', ') : 'Չի օգտագործվում'}</dd>
      </dl>
      <label className={s.lbl}>Alt տեքստ (Հայ)<input className={s.input} value={altHy} onChange={(e) => setAltHy(e.target.value)} data-testid="media-alt-hy" /></label>
      <label className={s.lbl}>Alt text (EN)<input className={s.input} value={altEn} onChange={(e) => setAltEn(e.target.value)} data-testid="media-alt-en" /></label>
      {err && <div className={s.note} data-tone="error" role="alert" data-testid="media-error">{err}</div>}
      <div className={s.row}>
        <button type="button" className={s.btn} onClick={saveAlt} disabled={saving} data-testid="media-save-alt">Պահպանել</button>
        {onPick && <button type="button" className={s.btnPrimary} onClick={() => onPick({ ...m, alt_hy: altHy, alt_en: altEn })} data-testid="media-pick">Ընտրել</button>}
      </div>
      {!protectedAsset && <button type="button" className={s.btnDanger} onClick={del} data-testid="media-delete">Ջնջել</button>}
    </aside>
  );
}

/** Picker dialog used by the editor. */
export function MediaPicker({ open, onClose, onPick }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={s.modalScrim} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={s.modal} data-wide role="dialog" aria-modal="true" aria-label="Մեդիա գրադարան">
        <div className={s.modalHead}><strong>Մեդիա գրադարան</strong><button type="button" className={s.iconBtn} onClick={onClose} aria-label="Փակել">✕</button></div>
        <MediaLibrary onPick={(m) => { onPick(m); onClose(); }} />
      </div>
    </div>
  );
}

/** 32 Popup-Search: live suggestions from GET /search/suggest; Enter opens the shop with ?q=. */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import s from './layout.module.css';
import { Icon } from '../ui';
import ProductCard from '../product/ProductCard';
import { catalogApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';

export default function SearchPanel({ onClose }) {
  const { t, href } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); const k = (e) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  useEffect(() => {
    if (q.trim().length < 2) { setItems(null); return undefined; }
    const ctl = setTimeout(() => catalogApi.suggest(q.trim()).then((r) => setItems(r.items)).catch(() => setItems([])), 220);
    return () => clearTimeout(ctl);
  }, [q]);

  return (
    <>
      <div className="scrim" style={{ position: 'fixed', inset: 0, background: 'rgba(17,17,17,.4)', zIndex: 80 }} onClick={onClose} />
      <div className={s.searchPanel} role="dialog" aria-modal="true" aria-label={t('nav.search')}>
        <form className={s.searchRow} onSubmit={(e) => { e.preventDefault(); onClose(); navigate(`${href('/shop')}?q=${encodeURIComponent(q.trim())}`); }}>
          <Icon name="search" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} />
          <button type="button" onClick={onClose} aria-label={t('nav.close')}><Icon name="close" /></button>
        </form>
        {items && (items.length
          ? <div className={s.searchResults} onClick={onClose}>{items.slice(0, 4).map((p, i) => <ProductCard key={p.id} product={p} index={i} />)}</div>
          : <p className="muted" style={{ maxWidth: 'var(--content)', margin: '24px auto 0' }}>{t('search.noResults')}</p>)}
      </div>
    </>
  );
}

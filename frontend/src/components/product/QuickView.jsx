/** 31 Popup-Quick-View: volume, quantity and "Add" without leaving the listing. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import s from './product.module.css';
import { Modal, Button, Pill, QuantityStepper, LoadingState, ErrorState, Icon } from '../ui';
import { useApi } from '../../hooks/useApi';
import { catalogApi } from '../../services/endpoints';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';
import { formatAmd } from '../../utils/format';

export default function QuickView({ slug, onClose }) {
  const { t, href, locale } = useI18n();
  const { data: p, error, refetch } = useApi(`product:${slug}:${locale}`, () => catalogApi.product(slug));
  const { add, busy } = useCart();
  const [variantId, setVariantId] = useState(null);
  const [qty, setQty] = useState(1);
  const v = p && (p.variants.find((x) => x.id === variantId) || p.variants.find((x) => x.inStock) || p.variants[0]);

  return (
    <Modal open onClose={onClose} wide>
      <button type="button" className={s.qvClose} onClick={onClose} aria-label={t('nav.close')}><Icon name="close" /></button>
      {!p && !error && <LoadingState />}
      {error && <ErrorState error={error} onRetry={refetch} />}
      {p && (
        <div className={s.qvWrap}>
          <div className={s.qvImage}>{p.images[0] && <img src={p.images[0].url} alt={p.name} />}</div>
          <div className={s.qvBody}>
            <h2 className="h3">{p.name}</h2>
            {p.subtitle && <p className="eyebrow" style={{ color: 'var(--c-muted)' }}>{p.subtitle}</p>}
            <p style={{ fontSize: 28 }}>{v ? formatAmd(v.price) : ''}</p>
            {p.description && <p className="body">{p.description}</p>}
            <p className="muted">{t('product.volume')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {p.variants.map((x) => <Pill key={x.id} active={v && x.id === v.id} disabled={!x.inStock} onClick={() => setVariantId(x.id)}>{t('cart.ml', { ml: x.volumeMl })}</Pill>)}
            </div>
            <QuantityStepper value={qty} onChange={setQty} />
            <Button block loading={busy} disabled={!v || !v.inStock} onClick={() => add(v.id, qty).then(onClose)}>{t('product.addToCart')}</Button>
            <Link to={href(`/product/${p.slug}`)} className="muted" onClick={onClose} style={{ textDecoration: 'underline' }}>{p.name} →</Link>
          </div>
        </div>
      )}
    </Modal>
  );
}

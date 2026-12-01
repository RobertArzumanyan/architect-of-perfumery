/** 40 Product page — every value comes from GET /products/:slug (prices, stock, notes, meters, reviews). */
import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import s from './product.module.css';
import Seo from '../../components/layout/Seo';
import ProductCard from '../../components/product/ProductCard';
import { Button, Pill, QuantityStepper, Checkbox, Icon, LoadingState, ErrorState, EmptyState, Alert } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { catalogApi, wishlistApi } from '../../services/endpoints';
import { useCart } from '../../store/CartContext';
import { useAuth } from '../../store/AuthContext';
import { useTheme } from '../../store/ThemeContext';
import { useI18n } from '../../i18n';
import { formatAmd } from '../../utils/format';
import shelfPhoto from '../../assets/figma/photos/lab-shelf.jpg';

const Star = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" /></svg>;
const names = (list) => (list || []).map((n) => n.name).join(', ');
const TIERS = [['top', 'product.top'], ['heart', 'product.heart'], ['base', 'product.base']];

export default function Product() {
  const { slug } = useParams();
  const { t, href, locale } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { bootstrap } = useTheme();
  const { add, busy, closeDrawer } = useCart();
  const { data: p, error, refetch } = useApi(`product:${slug}:${locale}`, () => catalogApi.product(slug));
  const { data: similar } = useApi(`similar:${slug}:${locale}`, () => catalogApi.similar(slug));
  const [img, setImg] = useState(0);
  const [variantId, setVariantId] = useState(null);
  const [qty, setQty] = useState(1);
  const [wrap, setWrap] = useState(false);
  const [wish, setWish] = useState(null);
  const [actionError, setActionError] = useState(null);
  // Opening another perfume (similar products, search) reuses this page: start its choices fresh, so a volume,
  // quantity or gallery position picked for the previous perfume is never carried into the next one's cart.
  useEffect(() => { setImg(0); setVariantId(null); setQty(1); setWrap(false); setWish(null); setActionError(null); }, [slug]);

  if (error && error.status === 404) return <div className="container" style={{ padding: '120px 0' }}><EmptyState title={t('product.notFound')} action={<Button to={href('/shop')}>{t('empty.toShop')}</Button>} /></div>;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!p) return <LoadingState />;

  // Figma 40 shows 50 ml preselected: default to 50 ml when it is in stock, otherwise the first available volume.
  const v = p.variants.find((x) => x.id === variantId) || p.variants.find((x) => x.volumeMl === 50 && x.inStock) || p.variants.find((x) => x.inStock) || p.variants[0];
  const wrapOption = bootstrap && bootstrap.giftWrapOptions.find((w) => w.key === 'standard');
  const wished = wish ?? p.wishlisted;
  const images = p.images.length ? p.images : [];

  const addToCart = async (thenCheckout) => {
    setActionError(null);
    try {
      await add(v.id, qty, wrap && wrapOption ? wrapOption.id : null);
      if (thenCheckout) { closeDrawer(); navigate(href('/checkout')); }
    } catch (e) { setActionError(e.message); }
  };
  const toggleWish = async () => {
    if (!user) { navigate(href(`/login?next=${encodeURIComponent(window.location.pathname)}`)); return; }
    const next = !wished; setWish(next);
    try { await (next ? wishlistApi.add(p.id) : wishlistApi.remove(p.id)); } catch { setWish(!next); }
  };

  return (
    <>
      <Seo title={p.name} description={p.description} />
      <div className={`container ${s.top}`}>
        <div className={s.main}>{images[img] && <img src={images[img].url} alt={images[img].isPlaceholder ? t('card.temporaryImage') : (images[img].alt || p.name)} />}</div>
        <div className={s.thumbs}>
          {images.map((im, i) => (
            <button key={im.url + i} type="button" className={s.thumb} aria-current={i === img} onClick={() => setImg(i)} aria-label={`${p.name} ${i + 1}`}><img src={im.url} alt="" /></button>
          ))}
        </div>
        <div className={s.info}>
          <h1 className={s.name}>{p.name}</h1>
          {p.subtitle && <p className={s.sub}>{p.subtitle}</p>}
          <p className={s.price}>{v ? formatAmd(v.price) : ''}</p>
          <p className={s.tax}>{t('product.taxes')}</p>
          {p.description && <p className={s.desc}>{p.description}</p>}
          <div className={s.tags}>
            {p.family && <Pill active>{p.family.name}</Pill>}
            {p.intensity && <Pill>{t(`intensity.${p.intensity}`)}</Pill>}
            {p.gender && <Pill>{t(`gender.${p.gender}`)}</Pill>}
          </div>
          <span className={s.label}>{t('product.volume')}</span>
          <div className={s.pills} role="radiogroup" aria-label={t('product.volume')}>
            {p.variants.map((x) => <Pill key={x.id} active={v && x.id === v.id} disabled={!x.inStock} role="radio" aria-checked={v && x.id === v.id} onClick={() => setVariantId(x.id)}>{t('cart.ml', { ml: x.volumeMl })}</Pill>)}
          </div>
          <span className={s.label}>{t('product.quantity')}</span>
          <div className={s.qtyRow}>
            <QuantityStepper value={qty} onChange={setQty} />
            <button type="button" className={s.wish} onClick={toggleWish} aria-pressed={wished} aria-label={t(wished ? 'card.wishlistRemove' : 'card.wishlistAdd')}><Icon name="heart" filled={wished} /></button>
          </div>
          <div className={s.ctas}>
            <Button block loading={busy} disabled={!v || !v.inStock} onClick={() => addToCart(false)}>{v && v.inStock ? t('product.addToCart') : t('card.outOfStock')}</Button>
            <Button block variant="secondary" disabled={!v || !v.inStock || busy} onClick={() => addToCart(true)}>{t('product.buyNow')}</Button>
          </div>
          {actionError && <Alert>{actionError}</Alert>}
          {wrapOption && <div className={s.wrapRow}><Checkbox checked={wrap} onChange={setWrap} label={t('product.giftWrap', { price: formatAmd(wrapOption.price_amd) })} /></div>}
          <p className={s.delivery}><Icon name="truck" /><Link to={href('/policies/delivery')} style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>{t('product.deliveryInfo')}</Link></p>
          <p className={s.delivery} style={{ marginTop: 6 }}>{t('footer.pricesAmd')}</p>
        </div>
      </div>

      {/* Only the tiers that have notes; a perfume without notes shows no empty notes section. */}
      {TIERS.some(([k]) => p.notes && p.notes[k] && p.notes[k].length) && (
        <section className={s.notes} data-testid="product-notes">
          <div className="container"><div className={s.notesText}>
            <p className="eyebrow">{t('product.notesEyebrow')}</p>
            <h2 className={s.notesTitle}>{t('product.notesTitle')}</h2>
            {TIERS.filter(([k]) => p.notes[k] && p.notes[k].length).map(([k, label]) => (
              <div key={k} className={s.noteRow}><b>{t(label)}</b><span>{names(p.notes[k])}</span></div>
            ))}
          </div></div>
          <img className={s.notesPhoto} src={shelfPhoto} alt="" />
        </section>
      )}

      <section className={s.about}>
        <div className={s.aboutArt}>{images[1] && <img src={images[1].url} alt="" />}{!images[1] && images[0] && <img src={images[0].url} alt="" />}</div>
        <div className={s.aboutText}>
          <p className="eyebrow">{t('product.aboutEyebrow')}</p>
          <h2 className={s.aboutTitle}>{t('product.aboutTitle')}</h2>
          {p.character && <p className={s.aboutBody}>{p.character}</p>}
          {p.meters.longevity != null && <div className={s.meter}><b>{t('product.longevity')}</b><div className={s.track}><i style={{ width: `${p.meters.longevity}%` }} /></div></div>}
          {p.meters.intensity != null && <div className={s.meter}><b>{t('product.intensity')}</b><div className={s.track}><i style={{ width: `${p.meters.intensity}%` }} /></div></div>}
          {p.usageTips && <div className={s.meter}><b>{t('product.tips')}</b><p className={s.aboutBody} style={{ marginTop: 10 }}>{p.usageTips}</p></div>}
        </div>
      </section>

      {similar && similar.items.length > 0 && (
        <section className={`container ${s.similar}`}>
          <p className="eyebrow">{t('product.similarEyebrow')}</p>
          <h2>{t('product.similarTitle')}</h2>
          <div className={s.similarGrid}>{similar.items.slice(0, 4).map((x, i) => <ProductCard key={x.id} product={x} index={i} cols={4} />)}</div>
        </section>
      )}

      {p.reviews.count > 0 && (
        <section className={s.reviews}>
          <div className="container">
            <p className="eyebrow">{t('product.reviewsEyebrow')}</p>
            <h2>{t('product.reviewsTitle')}</h2>
            <div className={s.reviewGrid}>
              {p.reviews.items.slice(0, 3).map((r) => (
                <article key={r.id} className={s.review}>
                  <div className={s.stars} aria-label={`${r.rating}/5`}>{Array.from({ length: r.rating }, (_, i) => <Star key={i} />)}</div>
                  {r.title && <h3>{r.title}</h3>}
                  <p>{r.body}</p>
                  <small>{r.author_display}</small>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

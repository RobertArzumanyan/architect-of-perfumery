/**
 * Product card (Figma "Product card"): `variant="feature"` on the homepage, `"list"` in the shop / similar / wishlist.
 * Christmas cards alternate emerald / wine like the Figma grids; backgrounds are rendered 1:1 from the Christmas frames.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import s from './product.module.css';
import { Icon } from '../ui';
import QuickView from './QuickView';
import { useI18n } from '../../i18n';
import { useIsChristmas } from '../../store/ThemeContext';
import { useCart } from '../../store/CartContext';
import { useAuth } from '../../store/AuthContext';
import { wishlistApi } from '../../services/endpoints';
import { formatAmd, cx } from '../../utils/format';
import featureEmerald from '../../assets/figma/plates/christmas/cards/feature-emerald.jpg';
import featureWine from '../../assets/figma/plates/christmas/cards/feature-wine.jpg';
import listEmerald from '../../assets/figma/plates/christmas/cards/list-emerald.jpg';
import listWine from '../../assets/figma/plates/christmas/cards/list-wine.jpg';
import mFeatureEmerald from '../../assets/figma/plates/christmas/cards/m-feature-emerald.jpg';
import mFeatureWine from '../../assets/figma/plates/christmas/cards/m-feature-wine.jpg';
import mListEmerald from '../../assets/figma/plates/christmas/cards/m-list-emerald.jpg';
import mListWine from '../../assets/figma/plates/christmas/cards/m-list-wine.jpg';

const XMAS = {
  feature: [[featureEmerald, mFeatureEmerald], [featureWine, mFeatureWine]],
  list: [[listEmerald, mListEmerald], [listWine, mListWine]],
};
/** Figma alternation: rows of `cols` cards, colours swap every card and every row (checkerboard). */
const isWine = (index, cols) => ((Math.floor(index / cols) + (index % cols)) % 2) === 1;
/** Placeholder perfumes have no approved price yet (owner decision); Figma shows them as "00 000 ֏". */
const priceLabel = (p, t) => {
  if (p.isPlaceholder && !p.priceFrom) return '00 000 ֏';
  return `${p.priceFrom !== p.priceTo ? `${t('card.from')} ` : ''}${formatAmd(p.priceFrom)}`;
};

export default function ProductCard({ product, index = 0, cols = 3, variant = 'list' }) {
  const { t, href } = useI18n();
  const christmas = useIsChristmas();
  const { add, busy } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [wish, setWish] = useState(product.wishlisted);
  const [quick, setQuick] = useState(false);
  const variantToAdd = product.variants.find((v) => v.inStock) || product.variants[0];
  const image = product.images[0];
  const to = href(`/product/${product.slug}`);
  const bg = christmas && XMAS[variant][isWine(index, cols) ? 1 : 0];

  const toggleWish = async () => {
    if (!user) { navigate(href(`/login?next=${encodeURIComponent(to)}`)); return; }
    const next = !wish;
    setWish(next);
    try { await (next ? wishlistApi.add(product.id) : wishlistApi.remove(product.id)); } catch { setWish(!next); }
  };

  return (
    <article className={cx(s.card, s[variant], !christmas && isWine(index, cols) && s.alt)}>
      <div className={s.imageBox}>
        {bg && (
          <picture aria-hidden="true">
            <source media="(max-width: 1023px)" srcSet={bg[1]} />
            <img className={s.xmasBg} src={bg[0]} alt="" />
          </picture>
        )}
        <Link to={to} aria-label={product.name} style={{ position: 'absolute', inset: 0, zIndex: 1 }} />
        {image && <img className={s.bottle} src={image.url} alt={image.isPlaceholder ? t('card.temporaryImage') : (image.alt || product.name)} loading="lazy" />}
        {christmas && product.tags.gift && <span className={s.giftTag}>{t('card.giftTag')}</span>}
        <button type="button" className={s.heart} onClick={toggleWish} aria-pressed={wish} aria-label={t(wish ? 'card.wishlistRemove' : 'card.wishlistAdd')}><Icon name="heart" filled={wish} /></button>
      </div>
      <div className={s.content}>
        <Link to={to} className={s.name}>{product.name}</Link>
        <p className={s.text}>{product.cardText || ''}</p>
        <p className={s.price}>{priceLabel(product, t)}</p>
        <button type="button" className={s.add} disabled={!variantToAdd || !variantToAdd.inStock || busy} onClick={() => add(variantToAdd.id, 1)}>
          {variantToAdd && variantToAdd.inStock ? t('card.add') : t('card.outOfStock')}
        </button>
        <button type="button" className={s.qv} onClick={() => setQuick(true)}>{t('card.quickView')}</button>
      </div>
      {quick && <QuickView slug={product.slug} onClose={() => setQuick(false)} />}
    </article>
  );
}

export function ProductGrid({ products, cols = 3, variant = 'list' }) {
  return <div className={s.grid} style={{ '--cols': cols }}>{products.map((p, i) => <ProductCard key={p.id} product={p} index={i} cols={cols} variant={variant} />)}</div>;
}

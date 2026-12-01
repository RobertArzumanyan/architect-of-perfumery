/** A paid line, a computed 5+1 gift line, or a gift-card line — same Figma line layout in drawer and page. */
import { Link } from 'react-router-dom';
import s from './cart.module.css';
import CartThumb from './CartThumb';
import { QuantityStepper } from '../ui';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';
import { formatAmd, cx } from '../../utils/format';

const ISSUE_KEY = { PRICE_NOT_SET: 'cart.notOnSale', INSUFFICIENT_STOCK: 'card.outOfStock', PRODUCT_UNAVAILABLE: 'product.notFound', GIFT_WRAP_UNAVAILABLE: 'checkout.notConfigured' };

export function CartLine({ line, index, page, issues = [], onNavigate }) {
  const { t, href } = useI18n();
  const { update, remove, busy } = useCart();
  const issue = issues.find((i) => i.variantId === line.variantId);
  const setQty = (q) => (q < 1 ? remove(line.itemId) : update(line.itemId, q, line.giftWrapOptionId || null));
  return (
    <div className={cx(s.line, page && s.pageLine)}>
      <Link to={href(`/product/${line.slug}`)} onClick={onNavigate}><CartThumb imageUrl={line.imageUrl} name={line.name} isPlaceholder={line.isPlaceholder} index={index} /></Link>
      <div className={s.info}>
        <Link to={href(`/product/${line.slug}`)} className={s.name} onClick={onNavigate}>{line.name}</Link>
        <span className={s.meta}>{t('cart.ml', { ml: line.volumeMl })}{line.giftWrapOptionId ? ` · ${t('cart.giftWrap')}` : ''}</span>
        <span className={s.stepper}><QuantityStepper size="sm" min={0} value={line.quantity} onChange={setQty} disabled={busy} /></span>
        {issue && <span className={s.warn} role="alert">{t(ISSUE_KEY[issue.code] || 'common.error')}</span>}
      </div>
      <span className={s.price}>{formatAmd(line.lineTotal)}</span>
    </div>
  );
}

export function GiftLine({ gift, index, page }) {
  const { t } = useI18n();
  return (
    <div className={cx(s.line, page && s.pageLine)}>
      <CartThumb imageUrl={gift.imageUrl} name={gift.name} isPlaceholder={gift.isPlaceholder} index={index} />
      <div className={s.info}>
        <span className={s.name}>{gift.name}</span>
        <span className={s.meta}>{t('cart.ml', { ml: gift.volumeMl })}</span>
        <span className={s.badge}>{t('promo.freeGift')} · −100%</span>
      </div>
      <span className={s.price}><s className={s.strike}>{formatAmd(gift.unitPrice)}</s>{formatAmd(0)}</span>
    </div>
  );
}

export function GiftCardLine({ item, index, page }) {
  const { t } = useI18n();
  const { removeGiftCard, busy } = useCart();
  return (
    <div className={cx(s.line, page && s.pageLine)}>
      <CartThumb index={index} />
      <div className={s.info}>
        <span className={s.name}>{t('cart.giftCard')}</span>
        {item.recipientName && <span className={s.meta}>{t('cart.giftCardFor', { name: item.recipientName })}</span>}
        <button type="button" className={s.meta} style={{ textAlign: 'left', textDecoration: 'underline' }} disabled={busy} onClick={() => removeGiftCard(item.id)}>{t('cart.remove')}</button>
      </div>
      <span className={s.price}>{formatAmd(item.lineTotal)}</span>
    </div>
  );
}

/** Renders every line of a server cart view in order: paid lines, gifts, gift cards. */
export function CartLines({ cart, page, onNavigate }) {
  let i = 0;
  return (
    <>
      {cart.lines.map((l) => <CartLine key={`l${l.itemId}`} line={l} index={i++} page={page} issues={cart.issues} onNavigate={onNavigate} />)}
      {cart.gifts.map((g) => <GiftLine key={`g${g.groupIndex}-${g.unitIndex}`} gift={g} index={i++} page={page} />)}
      {cart.giftCardLines.map((c) => <GiftCardLine key={`c${c.id}`} item={c} index={i++} page={page} />)}
    </>
  );
}

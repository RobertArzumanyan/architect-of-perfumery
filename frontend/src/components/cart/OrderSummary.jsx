/**
 * Order summary — 41 Cart: subtotal, discount, delivery, total, promo code, CTA.
 * 42 Checkout (variant="checkout"): line items, gift card code, promo code, delivery, total, CTA
 * (discount / gift wrap / gift card rows appear only when non-zero). All figures come from the server quote.
 */
import { useState } from 'react';
import s from './cart.module.css';
import { Input } from '../ui';
import { CartLines } from './CartLine';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';
import { formatAmd } from '../../utils/format';
import { ApiError } from '../../services/http';

/** Code input applied on Enter (Figma draws the field without a separate button). */
function CodeField({ id, label, onApply }) {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setError(null);
    try { await onApply(code.trim()); setCode(''); } catch (err) { setError(err instanceof ApiError ? err.message : t('common.error')); }
  };
  return (
    <form className={s.promo} onSubmit={submit}>
      <label className={s.promoLabel} htmlFor={id}>{label}</label>
      <Input id={id} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" aria-invalid={!!error} enterKeyHint="done" />
      {error && <p role="alert" style={{ marginTop: 6, fontSize: 13, color: 'var(--c-danger)' }}>{error}</p>}
    </form>
  );
}

const Row = ({ label, value }) => <div className={s.row}><span>{label}</span><span>{value}</span></div>;

export default function OrderSummary({ cart, cta, variant = 'cart', onChanged }) {
  const { t } = useI18n();
  const ctx = useCart();
  const { busy } = ctx;
  // Checkout shows its own quote (with delivery): after a code is applied / removed it must be re-quoted, otherwise
  // the applied gift card and the new total never appear and "Pay" fails with PRICING_CHANGED.
  const after = (fn) => async (...a) => { const r = await fn(...a); if (onChanged) await onChanged(); return r; };
  const applyPromo = after(ctx.applyPromo); const removePromo = after(ctx.removePromo);
  const applyGiftCard = after(ctx.applyGiftCard); const removeAppliedGiftCard = after(ctx.removeAppliedGiftCard);
  const x = cart.totals;
  const discount = x.promoGiftDiscount + x.promoCodeDiscount;
  const checkout = variant === 'checkout';
  const linkBtn = { textDecoration: 'underline', color: 'var(--c-muted)' };

  return (
    <aside className={s.summary}>
      <h2 className={s.sumTitle}>{t('checkout.summary')}</h2>
      {checkout && <div className={s.sumLines}><CartLines cart={cart} page /></div>}
      {checkout && <CodeField id="gift-card-code" label={t('checkout.giftCardCode')} onApply={applyGiftCard} />}
      {cart.appliedGiftCards.map((g) => (
        <div key={g.id} className={s.applied}><span>{t('cart.giftCardApplied')} ···· {g.last4}</span><button type="button" disabled={busy} onClick={() => removeAppliedGiftCard(g.id)} style={linkBtn}>{t('cart.remove')}</button></div>
      ))}
      {cart.promoCode
        ? <div className={s.applied} style={{ marginTop: 16 }}><span>{t('checkout.promoCode')}: {cart.promoCode.code}</span><button type="button" disabled={busy} onClick={removePromo} style={linkBtn}>{t('cart.remove')}</button></div>
        : (checkout && <CodeField id="promo-code" label={t('checkout.promoCode')} onApply={applyPromo} />)}

      <div style={{ marginTop: checkout ? 16 : 0 }}>
        {!checkout && <Row label={t('cart.subtotal')} value={formatAmd(x.subtotal)} />}
        {(!checkout || discount > 0) && <Row label={t('cart.discount')} value={`– ${formatAmd(discount)}`} />}
        {x.giftWrap > 0 && <Row label={t('cart.giftWrap')} value={formatAmd(x.giftWrap)} />}
        <Row label={t('cart.delivery')} value={formatAmd(x.delivery)} />
        {x.giftCardApplied > 0 && <Row label={t('cart.giftCardApplied')} value={`– ${formatAmd(x.giftCardApplied)}`} />}
      </div>
      <hr className={s.rule} />
      <div className={s.grand}><span>{t('cart.total')}</span><strong>{formatAmd(x.total)}</strong></div>

      {!checkout && !cart.promoCode && <CodeField id="promo-code" label={t('checkout.promoCode')} onApply={applyPromo} />}
      {cta && <div className={s.cta}>{cta}</div>}
    </aside>
  );
}

/**
 * 42 Checkout. The client never computes money: it renders the server quote and sends back its pricingHash;
 * the server re-prices inside the order transaction (409 PRICING_CHANGED → refreshed quote shown).
 * Card data is never entered here — "Bank card" hands off to the bank's hosted page (Phase 2 §I.2, D24).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import s from './checkout.module.css';
import Seo from '../../components/layout/Seo';
import OrderSummary from '../../components/cart/OrderSummary';
import { Button, Input, Radio, Checkbox, Alert, LoadingState, ErrorState, EmptyState } from '../../components/ui';
import { useForm, useUserPrefill } from '../../hooks/useForm';
import { useApi, setCache } from '../../hooks/useApi';
import { checkoutApi } from '../../services/endpoints';
import { newIdempotencyKey, ApiError } from '../../services/http';
import { useCart } from '../../store/CartContext';
import { useAuth } from '../../store/AuthContext';
import { useTheme } from '../../store/ThemeContext';
import { useI18n } from '../../i18n';
import { formatAmd } from '../../utils/format';
import { LegalConsent, PaymentLogos, useAcceptance } from '../../components/legal/Legal';

const req = (max) => z.string().trim().min(1, 'validation.required').max(max);
const schema = (needsAddress, guest) => z.object({
  firstName: req(100), lastName: req(100),
  phone: z.string().trim().min(5, 'validation.phone').max(40),
  email: guest ? z.string().trim().email('validation.email') : z.string().optional(),
  addressLine: needsAddress ? z.string().trim().min(3, 'validation.required').max(300) : z.string().optional(),
  city: needsAddress ? req(100) : z.string().optional(),
});

/** Sends the browser to the payment provider (redirect or auto-submitted form post). */
function followPaymentAction(action) {
  if (!action || action.type === 'none') return false;
  if (action.type === 'redirect') { window.location.assign(action.url); return true; }
  if (action.type === 'form_post') {
    const form = document.createElement('form');
    form.method = 'POST'; form.action = action.url;
    Object.entries(action.fields || {}).forEach(([k, v]) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; form.appendChild(i); });
    document.body.appendChild(form); form.submit(); return true;
  }
  return false;
}

export default function Checkout() {
  const { t, href } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { bootstrap, bootstrapError, refresh } = useTheme();
  const { cart: cartCtx, count, update, busy } = useCart();
  const methods = (bootstrap && bootstrap.deliveryMethods) || [];
  const ORDER = ['card', 'idram', 'cod']; // Figma 42 order: bank card, Idram, cash on delivery
  // Only methods that are enabled AND working are offered (never an unapproved method shown as an option).
  const payments = ((bootstrap && bootstrap.paymentMethods) || []).filter((p) => p.available).sort((a, b) => ORDER.indexOf(a.method) - ORDER.indexOf(b.method));
  const legal = useAcceptance('order');
  const [accepted, setAccepted] = useState(false);
  const [consentError, setConsentError] = useState(null);
  const business = (bootstrap && bootstrap.business) || {};
  const [deliveryId, setDeliveryId] = useState(null);
  const delivery = methods.find((m) => m.id === deliveryId) || methods[0];
  const { data: quote, refetch } = useApi(`cart:quote:${delivery ? delivery.id : ''}`, () => checkoutApi.quote(delivery && delivery.id), { staleMs: 0 });
  const firstAvailable = payments.find((p) => p.available);
  const [payment, setPayment] = useState(null);
  const pay = payment || (firstAvailable && firstAvailable.method);
  const [error, setError] = useState(null);
  const [placing, setPlacing] = useState(false);
  const idemKey = useRef(newIdempotencyKey()); // one key per checkout attempt: double clicks / retries cannot create two orders
  const needsAddress = !delivery || delivery.requires_address;
  const guest = !user;
  const form = useForm(useMemo(() => schema(needsAddress, guest), [needsAddress, guest]), {
    firstName: user?.firstName || '', lastName: user?.lastName || '', phone: user?.phone || '', email: '', addressLine: '', city: '',
  });
  useUserPrefill(form, user, { email: false });
  useEffect(() => { if (quote) setCache('cart', quote); }, [quote]);
  const cart = quote || cartCtx;

  if (!cart) return <LoadingState />;
  // Without the store settings (payment / delivery methods) checkout cannot be shown correctly: never present a
  // failed load as "no payment methods".
  if (!bootstrap) return bootstrapError ? <ErrorState error={bootstrapError} onRetry={() => refresh().catch(() => {})} /> : <LoadingState />;
  if (count === 0) return <div className="container" style={{ padding: '120px 0' }}><EmptyState title={t('cart.empty')} action={<Button to={href('/shop')}>{t('cart.continue')}</Button>} /></div>;

  const allWrapped = cart.lines.length > 0 && cart.lines.every((l) => l.giftWrapOptionId);
  const wrapOption = bootstrap && bootstrap.giftWrapOptions.find((w) => w.key === 'standard');
  const toggleWrap = async (on) => { for (const l of cart.lines) await update(l.itemId, l.quantity, on && wrapOption ? wrapOption.id : null); refetch(); };

  const submit = form.handleSubmit(async (v) => {
    setError(null);
    // Terms and Conditions must be accepted before payment (bank VPOS requirement); the server re-checks the versions.
    if (legal.termsPublished && !accepted) { setConsentError(t('legal.required')); return; }
    setConsentError(null); setPlacing(true);
    try {
      const body = {
        legal: legal.termsPublished ? { accept: true, versions: legal.versions } : undefined,
        pricingHash: cart.pricingHash, paymentMethod: pay, deliveryMethodId: delivery && delivery.id,
        email: guest ? v.email : user.email, phone: v.phone,
        address: needsAddress ? { firstName: v.firstName, lastName: v.lastName, phone: v.phone, city: v.city, addressLine: v.addressLine } : undefined,
      };
      const r = await checkoutApi.placeOrder(body, idemKey.current);
      const num = r.order.number.replace('#', '');
      // Guests come back from the payment page without ?email=; remember it for the 43/44 status lookup.
      if (guest) { try { sessionStorage.setItem(`aop_order_email:${num}`, body.email); } catch { /* storage unavailable */ } }
      if (followPaymentAction(r.paymentAction)) return;
      // card: the bank could not be reached (outcome unknown → pending) or refused to start (failed → retry page)
      const page = r.paymentAction && r.paymentAction.type === 'pending' ? 'pending' : r.paymentAction && r.paymentAction.type === 'failed' ? 'failed' : 'success';
      navigate(href(`/checkout/${page}/${num}${guest ? `?email=${encodeURIComponent(body.email)}` : ''}`));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PRICING_CHANGED') { setError(t('checkout.pricingChanged')); idemKey.current = newIdempotencyKey(); refetch(); }
      else if (e instanceof ApiError && e.code === 'POLICY_CHANGED') { setAccepted(false); setConsentError(t('legal.changed')); idemKey.current = newIdempotencyKey(); refresh().catch(() => {}); }
      else if (e instanceof ApiError && e.code === 'TERMS_NOT_PUBLISHED') setError(t('legal.unavailable'));
      else if (!form.applyServerErrors(e)) setError(e.message || t('common.error'));
    } finally { setPlacing(false); }
  });

  const total = cart.totals.total;
  return (
    <>
      <Seo title={t('checkout.title')} />
      <div className={`container ${s.layout} ${s.layoutCo}`}>
        <form className={s.co} onSubmit={submit} noValidate>
          <h1 className={s.coTitle}>{t('checkout.title')}</h1>
          <ol className={s.steps} aria-label={t('checkout.stepsLabel')}>
            <li aria-current="step">{t('checkout.step1')}</li><li>{t('checkout.step2')}</li><li>{t('checkout.step3')}</li>
          </ol>
          <section className={s.block}>
            <p className="eyebrow">{t('checkout.deliveryDetails')}</p>
            <div className={s.fields}>
              <Input label={t('form.firstName')} autoComplete="given-name" {...form.bind('firstName')} />
              <Input label={t('form.lastName')} autoComplete="family-name" {...form.bind('lastName')} />
              <Input className={s.full} label={t('form.phone')} type="tel" autoComplete="tel" {...form.bind('phone')} />
              {guest && <Input className={s.full} label={t('checkout.emailGuest')} type="email" autoComplete="email" {...form.bind('email')} />}
              {needsAddress && <Input className={s.full} label={t('form.address')} autoComplete="street-address" {...form.bind('addressLine')} />}
              {needsAddress && <Input className={s.full} label={t('form.city')} autoComplete="address-level2" {...form.bind('city')} />}
            </div>
            <div className={s.radios} role="radiogroup">
              {methods.map((m) => <Radio key={m.id} name="delivery" value={m.id} checked={delivery && m.id === delivery.id} onChange={setDeliveryId} label={`${m.name}${m.price_amd ? ` · ${formatAmd(m.price_amd)}` : ''}`} />)}
            </div>
          </section>
          <section className={s.block}>
            <p className="eyebrow">{t('checkout.paymentMethod')}</p>
            <div className={s.payList} role="radiogroup">
              {total > 0 && payments.map((p) => (
                <div key={p.method} className={s.pay} data-checked={pay === p.method} data-testid={`pay-${p.method}`}>
                  <Radio name="payment" value={p.method} checked={pay === p.method} onChange={setPayment} label={t(`checkout.${p.method}`)} />
                </div>
              ))}
            </div>
            {total > 0 && !payments.length && <div style={{ marginTop: 12 }}><Alert>{t('checkout.noMethods')}</Alert></div>}
            <PaymentLogos className={s.logos} />
            {pay === 'card' && <p className={s.note}>{t('checkout.cardSecureNote')}</p>}
            {(pay === 'card' || pay === 'idram') && total > 0 && <p className={s.note} data-testid="redirect-note">{t('checkout.redirectNote')}</p>}
            <p className={s.note} data-testid="currency-note">{t('checkout.currencyNote')}</p>
            {business.legalName && business.address && <p className={s.note} data-testid="merchant-note">{t('checkout.merchant', { name: business.legalName, address: business.address })}</p>}
            {wrapOption && <div className={s.wrapRow}><Checkbox checked={allWrapped} disabled={busy} onChange={toggleWrap} label={`${t('checkout.giftWrap')} (+${formatAmd(wrapOption.price_amd)})`} /></div>}
          </section>
          <LegalConsent set="order" checked={accepted} onChange={(v) => { setAccepted(v); if (v) setConsentError(null); }} error={consentError} />
          {error && <div style={{ marginTop: 20 }}><Alert>{error}</Alert></div>}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
        <OrderSummary cart={cart} variant="checkout" onChanged={refetch} cta={
          <Button variant="checkout" block loading={placing} disabled={busy || (total > 0 && !pay)} onClick={submit} data-testid="place-order">{t(pay === 'cod' || total === 0 ? 'checkout.placeOrder' : 'checkout.pay')}</Button>
        } />
      </div>
    </>
  );
}

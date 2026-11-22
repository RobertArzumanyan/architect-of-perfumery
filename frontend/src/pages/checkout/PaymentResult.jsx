/**
 * 43 Payment success / 44 Payment failed / payment cancelled / payment pending.
 * The URL is only a hint: the page shows what the SERVER knows (the server verifies every card payment with the
 * bank), polling while the bank has not confirmed yet. A pending payment is never shown as failed or successful.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import s from './checkout.module.css';
import Seo from '../../components/layout/Seo';
import { Button, Icon, LoadingState, ErrorState, Alert } from '../../components/ui';
import { checkoutApi } from '../../services/endpoints';
import { invalidate } from '../../hooks/useApi';
import { useAuth } from '../../store/AuthContext';
import { useTheme } from '../../store/ThemeContext';
import { useI18n } from '../../i18n';

const POLL_MS = 3000;
const POLL_MAX = 20; // ~1 minute, then the page offers "Check again"
const OPEN = ['created', 'pending', 'processing'];

/** What to show, derived only from the server's order/payment status. */
export function viewFor(status) {
  if (!status) return 'loading';
  const pm = status.paymentMethod;
  if (status.paymentStatus === 'paid' || pm === 'cod' || pm === 'gift_card_only' || status.paymentStatus === 'refunded' || status.paymentStatus === 'partially_refunded') return 'success';
  const last = status.lastPayment && status.lastPayment.status;
  if (status.status === 'pending_payment' && (!last || OPEN.includes(last))) return 'pending';
  if (status.status === 'needs_attention') return 'pending';
  if (last === 'cancelled' && status.status === 'pending_payment') return 'cancelled';
  return 'failed';
}

export default function PaymentResult() {
  const { number } = useParams();
  const [params] = useSearchParams();
  const email = params.get('email') || (() => { try { return sessionStorage.getItem(`aop_order_email:${number}`) || undefined; } catch { return undefined; } })();
  const { t, href } = useI18n();
  const { user } = useAuth();
  const { bootstrap } = useTheme();
  const [choosing, setChoosing] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState(null);
  const [gaveUp, setGaveUp] = useState(false);
  const timer = useRef(0);

  const poll = useCallback(() => {
    let n = 0; let alive = true;
    clearTimeout(timer.current); setGaveUp(false);
    const load = () => checkoutApi.status(number, email).then((r) => {
      if (!alive) return;
      setStatus(r);
      if (viewFor(r) === 'pending' && r.paymentMethod !== 'cod') {
        if (n++ < POLL_MAX) timer.current = setTimeout(load, POLL_MS); else setGaveUp(true);
      }
    }).catch((e) => alive && setError(e));
    load();
    return () => { alive = false; clearTimeout(timer.current); };
  }, [number, email]);

  useEffect(() => { invalidate('cart'); return poll(); }, [poll]);

  if (error) return <ErrorState error={error} />;
  if (!status) return <LoadingState />;
  const view = viewFor(status);

  const retry = async (method) => {
    setRetrying(true); setRetryError(null);
    try {
      const r = await checkoutApi.retry(number, method);
      const a = r.paymentAction;
      if (a && a.type === 'redirect') window.location.assign(a.url);
      else if (a && a.type === 'form_post') {
        const f = document.createElement('form'); f.method = 'POST'; f.action = a.url;
        Object.entries(a.fields || {}).forEach(([k, v]) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); });
        document.body.appendChild(f); f.submit();
      } else { poll(); }
    } catch (e) { setRetryError(e.message); } finally { setRetrying(false); }
  };

  if (view === 'pending') {
    return (
      <div className={`container ${s.result}`} data-testid="payment-result" data-view="pending">
        <Seo title={t('pending.title')} />
        {!gaveUp && <LoadingState />}
        <h1>{t('pending.title')}</h1>
        <p>{t(gaveUp ? 'pending.textLong' : 'pending.text')}</p>
        {gaveUp && <div className={s.resultBtns}><Button block variant="secondary" onClick={() => poll()}>{t('pending.check')}</Button></div>}
      </div>
    );
  }

  const paid = view === 'success';
  const titleKey = paid ? 'success.title' : view === 'cancelled' ? 'cancelled.title' : 'failed.title';
  const text = paid
    ? (status.paymentMethod === 'cod' ? `${t('success.text', { number: status.number })}\n${t('payment.pendingCod')}` : t('success.text', { number: status.number }))
    : t(view === 'cancelled' ? 'cancelled.text' : 'failed.text');
  const canRetry = status.status === 'pending_payment';
  return (
    <div className={`container ${s.result}`} data-testid="payment-result" data-view={view}>
      <Seo title={t(titleKey)} />
      <span className={`${s.badge} ${paid ? s.ok : s.bad}`} aria-hidden="true"><Icon name={paid ? 'check' : 'close'} /></span>
      <h1>{t(titleKey)}</h1>
      <p>{text}</p>
      {retryError && <Alert>{retryError}</Alert>}
      <div className={s.resultBtns}>
        {paid ? (
          <>
            {user ? <Button block to={href(`/account/orders/${number}`)}>{t('success.viewOrder')}</Button> : null}
            <Button block variant="secondary" to={href('/shop')}>{t('success.continue')}</Button>
          </>
        ) : canRetry ? (
          <>
            <Button block loading={retrying && !choosing} onClick={() => retry()} data-testid="payment-retry">{t('failed.retry')}</Button>
            {!choosing && <Button block variant="secondary" onClick={() => setChoosing(true)}>{t('failed.otherMethod')}</Button>}
            {choosing && ((bootstrap && bootstrap.paymentMethods) || [])
              .filter((p) => p.available && p.method !== 'cod' && p.method !== status.paymentMethod)
              .map((p) => <Button key={p.method} block variant="secondary" loading={retrying} onClick={() => retry(p.method)}>{t(`checkout.${p.method}`)}</Button>)}
          </>
        ) : (
          <Button block variant="secondary" to={href('/cart')}>{t('failed.backToCart')}</Button>
        )}
      </div>
    </div>
  );
}

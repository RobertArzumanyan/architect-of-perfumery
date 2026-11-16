/**
 * 43 Payment success / 44 Payment failed. The URL is only a hint: the page trusts the server status
 * (callbacks can arrive after the browser returns), polling while the payment is still pending.
 */
import { useEffect, useState } from 'react';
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
const POLL_MAX = 20; // ~1 minute, then the page shows what the server knows

export default function PaymentResult({ outcome }) {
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

  useEffect(() => {
    let n = 0; let timer; let alive = true;
    const load = () => checkoutApi.status(number, email).then((r) => {
      if (!alive) return;
      setStatus(r);
      const pending = r.paymentStatus === 'pending' || r.paymentStatus === 'unpaid' && r.status === 'pending_payment';
      if (pending && r.paymentMethod !== 'cod' && n++ < POLL_MAX) timer = setTimeout(load, POLL_MS);
    }).catch((e) => alive && setError(e));
    load();
    invalidate('cart');
    return () => { alive = false; clearTimeout(timer); };
  }, [number, email]);

  if (error) return <ErrorState error={error} />;
  if (!status) return <LoadingState />;

  const paid = status.paymentStatus === 'paid' || status.paymentMethod === 'cod' || status.paymentMethod === 'gift_card_only';
  const failed = !paid && (status.paymentStatus === 'failed' || status.status === 'cancelled' || status.status === 'expired' || outcome === 'failed');
  const waiting = !paid && !failed;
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
      }
    } catch (e) { setRetryError(e.message); } finally { setRetrying(false); }
  };

  if (waiting) return <div className={`container ${s.result}`}><Seo title={t('payment.processing')} /><LoadingState /><p>{t('payment.waiting')}</p></div>;

  return (
    <div className={`container ${s.result}`}>
      <Seo title={t(paid ? 'success.title' : 'failed.title')} />
      <span className={`${s.badge} ${paid ? s.ok : s.bad}`} aria-hidden="true"><Icon name={paid ? 'check' : 'close'} /></span>
      <h1>{t(paid ? 'success.title' : 'failed.title')}</h1>
      <p>{paid ? (status.paymentMethod === 'cod' ? `${t('success.text', { number: status.number })}\n${t('payment.pendingCod')}` : t('success.text', { number: status.number })) : t('failed.text')}</p>
      {retryError && <Alert>{retryError}</Alert>}
      <div className={s.resultBtns}>
        {paid ? (
          <>
            {user ? <Button block to={href(`/account/orders/${number}`)}>{t('success.viewOrder')}</Button> : null}
            <Button block variant="secondary" to={href('/shop')}>{t('success.continue')}</Button>
          </>
        ) : (
          <>
            <Button block loading={retrying && !choosing} onClick={() => retry()}>{t('failed.retry')}</Button>
            {!choosing && <Button block variant="secondary" onClick={() => setChoosing(true)}>{t('failed.otherMethod')}</Button>}
            {choosing && ((bootstrap && bootstrap.paymentMethods) || [])
              .filter((p) => p.available && p.method !== 'cod' && p.method !== status.paymentMethod)
              .map((p) => <Button key={p.method} block variant="secondary" loading={retrying} onClick={() => retry(p.method)}>{t(`checkout.${p.method}`)}</Button>)}
          </>
        )}
      </div>
    </div>
  );
}

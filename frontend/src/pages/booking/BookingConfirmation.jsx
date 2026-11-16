/** 18 Booking confirmation (+ .ics "Add to calendar", cancel for the owner). */
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import s from './booking.module.css';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { Button, Icon, LoadingState, ErrorState, Alert } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { bookingApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';
import { formatLongDate, formatTime } from '../../utils/format';

export default function BookingConfirmation() {
  const { ref } = useParams();
  const [params] = useSearchParams();
  const email = params.get('email') || undefined;
  const { t, href, locale } = useI18n();
  const { data: b, error, refetch } = useApi(`booking:${ref}`, () => bookingApi.byRef(ref, email));
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!b) return <LoadingState />;
  const cancelled = b.status === 'cancelled';
  const cancel = async () => {
    setCancelling(true); setCancelError(null);
    try { await bookingApi.cancel(ref, email); invalidate(`booking:${ref}`); invalidate('booking:'); } catch (e) { setCancelError(e.message); } finally { setCancelling(false); }
  };
  return (
    <>
      <Seo title={t('booking.confirmTitle')} />
      <PageTitle eyebrow={t('booking.eyebrow')} title={t('booking.confirmTitle')} />
      <div className="container">
        <div className={s.confirm}>
          <span className={s.check} aria-hidden="true"><Icon name={cancelled ? 'close' : 'check'} /></span>
          <h2>{cancelled ? t('booking.cancelled') : t('booking.confirmed')}</h2>
          <dl className={s.rows}>
            <div><dt>{t('booking.date')}</dt><dd>{formatLongDate(b.startsAt, locale)}</dd></div>
            <div><dt>{t('booking.time')}</dt><dd>{formatTime(b.startsAt)}</dd></div>
            <div><dt>{t('booking.participants')}</dt><dd>{b.participants}</dd></div>
            <div><dt>{t('booking.reference')}</dt><dd>{b.ref}</dd></div>
          </dl>
          {cancelError && <Alert>{cancelError}</Alert>}
          <div className={s.btns}>
            {!cancelled && <Button block onClick={() => { window.location.href = bookingApi.icsUrl(ref, email); }}>{t('booking.addToCalendar')}</Button>}
            <Button block variant="secondary" to={href('/')}>{t('booking.backToSite')}</Button>
            {!cancelled && <button type="button" className="muted" style={{ marginTop: 8, fontSize: 13, textDecoration: 'underline' }} disabled={cancelling} onClick={cancel}>{t('booking.cancel')}</button>}
          </div>
        </div>
      </div>
    </>
  );
}

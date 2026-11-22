/**
 * 18 Booking confirmation: shown only for a booking the API has stored (loaded by its reference).
 * Status-aware: pending ("request received"), confirmed, completed, cancelled. ".ics" download and
 * customer cancellation (with an inline confirmation step) for active bookings.
 */
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import s from './booking.module.css';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { Button, LoadingState, ErrorState, Alert, StatusBadge } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { bookingApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';
import { formatLongDate, formatTime } from '../../utils/format';
import { BOOKING_TONE, isActiveBooking } from './status';

function Seal({ tone }) {
  return (
    <div className={s.seal} data-tone={tone} aria-hidden="true">
      <svg viewBox="0 0 76 76">
        <circle className={s.sealRing} cx="38" cy="38" r="36" />
        {tone === 'danger' ? <path className={s.sealMark} d="M28 28 L48 48 M48 28 L28 48" /> : <path className={s.sealMark} d="M26 39 L34 47 L51 30" />}
      </svg>
    </div>
  );
}

export default function BookingConfirmation() {
  const { ref } = useParams();
  const [params] = useSearchParams();
  const email = params.get('email') || undefined;
  const { t, href, locale } = useI18n();
  const { data: b, error, refetch } = useApi(`booking:${ref}`, () => bookingApi.byRef(ref, email), { staleMs: 0 });
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [copied, setCopied] = useState(false);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!b) return <LoadingState />;
  const active = isActiveBooking(b.status);
  const cancelled = b.status === 'cancelled';
  const title = b.status === 'pending' ? t('booking.receivedTitle') : b.status === 'confirmed' ? t('booking.confirmed')
    : cancelled ? t('booking.cancelled') : b.status === 'completed' ? t('booking.completedTitle') : t(`bookingStatus.${b.status}`);
  const lead = b.status === 'pending' ? t('booking.receivedText', { name: b.firstName || '' }) : b.status === 'confirmed' ? t('booking.confirmedText') : null;
  const cancel = async () => {
    setCancelling(true); setCancelError(null);
    try { await bookingApi.cancel(ref, email); setAsking(false); invalidate(`booking:${ref}`); invalidate('booking:avail:'); invalidate('booking:slots:'); invalidate('account:bookings'); }
    catch (e) { setCancelError(e.message); } finally { setCancelling(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(b.ref); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable */ }
  };
  return (
    <>
      <Seo title={t('booking.confirmTitle')} />
      <PageTitle eyebrow={t('booking.eyebrow')} title={t('booking.confirmTitle')} />
      <div className="container">
        <section className={`${s.card} ${s.confirm}`} aria-labelledby="bk-done-title">
          <Seal tone={cancelled ? 'danger' : 'success'} />
          <h2 id="bk-done-title" role="status">{title}</h2>
          {lead && <p className={s.lead}>{lead}</p>}
          <div className={s.badgeRow}><StatusBadge tone={BOOKING_TONE[b.status]}>{t(`bookingStatus.${b.status}`)}</StatusBadge></div>
          <div className={s.refBox}>
            <div>
              <small>{t('booking.reference')}</small>
              <strong data-testid="booking-ref">{b.ref}</strong>
              <p>{t('booking.referenceHint')}</p>
            </div>
            <button type="button" className={s.copyBtn} onClick={copy} aria-live="polite">{copied ? t('booking.copied') : t('booking.copy')}</button>
          </div>
          <dl className={s.rows}>
            <div><dt>{t('booking.date')}</dt><dd>{formatLongDate(b.startsAt, locale)}</dd></div>
            <div><dt>{t('booking.time')}</dt><dd>{formatTime(b.startsAt)} – {formatTime(b.endsAt)}</dd></div>
            <div><dt>{t('booking.participants')}</dt><dd>{b.participants}</dd></div>
            <div><dt>{t('booking.statusLabel')}</dt><dd>{t(`bookingStatus.${b.status}`)}</dd></div>
          </dl>
          {cancelError && <div className={s.error}><Alert>{cancelError}</Alert></div>}
          <div className={s.btns}>
            {active && <Button block onClick={() => { window.location.href = bookingApi.icsUrl(ref, email); }}>{t('booking.addToCalendar')}</Button>}
            <Button block variant="secondary" to={href('/')}>{t('booking.backToSite')}</Button>
          </div>
          {active && (
            <div className={s.cancelRow}>
              {!asking ? <button type="button" className={s.textBtn} onClick={() => setAsking(true)}>{t('booking.cancel')}</button> : (
                <>
                  <span>{t('booking.cancelAsk')}</span>
                  <button type="button" className={s.dangerBtn} disabled={cancelling} onClick={cancel}>{t('booking.cancelYes')}</button>
                  <button type="button" className={s.textBtn} disabled={cancelling} onClick={() => setAsking(false)}>{t('booking.cancelNo')}</button>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/**
 * 15 empty → 16 busy → 17 selected → contact details → 18 confirmation. Days and slots come from the server;
 * booking is transaction-safe server-side (T8) and the same Idempotency-Key is reused for retries of one attempt.
 * The contact-details step is not drawn in Figma (D38): it reuses the panel and form styles.
 */
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import s from './booking.module.css';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { Button, Input, Icon, Alert, LoadingState, QuantityStepper } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useForm, useUserPrefill } from '../../hooks/useForm';
import { bookingApi } from '../../services/endpoints';
import { newIdempotencyKey, ApiError } from '../../services/http';
import { useAuth } from '../../store/AuthContext';
import { useI18n } from '../../i18n';
import { formatMonth, formatLongDate, formatTime } from '../../utils/format';

const ymNow = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Yerevan' })); return { y: d.getFullYear(), m: d.getMonth() + 1 }; };
const pad = (n) => String(n).padStart(2, '0');

function Calendar({ ym, setYm, days, selected, onSelect }) {
  const { t, locale } = useI18n();
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // Monday-first week (Figma)
  const count = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const state = Object.fromEntries((days || []).map((d) => [d.date.slice(0, 10), d.state]));
  const now = ymNow();
  const isCurrent = ym.y === now.y && ym.m === now.m;
  const shift = (k) => { const d = new Date(Date.UTC(ym.y, ym.m - 1 + k, 1)); setYm({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }); };
  return (
    <div className={s.cal}>
      <div className={s.calHead}>
        <button type="button" onClick={() => shift(-1)} disabled={isCurrent} aria-label={t('booking.prevMonth')}><Icon name="chevronLeft" /></button>
        <h2 aria-live="polite">{formatMonth(ym.y, ym.m, locale)}</h2>
        <button type="button" onClick={() => shift(1)} aria-label={t('booking.nextMonth')}><Icon name="chevronRight" /></button>
      </div>
      <div className={s.week} aria-hidden="true">{t('booking.weekdays').split(',').map((w) => <span key={w}>{w}</span>)}</div>
      <div className={s.days} role="grid">
        {Array.from({ length: offset }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const date = `${ym.y}-${pad(ym.m)}-${pad(i + 1)}`;
          const st = state[date] || 'unavailable';
          return (
            <button key={date} type="button" className={s.day} data-state={st} aria-pressed={selected === date}
              disabled={st !== 'free'} onClick={() => onSelect(date)} aria-label={`${formatLongDate(`${date}T12:00:00+04:00`, locale)} · ${t(`booking.legend.${st}`)}`}>{i + 1}</button>
          );
        })}
      </div>
      <div className={s.legend}>
        <span><i style={{ background: '#eef3ef' }} />{t('booking.legend.free')}</span>
        <span><i style={{ background: '#eceae4' }} />{t('booking.legend.busy')}</span>
        <span><i style={{ background: 'var(--c-primary)' }} />{t('booking.legend.selected')}</span>
        <span><i style={{ border: '1px solid var(--c-input-border)' }} />{t('booking.legend.unavailable')}</span>
      </div>
    </div>
  );
}

export default function Booking() {
  const { t, href, locale } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ym, setYm] = useState(ymNow);
  const [date, setDate] = useState(null);
  const [slotId, setSlotId] = useState(null);
  const [step, setStep] = useState('pick');
  const [participants, setParticipants] = useState(1);
  const [error, setError] = useState(null);
  const key = useRef(newIdempotencyKey());
  const month = `${ym.y}-${pad(ym.m)}`;
  const { data: avail } = useApi(`booking:avail:${month}`, () => bookingApi.availability(month));
  const { data: daySlots, refetch: refetchSlots } = useApi(date ? `booking:slots:${date}` : null, () => bookingApi.slots(date));
  const free = (avail && avail.days.filter((d) => d.state === 'free').length) || 0;
  const busyMonth = avail && avail.days.length > 0 && free <= Math.ceil(avail.days.length / 4);
  const slot = daySlots && daySlots.slots.find((x) => x.id === slotId);
  const form = useForm(useMemo(() => z.object({
    firstName: z.string().trim().min(1, 'validation.required'), lastName: z.string().trim().min(1, 'validation.required'),
    phone: z.string().trim().min(5, 'validation.phone'), email: z.string().trim().email('validation.email'),
  }), []), { firstName: user?.firstName || '', lastName: user?.lastName || '', phone: user?.phone || '', email: user?.email || '' });
  useUserPrefill(form, user);

  const title = date ? 'booking.titleSelected' : busyMonth ? 'booking.titleBusy' : 'booking.titleEmpty';
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      const r = await bookingApi.book({ slotId, participants, ...v }, key.current);
      navigate(href(`/booking/confirmation/${r.ref}${user ? '' : `?email=${encodeURIComponent(v.email)}`}`));
    } catch (e) {
      if (e instanceof ApiError && ['SLOT_FULL', 'SLOT_TOO_SOON', 'SLOT_NOT_FOUND'].includes(e.code)) { setError(t('booking.slotTaken')); setSlotId(null); setStep('pick'); key.current = newIdempotencyKey(); refetchSlots(); }
      else if (!form.applyServerErrors(e)) setError(e.message);
    }
  });

  return (
    <>
      <Seo title={t(title)} />
      <PageTitle eyebrow={t('booking.eyebrow')} title={t(title)} />
      <div className={`container ${s.layout}`}>
        <Calendar ym={ym} setYm={(v) => { setYm(v); setDate(null); setSlotId(null); }} days={avail && avail.days} selected={date} onSelect={(d) => { setDate(d); setSlotId(null); setStep('pick'); }} />
        <aside className={s.panel} aria-live="polite">
          {error && <Alert>{error}</Alert>}
          {!date && (<><h3>{busyMonth ? t('booking.pickFreeDay') : t('booking.pickDay')}</h3><p className={s.panelText}>{busyMonth ? t('booking.almostFull') : t('booking.pickDayText')}</p></>)}
          {date && step === 'pick' && (
            <>
              <h3>{formatLongDate(`${date}T12:00:00+04:00`, locale)}</h3>
              <h4>{t('booking.pickTime')}</h4>
              {!daySlots ? <LoadingState /> : (
                <div className={s.slots}>
                  {daySlots.slots.map((x) => <button key={x.id} type="button" className={s.slot} disabled={!x.available} aria-pressed={slotId === x.id} onClick={() => setSlotId(x.id)}>{formatTime(x.startsAt)}</button>)}
                </div>
              )}
            </>
          )}
          {date && step === 'details' && slot && (
            <form onSubmit={submit} noValidate>
              <h3>{formatLongDate(slot.startsAt, locale)} · {formatTime(slot.startsAt)}</h3>
              <h4>{t('booking.yourDetails')}</h4>
              <div className={s.fields}>
                <Input label={t('form.firstName')} autoComplete="given-name" {...form.bind('firstName')} />
                <Input label={t('form.lastName')} autoComplete="family-name" {...form.bind('lastName')} />
                <Input label={t('form.phone')} type="tel" autoComplete="tel" {...form.bind('phone')} />
                <Input label={t('form.email')} type="email" autoComplete="email" {...form.bind('email')} />
                <span className="muted" style={{ fontSize: 13, fontWeight: 500, color: 'var(--c-text)' }}>{t('booking.participants')}</span>
                <QuantityStepper value={participants} onChange={setParticipants} max={(daySlots && Math.min(daySlots.maxParticipants, slot.remaining)) || 1} />
              </div>
            </form>
          )}
          <div className={s.panelFoot}>
            {step === 'pick'
              ? <Button block disabled={!slotId} onClick={() => setStep('details')}>{t('booking.continue')}</Button>
              : <Button block loading={form.submitting} onClick={submit}>{t('booking.confirm')}</Button>}
          </div>
        </aside>
      </div>
    </>
  );
}

/**
 * Shared booking section ("ԱՄՐԱԳՐՈՒՄ — Ամրագրեք ձեր այցը"): date → time → details.
 *
 * Days and slots come from the server (the studio's availability rules, Asia/Yerevan time). The booking request is
 * stored server-side as "pending" with its seats held (transaction-safe, T8); the confirmation page is only shown after
 * the API has answered 201. One Idempotency-Key is used per attempt: it is kept for a retry after a network failure
 * (the server may already have saved it — the retry then replays the same answer) and renewed after any definitive
 * answer, so correcting a field and resubmitting is never rejected as "already sent with different data".
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import s from './booking.module.css';
import { Button, Input, Icon, Alert, QuantityStepper, Skeleton } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { useForm, useUserPrefill } from '../../hooks/useForm';
import { bookingApi } from '../../services/endpoints';
import { newIdempotencyKey, ApiError } from '../../services/http';
import { useAuth } from '../../store/AuthContext';
import { LegalConsent, useAcceptance } from '../../components/legal/Legal';
import { useI18n } from '../../i18n';
import { formatMonth, formatLongDate, formatTime, formatAmd, cx } from '../../utils/format';
import { useTheme } from '../../store/ThemeContext';

const TZ = 'Asia/Yerevan';
const pad = (n) => String(n).padStart(2, '0');
/** Today in the studio's time zone, as { y, m, d, iso }. */
function todayYerevan() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, iso: `${p.year}-${p.month}-${p.day}` };
}
const hourYerevan = (iso) => +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date(iso));
const noonOf = (date) => `${date}T12:00:00+04:00`;
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Same rules as the API (bookings.routes.js) so most mistakes are caught before sending. */
const NAME = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;
const PHONE = /^\+?[\d\s().-]+$/;
const phoneDigits = (v) => v.replace(/\D/g, '').length;

function Steps({ current }) {
  const { t } = useI18n();
  const items = ['date', 'time', 'details'];
  const idx = items.indexOf(current);
  return (
    <ol className={s.steps} aria-label={t('booking.stepsLabel')}>
      {items.map((k, i) => (
        <li key={k} className={s.step} data-state={i < idx ? 'done' : i === idx ? 'current' : 'todo'} aria-current={i === idx ? 'step' : undefined}>
          <span className={s.stepNum} aria-hidden="true">{i < idx ? <Icon name="checkSmall" /> : i + 1}</span>
          <span className={s.stepLabel}>{t(`booking.step.${k}`)}</span>
        </li>
      ))}
    </ol>
  );
}

function Calendar({ ym, setYm, days, loading, selected, onSelect }) {
  const { t, locale } = useI18n();
  const today = todayYerevan();
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // Monday-first week (Figma)
  const count = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const byDate = useMemo(() => Object.fromEntries((days || []).map((d) => [d.date.slice(0, 10), d])), [days]);
  const isCurrent = ym.y === today.y && ym.m === today.m;
  const shift = (k) => { const d = new Date(Date.UTC(ym.y, ym.m - 1 + k, 1)); setYm({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }); };
  const dates = Array.from({ length: count }, (_, i) => `${ym.y}-${pad(ym.m)}-${pad(i + 1)}`);
  const stateOf = (date) => (date < today.iso ? 'unavailable' : (byDate[date] && byDate[date].state) || 'unavailable');
  const enabled = dates.filter((d) => stateOf(d) === 'free');
  // Roving tabindex: one day is focusable (selected, else first free day); arrows move between free days.
  const focusTarget = selected && enabled.includes(selected) ? selected : enabled[0];
  const gridRef = useRef(null);
  const onKey = (e, date) => {
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next = null;
    if (moves[e.key] != null) {
      const step = moves[e.key];
      for (let d = addDays(date, step); d.slice(0, 7) === date.slice(0, 7); d = addDays(d, step)) { if (stateOf(d) === 'free') { next = d; break; } }
      if (!next && Math.abs(step) === 1) { for (let d = addDays(date, step * 7); d.slice(0, 7) === date.slice(0, 7); d = addDays(d, step)) { if (stateOf(d) === 'free') { next = d; break; } } }
    } else if (e.key === 'Home') next = enabled[0];
    else if (e.key === 'End') next = enabled[enabled.length - 1];
    if (next) { e.preventDefault(); gridRef.current?.querySelector(`[data-date="${next}"]`)?.focus(); }
  };
  return (
    <section className={s.card} aria-labelledby="bk-cal-title">
      <header className={s.cardHead}>
        <div>
          <p className={s.kicker}><span>01</span>{t('booking.step.date')}</p>
          <h2 id="bk-cal-title" className={s.cardTitle}>{t('booking.calendarTitle')}</h2>
        </div>
        <div className={s.monthNav}>
          {!isCurrent && <button type="button" className={s.todayLink} onClick={() => setYm({ y: today.y, m: today.m })}>{t('booking.today')}</button>}
          <button type="button" className={s.navBtn} onClick={() => shift(-1)} disabled={isCurrent} aria-label={t('booking.prevMonth')}><Icon name="chevronLeft" /></button>
          <span className={s.monthName} aria-live="polite">{formatMonth(ym.y, ym.m, locale)}</span>
          <button type="button" className={s.navBtn} onClick={() => shift(1)} aria-label={t('booking.nextMonth')}><Icon name="chevronRight" /></button>
        </div>
      </header>
      <div className={s.week} aria-hidden="true">{t('booking.weekdays').split(',').map((w) => <span key={w}>{w}</span>)}</div>
      <div className={s.days} role="grid" aria-labelledby="bk-cal-title" aria-describedby="bk-cal-hint" aria-busy={loading || undefined} ref={gridRef} key={`${ym.y}-${ym.m}`}>
        {Array.from({ length: offset }, (_, i) => <span key={`e${i}`} className={s.dayBlank} aria-hidden="true" />)}
        {dates.map((date, i) => {
          const st = loading ? 'loading' : stateOf(date);
          const info = byDate[date];
          const isSel = selected === date;
          return (
            <button key={date} type="button" data-date={date} className={s.day} data-state={st} data-today={date === today.iso || undefined}
              aria-pressed={isSel} disabled={st !== 'free'} tabIndex={date === focusTarget ? 0 : -1}
              onClick={() => onSelect(date)} onKeyDown={(e) => onKey(e, date)}
              aria-label={`${formatLongDate(noonOf(date), locale)} · ${t(`booking.legend.${st === 'loading' ? 'unavailable' : st}`)}`}>
              <span className={s.dayNum}>{i + 1}</span>
              {st === 'free' && info && <span className={s.dayMeta}>{t('booking.freeCount', { n: info.freeSlots })}</span>}
            </button>
          );
        })}
      </div>
      <p id="bk-cal-hint" className="sr-only">{t('booking.calendarHint')}</p>
      <div className={s.legend}>
        <span><i data-k="free" />{t('booking.legend.free')}</span>
        <span><i data-k="busy" />{t('booking.legend.busy')}</span>
        <span><i data-k="selected" />{t('booking.legend.selected')}</span>
        <span><i data-k="unavailable" />{t('booking.legend.unavailable')}</span>
      </div>
    </section>
  );
}

function TimeSlots({ date, data, error, onRetry, slotId, onSelect, duration }) {
  const { t, locale } = useI18n();
  const groups = useMemo(() => {
    const g = { morning: [], afternoon: [], evening: [] };
    (data ? data.slots : []).forEach((x) => { const h = hourYerevan(x.startsAt); g[h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'].push(x); });
    return Object.entries(g).filter(([, v]) => v.length);
  }, [data]);
  const anyFree = data && data.slots.some((x) => x.available);
  return (
    <section className={cx(s.card, s.timesCard)} aria-labelledby="bk-times-title" data-empty={!date || undefined}>
      <header className={s.cardHead}>
        <div>
          <p className={s.kicker}><span>02</span>{t('booking.step.time')}</p>
          <h2 id="bk-times-title" className={s.cardTitle}>{date ? formatLongDate(noonOf(date), locale) : t('booking.timesTitle')}</h2>
        </div>
        {date && duration && <p className={s.cardHint}>{t('booking.timesHint', { duration })}</p>}
      </header>
      {!date && <p className={s.placeholder}><Icon name="calendar" />{t('booking.pickDayFirst')}</p>}
      {date && error && <Alert>{error.message} <button type="button" className={s.inlineLink} onClick={onRetry}>{t('common.retry')}</button></Alert>}
      {date && !error && !data && <div className={s.slotSkeleton}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} style={{ height: 64 }} />)}</div>}
      {date && data && !anyFree && <p className={s.placeholder}>{t('booking.noTimes')}</p>}
      {date && data && anyFree && groups.map(([period, list]) => (
        <div key={period} className={s.period}>
          <h3 className={s.periodTitle}>{t(`booking.period.${period}`)}</h3>
          <div className={s.slots} role="group" aria-label={t(`booking.period.${period}`)}>
            {list.map((x) => (
              <button key={x.id} type="button" className={s.slot} disabled={!x.available} aria-pressed={slotId === x.id} onClick={() => onSelect(x.id)}>
                <span className={s.slotTime}>{formatTime(x.startsAt)}<small> – {formatTime(x.endsAt)}</small></span>
                <span className={s.slotMeta}>{!x.available ? t('booking.slotBusy') : x.remaining === 1 ? t('booking.seatLeft') : t('booking.seatsLeft', { n: x.remaining })}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** Server validation details → field errors (i18n keys). */
function serverFieldErrors(err) {
  if (!err || err.code !== 'VALIDATION_FAILED' || !Array.isArray(err.details)) return null;
  const out = {};
  for (const d of err.details) {
    if (out[d.path]) continue;
    if (d.message === 'phone' || (d.path === 'phone' && d.code !== 'too_big')) out[d.path] = 'validation.phone';
    else if (d.message === 'name') out[d.path] = 'validation.name';
    else if (d.path === 'email') out[d.path] = 'validation.email';
    else out[d.path] = `validation.${d.code}`;
  }
  return out;
}

/**
 * The complete booking experience (steps, calendar, times, details, submission, error handling) as one component.
 * Used by /booking and by the Laboratory page so both locations share one design, one API flow and one Admin Panel.
 * `id` is the anchor of the section (e.g. "request" on the Laboratory page, used by "#request" links).
 */
export default function BookingSection({ id, className }) {
  const { t, href, locale } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ym, setYm] = useState(() => { const d = todayYerevan(); return { y: d.y, m: d.m }; });
  const [date, setDate] = useState(null);
  const [slotId, setSlotId] = useState(null);
  const [participants, setParticipants] = useState(1);
  const [error, setError] = useState(null);
  const legal = useAcceptance('booking');
  const [accepted, setAccepted] = useState(false);
  const [consentError, setConsentError] = useState(null);
  const { refresh: refreshBootstrap } = useTheme();
  const key = useRef(newIdempotencyKey());
  const inflight = useRef(false);
  const detailsRef = useRef(null);
  const month = `${ym.y}-${pad(ym.m)}`;
  const { data: services } = useApi('booking:services', () => bookingApi.services());
  const { data: avail, error: availError, refetch: refetchAvail } = useApi(`booking:avail:${month}`, () => bookingApi.availability(month), { staleMs: 15_000 });
  const slotsQ = useApi(date ? `booking:slots:${date}` : null, () => bookingApi.slots(date), { staleMs: 0 });
  const daySlots = slotsQ.data && slotsQ.data.date === date ? slotsQ.data : null;
  const slot = daySlots && daySlots.slots.find((x) => x.id === slotId && x.available);
  const service = services && services.items && services.items[0];
  const duration = (daySlots && daySlots.durationMin) || (service && service.duration_min) || 90;
  const maxGuests = slot ? Math.max(1, Math.min(daySlots.maxParticipants, slot.remaining)) : (service && service.max_participants) || 1;

  const form = useForm(useMemo(() => z.object({
    firstName: z.string().trim().min(1, 'validation.required').max(100, 'validation.too_big').refine((v) => !v || NAME.test(v), 'validation.name'),
    lastName: z.string().trim().min(1, 'validation.required').max(100, 'validation.too_big').refine((v) => !v || NAME.test(v), 'validation.name'),
    phone: z.string().trim().min(1, 'validation.required').refine((v) => !v || (PHONE.test(v) && phoneDigits(v) >= 8 && phoneDigits(v) <= 15), 'validation.phone'),
    email: z.string().trim().min(1, 'validation.required').refine((v) => !v || z.string().email().safeParse(v).success, 'validation.email'),
    notes: z.string().trim().max(1000, 'validation.too_big'),
  }), []), { firstName: user?.firstName || '', lastName: user?.lastName || '', phone: user?.phone || '', email: user?.email || '', notes: '' });
  useUserPrefill(form, user);

  // Keep the guest count inside what the chosen time still allows.
  useEffect(() => { if (participants > maxGuests) setParticipants(maxGuests); }, [maxGuests, participants]);
  const pickDate = (d) => { setDate(d); setSlotId(null); setError(null); };
  const pickSlot = (id) => {
    setSlotId(id); setError(null);
    if (window.matchMedia && window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };
  const refreshAvailability = () => { invalidate('booking:avail:'); invalidate('booking:slots:'); };

  const submit = form.handleSubmit(async (v) => {
    if (inflight.current || !slot) return; // duplicate clicks / Enter presses while a request is running
    if (legal.termsPublished && !accepted) { setConsentError(t('legal.required')); return; }
    inflight.current = true;
    setError(null); setConsentError(null);
    try {
      const r = await bookingApi.book({ slotId: slot.id, participants, firstName: v.firstName, lastName: v.lastName, phone: v.phone, email: v.email, ...(v.notes ? { notes: v.notes } : {}),
        ...(legal.termsPublished ? { legal: { accept: true, versions: legal.versions } } : {}) }, key.current);
      if (!r || !r.ref) throw new ApiError(500, null); // never show success without a stored booking
      key.current = newIdempotencyKey();
      refreshAvailability();
      navigate(href(`/booking/confirmation/${r.ref}${user ? '' : `?email=${encodeURIComponent(v.email)}`}`));
    } catch (e) {
      const network = !(e instanceof ApiError) || e.status === 0;
      if (!network) key.current = newIdempotencyKey(); // a definitive answer: the next attempt is a new request
      if (network) setError(t('booking.error.network'));
      else if (['SLOT_FULL', 'SLOT_TOO_SOON', 'SLOT_NOT_FOUND'].includes(e.code)) { setError(t('booking.slotTaken')); setSlotId(null); refreshAvailability(); }
      else if (e.code === 'POLICY_CHANGED') { setAccepted(false); setConsentError(t('legal.changed')); refreshBootstrap().catch(() => {}); }
      else if (e.code === 'TERMS_NOT_PUBLISHED') setError(t('legal.unavailable'));
      else if (e.code === 'BOOKING_DUPLICATE') setError(t('booking.error.duplicate', { ref: (e.details && e.details.ref) || '—' }));
      else if (e.code === 'VALIDATION_FAILED') { form.setErrors(serverFieldErrors(e) || {}); setError(t('booking.error.validation')); }
      else if (e.status === 503) setError(t('booking.error.unavailable'));
      else if (e.status >= 500) setError(t('booking.error.server'));
      else setError(e.message || t('booking.error.server'));
    } finally {
      inflight.current = false;
    }
  });

  const step = !date ? 'date' : !slot ? 'time' : 'details';
  const busy = form.submitting;
  const notes = form.values.notes || '';
  return (
    <div id={id} className={cx('container', s.wrap, className)} data-cms-section="booking">
      <Steps current={step} />
      {availError && <Alert>{availError.message} <button type="button" className={s.inlineLink} onClick={refetchAvail}>{t('common.retry')}</button></Alert>}
      <div className={s.layout}>
        <div className={s.main}>
          <Calendar ym={ym} setYm={(v) => { setYm(v); }} days={avail && avail.month === month ? avail.days : null} loading={!avail || avail.month !== month} selected={date} onSelect={pickDate} />
          <TimeSlots date={date} data={daySlots} error={slotsQ.error} onRetry={slotsQ.refetch} slotId={slot ? slot.id : null} onSelect={pickSlot} duration={duration} />
        </div>
        <aside className={s.aside} ref={detailsRef}>
          <form className={cx(s.card, s.panel)} onSubmit={submit} noValidate aria-labelledby="bk-sum-title" aria-busy={busy || undefined}>
            <p className={s.kicker}><span>03</span>{t('booking.step.details')}</p>
            <h2 id="bk-sum-title" className={s.cardTitle}>{t('booking.summaryTitle')}</h2>
            <dl className={s.summary}>
              <div><dt>{t('booking.date')}</dt><dd data-empty={!date || undefined}>{date ? formatLongDate(noonOf(date), locale) : t('booking.notSelected')}</dd></div>
              <div><dt>{t('booking.time')}</dt><dd data-empty={!slot || undefined}>{slot ? `${formatTime(slot.startsAt)} – ${formatTime(slot.endsAt)}` : t('booking.notSelected')}</dd></div>
              <div><dt>{t('booking.duration')}</dt><dd>{t('booking.minutes', { n: duration })}</dd></div>
              {service && service.visit_price_amd != null && <div><dt>{t('booking.price')}</dt><dd data-testid="booking-price">{service.visit_price_amd > 0 ? formatAmd(service.visit_price_amd) : t('booking.free')}</dd></div>}
            </dl>
            <fieldset className={s.fields} disabled={busy}>
              <legend className="sr-only">{t('booking.yourDetails')}</legend>
              <div className={s.row2}>
                <Input label={t('form.firstName')} autoComplete="given-name" maxLength={100} required {...form.bind('firstName')} placeholder="" />
                <Input label={t('form.lastName')} autoComplete="family-name" maxLength={100} required {...form.bind('lastName')} placeholder="" />
              </div>
              <Input label={t('form.phone')} type="tel" inputMode="tel" autoComplete="tel" maxLength={40} required {...form.bind('phone')} placeholder={t('booking.phonePlaceholder')} />
              <Input label={t('form.email')} type="email" inputMode="email" autoComplete="email" maxLength={254} required {...form.bind('email')} placeholder="name@example.com" />
              <div className={s.guests}>
                <div>
                  <span className={s.guestsLabel} id="bk-guests">{t('booking.guests')}</span>
                  <span className={s.guestsHint}>{t('booking.guestsHint', { n: maxGuests })}</span>
                </div>
                <div role="group" aria-labelledby="bk-guests"><QuantityStepper value={participants} onChange={setParticipants} max={maxGuests} size="sm" disabled={busy} /></div>
              </div>
              <div className={s.notes}>
                <Input label={t('booking.notes')} multiline rows={3} maxLength={1000} {...form.bind('notes')} placeholder={t('booking.notesPlaceholder')} />
                <span className={s.counter} aria-hidden="true">{notes.length}/1000</span>
              </div>
            </fieldset>
            <LegalConsent set="booking" checked={accepted} onChange={(v) => { setAccepted(v); if (v) setConsentError(null); }} error={consentError} testid="booking-consent" />
            {error && <div className={s.error}><Alert>{error}</Alert></div>}
            <Button type="submit" block className={s.submit} loading={busy} disabled={!slot || busy} aria-describedby="bk-note">
              {slot ? t('booking.submit') : t('booking.chooseTimeFirst')}
            </Button>
            {busy && <span className="sr-only" role="status">{t('booking.submitting')}</span>}
            <p id="bk-note" className={s.note}>{t('booking.pendingNote')}</p>
          </form>
        </aside>
      </div>
    </div>
  );
}

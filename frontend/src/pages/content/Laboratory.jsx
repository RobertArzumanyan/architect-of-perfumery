/** 14 Perfume Laboratory — Figma 7:26577 (1440×3108) / 7:32900 (390×3654); the request form posts to /lab-requests. */
import { useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { Page, Rect, Img, Text, hs, cx, at } from './canvas/kit';
import Seo from '../../components/layout/Seo';
import { LoadingState, ErrorState } from '../../components/ui';
import { useForm, useUserPrefill } from '../../hooks/useForm';
import { useApi } from '../../hooks/useApi';
import { bookingApi, publicApi } from '../../services/endpoints';
import { newIdempotencyKey } from '../../services/http';
import { useAuth } from '../../store/AuthContext';
import { useI18n } from '../../i18n';
import labPhoto from '../../assets/figma/photos/lab.jpg';
import shelfPhoto from '../../assets/figma/photos/lab-shelf.jpg';

const STEP_X = [72, 396, 720, 1044];
/** [field, label key, desktop column 0|1, desktop row, mobile row, extra input props] */
const FIELDS = [
  ['firstName', 'form.firstName', 0, 0, 0, { autoComplete: 'given-name' }],
  ['lastName', 'form.lastName', 1, 0, 1, { autoComplete: 'family-name' }],
  ['phone', 'form.phone', 0, 1, 2, { type: 'tel', autoComplete: 'tel', placeholder: '+374 00 000000' }],
  ['email', 'form.email', 1, 1, 3, { type: 'email', autoComplete: 'email' }],
  ['preferredDate', 'lab.preferredDate', 0, 2, 4, { type: 'date' }],
  ['preferredTime', 'lab.preferredTime', 1, 2, 5, { type: 'time' }],
  ['participants', 'lab.participants', 0, 3, 6, { type: 'number', min: 1, max: 20 }],
  ['notes', 'form.notes', 1, 3, 7, { multiline: true }],
];

function RequestForm({ y, my }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const key = useRef(newIdempotencyKey());
  const form = useForm(useMemo(() => z.object({
    firstName: z.string().trim().min(1, 'validation.required'), lastName: z.string().trim().min(1, 'validation.required'),
    phone: z.string().trim().min(5, 'validation.phone'), email: z.string().trim().email('validation.email'),
    preferredDate: z.string().optional(), preferredTime: z.string().optional(),
    participants: z.coerce.number().int().min(1).max(20), notes: z.string().max(2000).optional(),
  }), []), { firstName: user?.firstName || '', lastName: user?.lastName || '', phone: user?.phone || '', email: user?.email || '', preferredDate: '', preferredTime: '', participants: 1, notes: '' });
  useUserPrefill(form, user);
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    const body = { ...v, preferredDate: v.preferredDate || undefined, preferredTime: v.preferredTime || undefined, notes: v.notes || undefined };
    try { await bookingApi.labRequest(body, key.current); setSent(true); } catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  if (sent) return <p {...at({ d: [72, y], m: [20, my, 350], f: [16, 22], className: hs.cGreen })} role="status">{t('lab.sent')}</p>;
  return (
    <form onSubmit={submit} noValidate>
      {FIELDS.map(([name, label, col, row, mrow, extra]) => {
        const dx = col ? 732 : 72; const dy = y + row * 78; const ly = my + mrow * 78;
        const b = form.bind(name);
        const { multiline, ...rest } = extra;
        const Tag = multiline ? 'textarea' : 'input';
        return (
          <div key={name}>
            <label htmlFor={`lab-${name}`} {...at({ d: [dx, dy], m: [20, ly], className: hs.fLabel })}>{t(label)}</label>
            <Tag id={`lab-${name}`} name={name} value={b.value} onChange={b.onChange} aria-invalid={!!b.error} placeholder={rest.placeholder ?? (multiline ? t('lab.notesPlaceholder') : t('form.placeholder'))}
              {...rest} {...at({ d: [dx, dy + 23, 636, multiline ? 58 : 48], m: [20, ly + 23, 350, multiline ? 110 : 48], className: hs.fInput })} />
            {b.error && <span {...at({ d: [dx, dy + 73], m: [20, ly + (multiline ? 135 : 73)], className: hs.fError })}>{t(b.error)}</span>}
          </div>
        );
      })}
      {error && <p {...at({ d: [360, y + 355], m: [20, my + 760, 350], className: hs.fError })} role="alert">{error}</p>}
      <button type="submit" disabled={form.submitting} {...at({ d: [72, y + 343, 260, 52], m: [20, my + 699, 350, 46], className: cx(hs.btn, hs.btnGreen) })}>{t('lab.submit')}</button>
    </form>
  );
}

export default function Laboratory() {
  const { locale } = useI18n();
  const { data: page, error, refetch } = useApi(`page:laboratory:${locale}`, () => publicApi.page('laboratory'));
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!page) return <LoadingState />;
  const b = page.body || {}; const h = b.hero || {}; const pr = b.process || {}; const bk = b.booking || {};
  return (
    <>
      <Seo title={page.seoTitle || page.title} description={page.seoDescription} />
      <Page dh={2560} mh={2910}>
        <Img src={labPhoto} d={[0, 0, 780, 760]} m={[0, 0, 390, 360]} />
        <Rect d={[780, 0, 660, 760]} m={[0, 360, 390, 340]} bg="#1f3d2f" />
        <Text v={h.eyebrow} d={[852, 278]} m={[20, 400]} className={cx(hs.eyebrow, hs.cSand)} />
        <Text as="h1" v={h.title} d={[852, 312]} m={[20, 434]} f={[42, 47]} mf={[30, 34]} className={hs.cWhite} />
        <Text v={h.text} d={[852, 394.5]} m={[20, 490.8]} f={[16, 25]} mf={[14, 22.5]} mw={255} className={hs.cSand} />

        <Text v={pr.eyebrow} d={[72, 818]} m={[20, 758]} className={cx(hs.eyebrow, hs.cAccent)} />
        <Text as="h2" v={pr.title} d={[72, 846]} m={[20, 781]} f={[40, 45]} mf={[26, 33]} mw={235} className={hs.cInk} />
        {(pr.steps || []).slice(0, 4).map((st, i) => (
          <div key={st.n || i}>
            <Rect d={[STEP_X[i], 987, 294, 1]} m={[20, 887 + i * 140, 350, 1]} bg="#b08d62" />
            <Text v={st.n} d={[STEP_X[i], 1007]} m={[20, 907 + i * 140]} f={[30, 34]} className={hs.cAccent} />
            <Text as="h3" v={st.title} d={[STEP_X[i], 1053]} m={[20, 953 + i * 140]} f={[18, 20]} className={hs.cInk} />
            <Text v={st.text} d={[STEP_X[i], 1083]} m={[20, 983 + i * 140]} f={[14, 16]} className={hs.cMuted} />
          </div>
        ))}

        <Img src={shelfPhoto} d={[0, 1220, 860, 620]} m={[0, 1400, 390, 300]} />
        <Rect d={[860, 1220, 580, 620]} m={[0, 1700, 390, 220]} bg="#1f3d2f" />
        <Img src={pr.image} fit="contain" d={[1011, 1465, 278, 335]} m={[146, 1761, 99, 119]} />

        <Rect d={[0, 1840, 1440, 720]} m={[0, 1920, 390, 990]} bg="#f7f5f0" />
        <div id="request" {...at({ d: [0, 1840], m: [0, 1920] })} />
        <Text v={bk.eyebrow} d={[72, 1898]} m={[20, 1978]} className={cx(hs.eyebrow, hs.cAccent)} />
        <Text as="h2" v={bk.title} d={[72, 1926]} m={[20, 2004]} f={[40, 45]} mf={[26, 29]} className={hs.cInk} />
        <RequestForm y={2014} my={2060} />
      </Page>
    </>
  );
}

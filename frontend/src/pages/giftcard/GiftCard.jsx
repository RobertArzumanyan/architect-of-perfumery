/** 22 Gift Card — designs/presets/custom range come from GET /gift-cards/options; the purchase is a cart line. */
import { useMemo, useState } from 'react';
import { z } from 'zod';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { Button, Input, Pill, Alert, LoadingState, ErrorState } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { giftCardApi } from '../../services/endpoints';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';
import { formatAmd } from '../../utils/format';
import logoWhite from '../../assets/figma/logo/logo-white.png';
import logoGreen from '../../assets/figma/logo/logo-green.png';
import logoGold from '../../assets/figma/logo/logo-gold.png';
import s from './giftcard.module.css';

/** Card face colours per design key (Figma 22: Կանաչ / Փայտ / Սպիտակ); unknown keys use the design image. */
const FACE = {
  green: ['#1f3d2f', '#fff', logoWhite], wood: ['#e4d7c3', '#1f3d2f', logoGreen], white: ['#ffffff', '#1f3d2f', logoGreen],
  // Christmas designs as drawn on the Christmas homepage (09): emerald, gold, snow. Burgundy uses the wine token (not drawn — D39).
  emerald: ['#0f4c3a', '#fff', logoGold], gold: ['#ead9b0', '#0f4c3a', logoGreen], snow: ['#fbf6ea', '#0f4c3a', logoGreen], burgundy: ['#6e1423', '#fff', logoGold],
};

export default function GiftCard() {
  const { t, locale } = useI18n();
  const { addGiftCard } = useCart();
  const { data: opts, error, refetch } = useApi(`giftcard:options:${locale}`, () => giftCardApi.options());
  const [designId, setDesignId] = useState(null);
  const [amount, setAmount] = useState(null);
  const [custom, setCustom] = useState('');
  const [other, setOther] = useState(false);
  const [err, setErr] = useState(null);
  const form = useForm(useMemo(() => z.object({
    recipientName: z.string().trim().min(1, 'validation.required').max(120), recipientEmail: z.string().trim().email('validation.email'),
    message: z.string().max(500).optional(), sendAt: z.string().optional(),
  }), []), { recipientName: '', recipientEmail: '', message: '', sendAt: '' });
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!opts) return <LoadingState />;
  const design = opts.designs.find((d) => d.id === designId) || opts.designs[0];
  const value = other ? Number(custom) || 0 : (amount ?? opts.presets[1] ?? opts.presets[0]);
  const [bg, fg, logo] = (design && FACE[design.key]) || ['#1f3d2f', '#fff', logoWhite];
  const valid = value >= opts.custom.min && value <= opts.custom.max;
  const submit = form.handleSubmit(async (v) => {
    setErr(null);
    if (!valid) { setErr(t('giftcard.customRange', { min: formatAmd(opts.custom.min), max: formatAmd(opts.custom.max) })); return; }
    try { await addGiftCard({ designId: design.id, amount: value, recipientName: v.recipientName, recipientEmail: v.recipientEmail, message: v.message || undefined, sendAt: v.sendAt || undefined }); form.reset(); }
    catch (e) { if (!form.applyServerErrors(e)) setErr(e.message); }
  });
  return (
    <>
      <Seo title={t('giftcard.title')} />
      <PageTitle eyebrow={t('giftcard.eyebrow')} title={t('giftcard.title')} text={t('giftcard.text')} />
      <div className={`container ${s.layout}`}>
        <div className={s.preview} style={{ background: design && design.image_url && !FACE[design.key] ? `center/cover url(${design.image_url})` : bg, color: fg }} aria-hidden="true">
          <img src={logo} alt="" />
          <b>{t('giftcard.brand')}</b><i>{t('giftcard.label')}</i><em>{formatAmd(value)}</em>
        </div>
        <form className={s.form} onSubmit={submit} noValidate>
          <span className={s.label}>{t('giftcard.design')}</span>
          <div className={s.pills}>{opts.designs.map((d) => <Pill key={d.id} active={design && d.id === design.id} onClick={() => setDesignId(d.id)}>{d.name}</Pill>)}</div>
          <span className={s.label}>{t('giftcard.amount')}</span>
          <div className={s.pills}>
            {opts.presets.map((p) => <Pill key={p} active={!other && value === p} onClick={() => { setOther(false); setAmount(p); }}>{formatAmd(p)}</Pill>)}
            <Pill active={other} onClick={() => setOther(true)}>{t('giftcard.other')}</Pill>
          </div>
          {other && <Input type="number" inputMode="numeric" min={opts.custom.min} max={opts.custom.max} step="1000" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t('giftcard.amount')} placeholder={t('giftcard.customRange', { min: formatAmd(opts.custom.min), max: formatAmd(opts.custom.max) })} />}
          <div className={s.fields}>
            <Input label={t('giftcard.recipientName')} {...form.bind('recipientName')} />
            <Input label={t('giftcard.recipientEmail')} type="email" {...form.bind('recipientEmail')} />
            <Input label={t('giftcard.message')} multiline rows={3} placeholder={t('lab.notesPlaceholder')} {...form.bind('message')} />
            <Input label={t('giftcard.sendAt')} type="date" {...form.bind('sendAt')} />
          </div>
          {err && <Alert>{err}</Alert>}
          <Button type="submit" block loading={form.submitting} disabled={!design}>{t('giftcard.buy')}</Button>
        </form>
      </div>
    </>
  );
}

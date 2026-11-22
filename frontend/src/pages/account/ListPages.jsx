/** 74 Wishlist, 76 Gift cards, 77 Booking history, 78 Addresses, 79 Notifications (+ 83 empty states). */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import s from './account.module.css';
import ProductCard from '../../components/product/ProductCard';
import { Button, Input, Checkbox, Alert, LoadingState, ErrorState, EmptyState, StatusBadge, Modal } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { accountApi, wishlistApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';
import { formatAmd, formatDate, formatTime } from '../../utils/format';
import { BOOKING_TONE } from '../booking/status';

function Loader({ q, children }) {
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <LoadingState />;
  return children(q.data);
}

export function Wishlist() {
  const { t, href, locale } = useI18n();
  const q = useApi(`wishlist:${locale}`, () => wishlistApi.list());
  return <Loader q={q}>{(d) => (d.items.length
    ? <div className={s.grid3}>{d.items.map((p, i) => <ProductCard key={p.id} product={{ ...p, wishlisted: true }} index={i} cols={3} />)}</div>
    : <EmptyState title={t('empty.wishlist')} text={t('empty.wishlistText')} action={<Button to={href('/shop')}>{t('empty.toShop')}</Button>} />)}</Loader>;
}

export function GiftCards() {
  const { t } = useI18n();
  const q = useApi('account:giftcards', () => accountApi.giftCards());
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const claim = async (e) => {
    e.preventDefault(); setError(null);
    try { await accountApi.claimGiftCard(code.trim()); setCode(''); invalidate('account:'); } catch (err) { setError(err.message); }
  };
  return <Loader q={q}>{(d) => (
    <>
      <div className={s.stats} style={{ gridTemplateColumns: '1fr' }}><div className={s.stat}><span>{t('account.totalBalance')}</span><strong>{formatAmd(d.totalBalance)}</strong></div></div>
      {d.items.length > 0 && (
        <table className={s.table}>
          <thead><tr><th>{t('account.card')}</th><th>{t('account.code')}</th><th>{t('account.balance')}</th><th>{t('account.status')}</th></tr></thead>
          <tbody>{d.items.map((g) => <tr key={g.id}><td>{formatAmd(g.initial_amd)}</td><td>···· {g.code_last4}</td><td>{formatAmd(g.balance_amd)}</td><td><StatusBadge status={g.status} /></td></tr>)}</tbody>
        </table>
      )}
      <form onSubmit={claim} style={{ display: 'flex', gap: 12, marginTop: 24, maxWidth: 520, alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}><Input label={t('account.addCardCode')} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></div>
        <Button type="submit" disabled={code.trim().length < 8}>{t('checkout.apply')}</Button>
      </form>
      {error && <Alert>{error}</Alert>}
    </>
  )}</Loader>;
}

export function Bookings() {
  const { t, href } = useI18n();
  const q = useApi('account:bookings', () => accountApi.bookings());
  return <Loader q={q}>{(d) => {
    const items = d.items || d;
    if (!items.length) return <EmptyState title={t('empty.bookings')} text={t('empty.bookingsText')} action={<Button to={href('/booking')}>{t('empty.book')}</Button>} />;
    return (
      <table className={s.table}>
        <thead><tr><th>{t('booking.reference')}</th><th>{t('account.date')}</th><th>{t('account.time')}</th><th>{t('booking.participants')}</th><th>{t('account.status')}</th></tr></thead>
        <tbody>{items.map((b) => <tr key={b.ref}><td><Link to={href(`/booking/confirmation/${b.ref}`)}>{b.ref}</Link></td><td>{formatDate(b.starts_at || b.startsAt)}</td><td>{formatTime(b.starts_at || b.startsAt)}</td><td>{b.participants}</td><td><StatusBadge tone={BOOKING_TONE[b.status]}>{t(`bookingStatus.${b.status}`)}</StatusBadge></td></tr>)}</tbody>
      </table>
    );
  }}</Loader>;
}

function AddressForm({ initial, onDone }) {
  const { t } = useI18n();
  const [error, setError] = useState(null);
  const form = useForm(useMemo(() => z.object({
    label: z.string().max(60).optional(), firstName: z.string().trim().min(1, 'validation.required'), lastName: z.string().trim().min(1, 'validation.required'),
    phone: z.string().trim().min(5, 'validation.phone'), city: z.string().trim().min(1, 'validation.required'), addressLine: z.string().trim().min(3, 'validation.required'), isDefault: z.boolean(),
  }), []), initial ? { label: initial.label || '', firstName: initial.first_name, lastName: initial.last_name, phone: initial.phone, city: initial.city, addressLine: initial.address_line, isDefault: initial.is_default }
    : { label: '', firstName: '', lastName: '', phone: '', city: '', addressLine: '', isDefault: false });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await (initial ? accountApi.updateAddress(initial.id, v) : accountApi.createAddress(v)); invalidate('account:addresses'); onDone(); }
    catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <form onSubmit={submit} noValidate style={{ padding: 32, display: 'grid', gap: 7 }}>
      <Input label={t('account.addressLabel')} placeholder={`${t('account.home')} / ${t('account.work')}`} {...form.bind('label')} />
      <Input label={t('form.firstName')} {...form.bind('firstName')} />
      <Input label={t('form.lastName')} {...form.bind('lastName')} />
      <Input label={t('form.phone')} type="tel" {...form.bind('phone')} />
      <Input label={t('form.city')} {...form.bind('city')} />
      <Input label={t('form.address')} {...form.bind('addressLine')} />
      <Checkbox label={t('account.defaultAddress')} checked={form.values.isDefault} onChange={(v) => form.set('isDefault', v)} />
      {error && <Alert>{error}</Alert>}
      <div style={{ display: 'flex', gap: 12, marginTop: 12 }}><Button variant="secondary" onClick={onDone}>{t('form.cancel')}</Button><Button type="submit" loading={form.submitting}>{t('form.save')}</Button></div>
    </form>
  );
}

export function Addresses() {
  const { t } = useI18n();
  const q = useApi('account:addresses', () => accountApi.addresses().then((r) => r.items));
  const [editing, setEditing] = useState(null); // null | 'new' | address
  return (
    <>
      <Loader q={q}>{(list) => (
        <div className={s.cards}>{list.map((a) => (
          <div key={a.id} className={s.card}>
            <h3>{a.label || t('account.addresses')}{a.is_default ? ` · ${t('account.default')}` : ''}</h3>
            {a.first_name} {a.last_name}<br />{a.address_line}<br />{a.city}<br />{a.phone}
            <div className={s.cardActions}>
              <button type="button" onClick={() => setEditing(a)}>{t('account.edit')}</button>
              <button type="button" onClick={async () => { await accountApi.deleteAddress(a.id); invalidate('account:addresses'); }}>{t('account.delete')}</button>
            </div>
          </div>
        ))}</div>
      )}</Loader>
      <div style={{ marginTop: 24 }}><Button variant="secondary" onClick={() => setEditing('new')}>{t('account.addAddress')}</Button></div>
      <Modal open={!!editing} onClose={() => setEditing(null)}>{editing && <AddressForm initial={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}</Modal>
    </>
  );
}

export function Notifications() {
  const { t } = useI18n();
  const q = useApi('account:notifications', () => accountApi.notifications());
  return <Loader q={q}>{(d) => {
    const items = d.items || d;
    if (!items.length) return <EmptyState title={t('empty.notifications')} />;
    return (
      <ul className={s.list}>{items.map((n) => (
        <li key={n.id} data-unread={!n.read_at}>
          <strong>{n.type === 'order_status' && n.payload ? `${t('account.order')} ${n.payload.orderNumber}: ${t(`status.${n.payload.status}`)}` : n.type}</strong>
          <span className="muted">{formatDate(n.created_at)}</span>
          {!n.read_at && <button type="button" className="muted" style={{ textDecoration: 'underline', fontSize: 13 }} onClick={async () => { await accountApi.readNotification(n.id); invalidate('account:notifications'); }}>✓</button>}
        </li>
      ))}</ul>
    );
  }}</Loader>;
}

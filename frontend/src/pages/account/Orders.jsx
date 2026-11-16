/** 72 Orders and 73 Order details. */
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import s from './account.module.css';
import { OrdersTable } from './Dashboard';
import { LoadingState, ErrorState, EmptyState, Button, Pagination, StatusBadge } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { accountApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';
import { formatAmd, formatDate } from '../../utils/format';

export function Orders() {
  const { t, href } = useI18n();
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useApi(`account:orders:${page}`, () => accountApi.orders(page));
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  if (!data.items.length) return <EmptyState title={t('empty.orders')} text={t('empty.ordersText')} action={<Button to={href('/shop')}>{t('empty.toShop')}</Button>} />;
  return (<><OrdersTable orders={data.items} /><Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /></>);
}

export function OrderDetail() {
  const { number } = useParams();
  const { t } = useI18n();
  const { data: o, error, refetch } = useApi(`account:order:${number}`, () => accountApi.order(number));
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!o) return <LoadingState />;
  const a = o.deliveryAddress;
  const x = o.totals;
  const rows = [['cart.subtotal', x.subtotal], ['cart.discount', -(x.promoGiftDiscount + x.promoCodeDiscount)], ['cart.giftWrap', x.giftWrap], ['cart.delivery', x.delivery], ['cart.giftCardApplied', -x.giftCardApplied]];
  return (
    <>
      <h2 className={s.h}>{t('account.order')} {o.number} <StatusBadge status={o.status} /></h2>
      <p className="muted" style={{ marginTop: 12 }}>{formatDate(o.createdAt)}</p>
      <table className={s.table} style={{ marginTop: 30 }}>
        <tbody>{o.items.map((i, k) => (
          <tr key={k}><td>{i.type === 'gift_card' ? t('cart.giftCard') : i.name}{i.volumeMl ? ` · ${t('cart.ml', { ml: i.volumeMl })}` : ''}{i.isPromoGift ? ` · ${t('promo.freeGift')}` : ''}</td><td>× {i.quantity}</td><td style={{ textAlign: 'right' }}>{formatAmd(i.lineTotal)}</td></tr>
        ))}</tbody>
      </table>
      <div className={s.cards}>
        {a && <div className={s.card}><h3>{t('account.deliveryAddress')}</h3>{a.firstName} {a.lastName}<br />{a.addressLine}<br />{a.city}<br />{a.phone}</div>}
        <div className={s.card}>
          {rows.filter(([, v]) => v).map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}><span className="muted">{t(k)}</span><span>{v < 0 ? `– ${formatAmd(-v)}` : formatAmd(v)}</span></div>)}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 16 }}><span>{t('cart.total')}</span><span>{formatAmd(x.total)}</span></div>
        </div>
      </div>
    </>
  );
}

/** 70 Account dashboard. */
import { Link } from 'react-router-dom';
import s from './account.module.css';
import { LoadingState, ErrorState, StatusBadge } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { accountApi } from '../../services/endpoints';
import { useAuth } from '../../store/AuthContext';
import { useI18n } from '../../i18n';
import { formatAmd, formatDate } from '../../utils/format';
import logoGold from '../../assets/figma/logo/logo-gold.png';

export function OrdersTable({ orders }) {
  const { t, href } = useI18n();
  return (
    <table className={s.table}>
      <thead><tr><th>{t('account.order')}</th><th>{t('account.date')}</th><th>{t('account.amount')}</th><th>{t('account.status')}</th></tr></thead>
      <tbody>{orders.map((o) => (
        <tr key={o.number}>
          <td><Link to={href(`/account/orders/${o.number.replace('#', '')}`)}>{o.number}</Link></td>
          <td>{formatDate(o.createdAt)}</td><td>{formatAmd(o.total)}</td><td><StatusBadge status={o.status} /></td>
        </tr>
      ))}</tbody>
    </table>
  );
}

export default function Dashboard() {
  const { t, href } = useI18n();
  const { user } = useAuth();
  const { data, error, refetch } = useApi('account:dashboard', () => accountApi.dashboard());
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <>
      <h2 className={s.h}>{t('account.hello', { name: user.firstName || '' })}</h2>
      <div className={s.stats}>
        <div className={s.stat}><span>{t('account.orderCount')}</span><strong>{String(data.orderCount).padStart(2, '0')}</strong></div>
        <div className={s.stat}><span>{t('account.giftBalance')}</span><strong>{formatAmd(data.giftCardBalance)}</strong></div>
        <div className={s.stat}><span>{t('account.nextBooking')}</span><strong>{data.nextBooking ? formatDate(data.nextBooking.startsAt) : '—'}</strong></div>
      </div>
      {data.passportNumber && (
        <div className={s.passport}>
          <img src={logoGold} alt="" />
          <div><p>{t('passport.title')}</p><small>№ {data.passportNumber}</small><Link to={href('/account/passport')}>{t('account.open')}</Link></div>
        </div>
      )}
      {data.lastOrder && (<><h3 className={s.h2}>{t('account.lastOrder')}</h3><OrdersTable orders={[data.lastOrder]} /></>)}
    </>
  );
}

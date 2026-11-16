/** 75 / 21 Scent passport (issued by staff in A-98; customers only view it). */
import s from './account.module.css';
import { LoadingState, ErrorState, EmptyState, Button, Pill } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { accountApi } from '../../services/endpoints';
import { useAuth } from '../../store/AuthContext';
import { useI18n } from '../../i18n';
import { formatDate } from '../../utils/format';
import logoGold from '../../assets/figma/logo/logo-gold.png';

export default function Passport() {
  const { t, href } = useI18n();
  const { user } = useAuth();
  const { data, error, refetch } = useApi('account:passport', () => accountApi.passport());
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const p = data.passport;
  if (!p) return <EmptyState title={t('passport.none')} action={<Button to={href('/laboratory')}>{t('empty.book')}</Button>} />;
  return (
    <>
      <div className={s.passport} style={{ flexWrap: 'wrap', gap: 32, padding: 32 }}>
        <img src={logoGold} alt="" />
        <div style={{ flex: 1, minWidth: 220 }}>
          <p className="eyebrow" style={{ color: '#d4af5f' }}>{t('passport.eyebrow')}</p>
          <p style={{ marginTop: 12, fontSize: 20, color: '#fff' }}>{user.firstName} {user.lastName}</p>
          <small>№ {p.number}</small>
          <dl style={{ marginTop: 20, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 24px', fontSize: 14 }}>
            <dt>{t('passport.signature')}</dt><dd style={{ color: '#fff' }}>{p.signature || '—'}</dd>
            <dt>{t('passport.registered')}</dt><dd style={{ color: '#fff' }}>{formatDate(p.registeredAt)}</dd>
          </dl>
        </div>
        {p.photoUrl ? <img src={p.photoUrl} alt="" style={{ width: 120, height: 150, objectFit: 'cover' }} /> : <span style={{ width: 120, height: 150, border: '1px solid #d4af5f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>{t('passport.photo')}</span>}
      </div>
      {p.preferredNotes.length > 0 && (<><h3 className={s.h2}>{t('passport.notes')}</h3><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>{p.preferredNotes.map((n) => <Pill key={n.key}>{n.name}</Pill>)}</div></>)}
      {p.customScents.length > 0 && (<><h3 className={s.h2}>{t('passport.custom')}</h3><ul className={s.list}>{p.customScents.map((c) => <li key={c.id}><span>{c.name}</span><span className="muted">{formatDate(c.created_at)}</span></li>)}</ul></>)}
      {p.history.length > 0 && (<><h3 className={s.h2}>{t('passport.history')}</h3><ul className={s.list}>{p.history.map((h, i) => <li key={i}><span>{h.title}</span><span className="muted">{formatDate(h.occurred_at)}</span></li>)}</ul></>)}
      {p.purchased.length > 0 && (<><h3 className={s.h2}>{t('passport.purchased')}</h3><ul className={s.list}>{p.purchased.map((x, i) => <li key={i}><span>{x.name} · {t('cart.ml', { ml: x.volume_ml })}</span><span className="muted">{formatDate(x.created_at)}</span></li>)}</ul></>)}
    </>
  );
}

/** 70–83 account shell: page title + sidebar menu (Figma order) + routed content. */
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useState } from 'react';
import s from '../pages/account/account.module.css';
import PageTitle from '../components/layout/PageTitle';
import LogoutModal from '../pages/account/LogoutModal';
import { useI18n, stripLocale } from '../i18n';

export const ACCOUNT_NAV = [
  ['', 'account.dashboard'], ['personal', 'account.personal'], ['orders', 'account.orders'], ['wishlist', 'account.wishlist'],
  ['passport', 'account.passport'], ['gift-cards', 'account.giftCards'], ['bookings', 'account.bookings'], ['addresses', 'account.addresses'],
  ['notifications', 'account.notifications'], ['settings', 'account.settings'], ['password', 'account.password'],
];

export default function AccountLayout() {
  const { t, href } = useI18n();
  const { pathname } = useLocation();
  const [logout, setLogout] = useState(false);
  const sub = stripLocale(pathname).replace(/^\/account\/?/, '').split('/')[0];
  const current = ACCOUNT_NAV.find(([p]) => p === sub) || ACCOUNT_NAV[0];
  return (
    <>
      <PageTitle eyebrow={t('account.eyebrow')} title={t(current[1])} />
      <div className={`container ${s.layout}`}>
        <nav className={s.nav} aria-label={t('account.eyebrow')}>
          {ACCOUNT_NAV.map(([p, label]) => <NavLink key={p} to={href(`/account${p ? `/${p}` : ''}`)} end={!p}>{t(label)}</NavLink>)}
          <button type="button" onClick={() => setLogout(true)}>{t('auth.logout')}</button>
        </nav>
        <section><Outlet /></section>
      </div>
      <LogoutModal open={logout} onClose={() => setLogout(false)} />
    </>
  );
}

/** Admin chrome (Figma 90): sidebar in Figma order, top bar with search, global Christmas Mode switch, bell, avatar. */
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import s from '../pages/admin/admin.module.css';
import { Icon, Checkbox } from '../components/ui';
import { useAuth } from '../store/AuthContext';
import { useTheme } from '../store/ThemeContext';
import { adminApi } from '../services/endpoints';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../i18n';
import logoWhite from '../assets/figma/logo/logo-white.png';

/** [path, Figma label, permission] — labels are English in both Figma themes. */
export const ADMIN_NAV = [
  ['', 'Dashboard', 'dashboard.view'], ['analytics', 'Sales analytics', 'analytics.view'], ['orders', 'Orders', 'orders.manage'],
  ['products', 'Products', 'products.manage'], ['collections', 'Collections', 'catalog.manage'], ['categories', 'Categories', 'catalog.manage'],
  ['inventory', 'Inventory / Stock', 'inventory.manage'], ['customers', 'Customers', 'customers.view'], ['scent-passports', 'Scent Passports', 'passports.manage'],
  ['gift-cards', 'Gift Cards', 'giftcards.manage'], ['bookings-calendar', 'Bookings Calendar', 'bookings.manage'], ['bookings', 'Booking management', 'bookings.manage'],
  ['promo', 'Discounts / Promo', 'promotions.manage'], ['content', 'Content', 'content.manage'], ['homepage', 'Homepage', 'content.manage'],
  ['users', 'Users & Roles', 'users.manage'], ['notifications', 'Notifications', 'notifications.manage'], ['settings', 'Settings', 'settings.manage'],
  ['payments', 'Payment settings', 'payments.manage'], ['delivery', 'Delivery settings', 'delivery.manage'],
];

function ChristmasSwitch() {
  const { can } = useAuth();
  const { theme, refresh } = useTheme();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  if (!can('theme.toggle')) return null;
  const toggle = async (enabled) => {
    setBusy(true);
    try { await adminApi.put('/settings/christmas-mode', { enabled }); await refresh(); } finally { setBusy(false); }
  };
  return <Checkbox type="toggle" label={t('admin.christmasMode')} checked={theme === 'christmas'} disabled={busy} onChange={toggle} />;
}

export default function AdminLayout() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const { data: notes } = useApi('admin:notifications:unread', () => adminApi.get('/notifications', { unread: 1, page_size: 1 }), { refetchOnFocus: true });
  return (
    <div className={s.shell}>
      <aside className={s.side} data-open={open}>
        <div className={s.brand}><img src={logoWhite} alt="" /><span>ADMIN</span></div>
        <nav>{ADMIN_NAV.filter(([, , p]) => can(p)).map(([path, label]) => <NavLink key={path} to={`/admin${path ? `/${path}` : ''}`} end={!path} onClick={() => setOpen(false)}>{label}</NavLink>)}</nav>
      </aside>
      <div>
        <header className={s.top}>
          <button type="button" className={s.menuBtn} onClick={() => setOpen(!open)} aria-label="Menu"><Icon name="menu" /></button>
          <form className={s.search} role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/admin/orders?q=${encodeURIComponent(q)}`); }}>
            <Icon name="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Որոնում" aria-label="Որոնում" />
          </form>
          <div className={s.topRight}>
            <ChristmasSwitch />
            <NavLink to="/admin/notifications" aria-label="Notifications" style={{ position: 'relative' }}><Icon name="bell" />{notes && notes.unread > 0 && <span style={{ position: 'absolute', top: -4, right: -6, width: 8, height: 8, borderRadius: '50%', background: 'var(--c-danger)' }} />}</NavLink>
            <span className={s.avatar} title={user.email}>{(user.firstName || user.email || '?')[0].toUpperCase()}</span>
          </div>
        </header>
        <main className={s.main}><Outlet /></main>
      </div>
    </div>
  );
}

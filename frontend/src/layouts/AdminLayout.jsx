/** Admin chrome (Figma 90): sidebar in Figma order, top bar with search, global Christmas Mode switch, bell, avatar. */
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import s from '../pages/admin/admin.module.css';
import { Icon, Checkbox } from '../components/ui';
import { useAuth } from '../store/AuthContext';
import { useTheme } from '../store/ThemeContext';
import { adminApi } from '../services/endpoints';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../i18n';
import { formatDate, formatTime } from '../utils/format';
import logoWhite from '../assets/figma/logo/logo-white.png';
import { desktopNotify } from '../desktop/desktop';

/** [path, Figma label, permission] — labels are English in both Figma themes. */
export const ADMIN_NAV = [
  ['', 'Dashboard', 'dashboard.view'], ['analytics', 'Sales analytics', 'analytics.view'], ['orders', 'Orders', 'orders.manage'],
  ['products', 'Products', 'products.manage'], ['collections', 'Collections', 'catalog.manage'], ['categories', 'Categories', 'catalog.manage'],
  ['inventory', 'Inventory / Stock', 'inventory.manage'], ['customers', 'Customers', 'customers.view'], ['scent-passports', 'Scent Passports', 'passports.manage'],
  ['gift-cards', 'Gift Cards', 'giftcards.manage'], ['bookings-calendar', 'Bookings Calendar', 'bookings.manage'], ['bookings', 'Booking management', 'bookings.manage'],
  ['promo', 'Discounts / Promo', 'promotions.manage'], ['site-editor', 'Կայքի խմբագրիչ', 'site_editor.manage'], ['media', 'Մեդիա գրադարան', 'site_editor.manage'], ['content', 'Content', 'content.manage'], ['homepage', 'Homepage', 'content.manage'],
  ['users', 'Users & Roles', 'users.manage'], ['notifications', 'Notifications', 'notifications.manage'], ['settings', 'Settings', 'settings.manage'],
  ['payments', 'Payment settings', 'payments.manage'], ['payment-transactions', 'Payment transactions', 'payments.view'], ['delivery', 'Delivery settings', 'delivery.manage'],
  ['legal', 'Իրավական էջեր', 'legal.manage'],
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

/**
 * New-booking notifications: polls the booking counters every 30 s (and on window focus) for users who manage
 * bookings. The sidebar shows the pending count; a toast announces bookings created since the page was opened.
 */
function useBookingAlerts(enabled) {
  const { data, refetch } = useApi(enabled ? 'admin:bookings-summary' : null, () => adminApi.get('/bookings/summary'), { refetchOnFocus: true, staleMs: 0 });
  const seen = useRef(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(() => { refetch().catch(() => {}); }, 30_000);
    return () => clearInterval(id);
  }, [enabled, refetch]);
  useEffect(() => {
    if (!data || !data.latest) return;
    if (seen.current != null && data.latest.id > seen.current) {
      setToast(data.latest);
      // Windows Desktop app: also a native notification (no-op in the browser)
      desktopNotify(`Նոր ամրագրում՝ ${data.latest.ref}`, `${data.latest.first_name || ''} ${data.latest.last_name || ''} · ${formatDate(data.latest.starts_at)} ${formatTime(data.latest.starts_at)}`.trim(), '/admin/bookings');
    }
    seen.current = Math.max(seen.current || 0, data.latest.id);
  }, [data]);
  return { summary: data, toast, dismiss: () => setToast(null) };
}

export default function AdminLayout() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const alerts = useBookingAlerts(can('bookings.manage'));
  const { data: notes } = useApi('admin:notifications:unread', () => adminApi.get('/notifications', { unread: 1, page_size: 1 }), { refetchOnFocus: true });
  return (
    <div className={s.shell}>
      <aside className={s.side} data-open={open}>
        <div className={s.brand}><img src={logoWhite} alt="" /><span>ADMIN</span></div>
        <nav>{ADMIN_NAV.filter(([, , p]) => can(p)).map(([path, label]) => <NavLink key={path} to={`/admin${path ? `/${path}` : ''}`} end={!path} onClick={() => setOpen(false)}>{label}
          {path === 'bookings' && alerts.summary && alerts.summary.pending > 0 && <span className={s.navBadge} data-testid="nav-pending" aria-label={`${alerts.summary.pending} pending`}>{alerts.summary.pending}</span>}</NavLink>)}</nav>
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
        {alerts.toast && (
          <div className={s.toast} role="status" data-testid="booking-toast">
            <strong>Նոր ամրագրում՝ {alerts.toast.ref}</strong>
            {alerts.toast.first_name} {alerts.toast.last_name} · {formatDate(alerts.toast.starts_at)} {formatTime(alerts.toast.starts_at)}
            <div><NavLink to="/admin/bookings" onClick={alerts.dismiss}>Բացել ամրագրումները</NavLink><button type="button" onClick={alerts.dismiss}>Փակել</button></div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Route guards: signed-in customers (account) and staff with a given permission (admin). */
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../store/AuthContext';
import { useI18n } from '../i18n';
import { LoadingState } from '../components/ui';
import { isDesktop } from '../desktop/desktop';

export function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const { href } = useI18n();
  const location = useLocation();
  if (!ready) return <LoadingState />;
  if (!user) return <Navigate to={href(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)} replace />;
  return children;
}

export function RequireStaff({ permission, children }) {
  const { user, ready, isAdmin, can } = useAuth();
  const location = useLocation();
  if (!ready) return <LoadingState />;
  // Desktop app: its own sign-in screen; there is no public site to fall back to in the main window.
  const loginPath = isDesktop ? '/desktop/login' : '/login';
  if (!user) return <Navigate to={`${loginPath}?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!isAdmin) return <Navigate to={isDesktop ? loginPath : '/'} replace />;
  if (permission && !can(permission)) return <Navigate to={isDesktop ? '/admin' : '/'} replace />;
  return children;
}

/** Route guards: signed-in customers (account) and staff with a given permission (admin). */
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../store/AuthContext';
import { useI18n } from '../i18n';
import { LoadingState } from '../components/ui';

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
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!isAdmin || (permission && !can(permission))) return <Navigate to="/" replace />;
  return children;
}

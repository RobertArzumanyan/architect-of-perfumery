/** 82 Logout confirmation. */
import { useNavigate } from 'react-router-dom';
import { Modal, Button } from '../../components/ui';
import { useAuth } from '../../store/AuthContext';
import { useI18n } from '../../i18n';

export default function LogoutModal({ open, onClose }) {
  const { t, href } = useI18n();
  const { logout } = useAuth();
  const navigate = useNavigate();
  return (
    <Modal open={open} onClose={onClose}>
      <div style={{ padding: 32, textAlign: 'center' }}>
        <h2 style={{ fontSize: 26 }}>{t('auth.logoutTitle')}</h2>
        <p className="muted" style={{ marginTop: 12 }}>{t('auth.logoutText')}</p>
        <div style={{ display: 'flex', gap: 12, marginTop: 28, justifyContent: 'center' }}>
          <Button variant="secondary" onClick={onClose}>{t('form.cancel')}</Button>
          <Button onClick={async () => { onClose(); navigate(href('/')); await logout(); /* leave the account area first, so its queries do not refetch as anonymous (401) */ }}>{t('auth.logoutConfirm')}</Button>
        </div>
      </div>
    </Modal>
  );
}

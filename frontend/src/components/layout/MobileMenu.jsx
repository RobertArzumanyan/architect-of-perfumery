/** Mobile navigation drawer (design gap K.2: built from the Filter-drawer pattern; mockup approval pending). */
import { Link } from 'react-router-dom';
import s from './layout.module.css';
import { Drawer, Icon } from '../ui';
import LanguageSwitcher from './LanguageSwitcher';
import { MAIN_NAV } from './nav';
import { useI18n } from '../../i18n';
import { useAuth } from '../../store/AuthContext';

export default function MobileMenu({ open, onClose }) {
  const { t, href } = useI18n();
  const { user } = useAuth();
  return (
    <Drawer open={open} onClose={onClose} side="left" label={t('nav.menu')}>
      <div className={s.mmHead}>
        <LanguageSwitcher className={s.mmLang} />
        <button type="button" onClick={onClose} aria-label={t('nav.close')}><Icon name="close" /></button>
      </div>
      <nav className={s.mmBody} onClick={onClose}>
        {MAIN_NAV.map((n) => <Link key={n.to} to={href(n.to)} className={s.mmLink}>{t(n.key)}</Link>)}
        <Link to={href('/shop')} className={s.mmLink}>{t('nav.shop')}</Link>
        <Link to={href(user ? '/account' : '/login')} className={s.mmLink}>{t('nav.account')}</Link>
        <Link to={href(user ? '/account/wishlist' : '/login')} className={s.mmLink}>{t('nav.wishlist')}</Link>
      </nav>
    </Drawer>
  );
}

import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import s from './layout.module.css';
import { Icon } from '../ui';
import LanguageSwitcher from './LanguageSwitcher';
import MobileMenu from './MobileMenu';
import SearchPanel from './SearchPanel';
import { MAIN_NAV } from './nav';
import { useI18n, stripLocale } from '../../i18n';
import { useIsChristmas } from '../../store/ThemeContext';
import { useCart } from '../../store/CartContext';
import { useAuth } from '../../store/AuthContext';
import { cx } from '../../utils/format';
import logoGreen from '../../assets/figma/logo/logo-green.png';
import garlandStrip from '../../assets/figma/decor/garland-strip.svg';
import garlandStripMobile from '../../assets/figma/decor/garland-strip-mobile.png';

export default function Header() {
  const { t, href } = useI18n();
  const christmas = useIsChristmas();
  const { count, openDrawer } = useCart();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const current = stripLocale(pathname);

  return (
    <header className={s.header} data-cms-section="header">
      <div className={s.headerInner}>
        <button type="button" className={cx(s.burger, s.mobileOnly)} onClick={() => setMenu(true)} aria-label={t('nav.menu')}><Icon name="menu" /></button>
        <Link to={href('/')} className={s.brand} aria-label="Architect of Perfumery">
          <img src={logoGreen} alt="" width="37" height="56" />
          <span className={s.wordmark}>ARCHITECT</span>
        </Link>
        <nav className={s.nav} aria-label="Main">
          {MAIN_NAV.map((n, i) => (
            <Link key={n.to} to={href(n.to)} className={cx(s.navLink, s[`n${i + 1}`], current === n.to && s.navActive)} aria-current={current === n.to ? 'page' : undefined}>{t(n.key)}</Link>
          ))}
        </nav>
        <div className={s.tools}>
          <span className={s.desktopOnly}><LanguageSwitcher /></span>
          <button type="button" className={s.toolBtn} onClick={() => setSearch(true)} aria-label={t('nav.search')}><Icon name="search" /></button>
          <Link to={href(user ? '/account' : '/login')} className={cx(s.toolBtn, s.desktopOnly)} aria-label={t('nav.account')}><Icon name="user" /></Link>
          <Link to={href(user ? '/account/wishlist' : '/login')} className={cx(s.toolBtn, s.desktopOnly)} aria-label={t('nav.wishlist')}><Icon name="heart" /></Link>
          <button type="button" className={s.toolBtn} onClick={openDrawer} aria-label={t('nav.cart')}>
            <Icon name="bag" />
            {count > 0 && <span className={s.count}>{count}</span>}
          </button>
        </div>
        {christmas && (
          <picture aria-hidden="true">
            <source media="(max-width: 1023px)" srcSet={garlandStripMobile} />
            <img className={s.garland} src={garlandStrip} alt="" />
          </picture>
        )}
      </div>
      <MobileMenu open={menu} onClose={() => setMenu(false)} />
      {search && <SearchPanel onClose={() => setSearch(false)} />}
    </header>
  );
}

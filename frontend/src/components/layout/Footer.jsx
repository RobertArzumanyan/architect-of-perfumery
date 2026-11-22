import { Link } from 'react-router-dom';
import s from './layout.module.css';
import { FOOTER_SITE, POLICIES } from './nav';
import { useI18n } from '../../i18n';
import { useIsChristmas } from '../../store/ThemeContext';
import logoWhite from '../../assets/figma/logo/logo-white.png';
import logoGold from '../../assets/figma/logo/logo-gold.png';
import treeline from '../../assets/figma/decor/treeline.png';
import treelineMobile from '../../assets/figma/decor/treeline-mobile.png'; // Christmas mobile 12 Footer band (390×218, trees overlap the section above by 38 px)

/** Christmas footer is preceded by the snowy treeline band (cropped 1:1 from Figma Christmas "12 Footer"). */
function Treeline() {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={treelineMobile} />
      <img src={treeline} alt="" aria-hidden="true" width="1440" height="240" className={s.treeline} />
    </picture>
  );
}

export default function Footer() {
  const { t, href } = useI18n();
  const christmas = useIsChristmas();
  return (
    <>
      {christmas && <Treeline />}
      <footer className={s.footer} data-cms-section="footer">
        <div className={s.footerInner}>
          <div className={s.footerBrand}>
            <img src={christmas ? logoGold : logoWhite} alt="" width="67" height="100" />
            <p className={s.footerWord}>ARCHITECT</p>
            <p className={s.footerTag}>{t('footer.tagline')}</p>
          </div>
          <nav aria-label={t('footer.site')}>
            <p className={s.footerHead}>{t('footer.site')}</p>
            <ul className={s.footerList}>{FOOTER_SITE.map((n) => <li key={n.to}><Link to={href(n.to)}>{t(n.key)}</Link></li>)}</ul>
          </nav>
          <nav aria-label={t('footer.policies')}>
            <p className={s.footerHead}>{t('footer.policies')}</p>
            <ul className={s.footerList}>{POLICIES.map((p) => <li key={p}><Link to={href(`/policies/${p}`)}>{t(`policy.${p}`)}</Link></li>)}</ul>
          </nav>
          <p className={s.footerBottom}>{t('footer.copyright', { year: new Date().getFullYear() })}</p>
        </div>
      </footer>
    </>
  );
}

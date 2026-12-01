import { Link } from 'react-router-dom';
import s from './layout.module.css';
import { FOOTER_SITE } from './nav';
import { useI18n } from '../../i18n';
import { useIsChristmas, useTheme } from '../../store/ThemeContext';
import { usePolicies, PaymentLogos } from '../legal/Legal';
import { telHref, SOCIAL_LABELS } from '../../pages/legal/ContactPage';
import { isEditorFrame } from '../../cms/markers';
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
  const { bootstrap } = useTheme();
  const policies = usePolicies();
  const b = (bootstrap && bootstrap.business) || {};
  // An empty tagline (no approved slogan yet) is not shown; it stays editable in the Website Editor preview.
  const tagline = t('footer.tagline');
  const showTagline = tagline && tagline !== 'footer.tagline' || isEditorFrame();
  return (
    <>
      {christmas && <Treeline />}
      <footer className={s.footer} data-cms-section="footer">
        <div className={s.footerInner}>
          <div className={s.footerBrand}>
            <img src={christmas ? logoGold : logoWhite} alt="" width="67" height="100" />
            <p className={s.footerWord}>ARCHITECT</p>
            {showTagline && <p className={s.footerTag}>{tagline}</p>}
          </div>
          <nav aria-label={t('footer.site')}>
            <p className={s.footerHead}>{t('footer.site')}</p>
            <ul className={s.footerList}>{FOOTER_SITE.map((n) => <li key={n.to}><Link to={href(n.to)}>{t(n.key)}</Link></li>)}</ul>
          </nav>
          <nav aria-label={t('footer.policies')} data-testid="footer-policies">
            <p className={s.footerHead}>{t('footer.policies')}</p>
            <ul className={s.footerList}>{policies.map((p) => <li key={p.key}><Link to={href(`/policies/${p.key}`)}>{p.title}</Link></li>)}</ul>
          </nav>
          <div data-testid="footer-contacts">
            <p className={s.footerHead}>{t('footer.contacts')}</p>
            <ul className={s.footerList}>
              {b.phone && <li><a href={telHref(b.phone)}>{b.phone}</a></li>}
              {b.email && <li><a href={`mailto:${b.email}`}>{b.email}</a></li>}
              {b.address && <li className={s.footerMuted}>{b.address}</li>}
              {b.social && b.social.length > 0 && <li className={s.footerSocial}>{b.social.map((x) => <a key={x.url} href={x.url} target="_blank" rel="noopener noreferrer">{SOCIAL_LABELS[x.network] || x.network}</a>)}</li>}
              <li><Link to={href('/contact')}>{t('footer.contactPage')}</Link></li>
            </ul>
          </div>
          <div className={s.footerBottom}>
            <p>{t('footer.copyright', { year: new Date().getFullYear() })}{b.legalName && b.taxId ? ` · ${t('footer.legalEntity', { name: b.legalName, tin: b.taxId })}` : ''}</p>
            <p>{t('footer.pricesAmd')}</p>
            <PaymentLogos tone="dark" label={t('footer.weAccept')} />
          </div>
        </div>
      </footer>
    </>
  );
}

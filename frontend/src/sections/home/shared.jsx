/** Building blocks shared by the homepage sections. */
import { Link } from 'react-router-dom';
import s from './home.module.css';
import { at } from './layout';
import { useI18n } from '../../i18n';
import { cx } from '../../utils/format';

/** Mobile copy override: "<field>_mobile" when the Figma mobile frame carries different text. */
export const mob = (c, k) => (c[`${k}_mobile`] !== undefined ? c[`${k}_mobile`] : c[k]);

/** Text that may differ between frames: renders one element per breakpoint only when needed. */
export function Txt({ c, k, d, m, f, mf, className, as: Tag = 'p' }) {
  const dv = c[k];
  const mv = mob(c, k);
  if (dv === mv) return dv ? <Tag {...at({ d, m, f, mf, className })}>{dv}</Tag> : null;
  return (
    <>
      {dv ? <Tag {...at({ d, f, className })}>{dv}</Tag> : null}
      {mv ? <Tag {...at({ m, mf: mf || f, className })}>{mv}</Tag> : null}
    </>
  );
}

/** CMS links are site-relative; the locale prefix is added here. */
export function CmsLink({ link, pos, className, children }) {
  const { href } = useI18n();
  if (!link || !link.href) return null;
  return <Link to={href(link.href)} {...at({ ...pos, className })}>{children || link.label}</Link>;
}

/** Decor plate rendered from the Figma Christmas frame (desktop 1440 / mobile 390). */
export function Plate({ desktop, mobile, top = 0, topM = 0 }) {
  if (!desktop) return null;
  return (
    <picture className={s.plate} style={{ '--plate-top': `${top}px`, '--plate-top-m': `${topM}px` }} aria-hidden="true">
      {mobile && <source media="(max-width: 1023px)" srcSet={mobile} />}
      <img src={desktop} alt="" />
    </picture>
  );
}

/** Temporary Figma bottle images: never AOP products; labelled as temporary for assistive tech. */
export function Bottle({ src, d, m }) {
  const { t } = useI18n();
  if (!src) return null;
  return <img src={src} alt={t('card.temporaryImage')} loading="lazy" {...at({ d, m, className: s.contain })} />;
}

export const Section = ({ bg, children, label }) => (
  <section className={s.section} style={{ '--bg': bg }} aria-label={label}>{children}</section>
);

export { s, cx, at };

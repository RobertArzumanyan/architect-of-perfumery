/**
 * Fixed-canvas renderer for the Figma content pages (same system as the homepage: 1440 / 390 design frames,
 * zoomed to the viewport). Text comes from the CMS page body; positions from the Figma layers.
 */
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import hs from '../../../sections/home/home.module.css';
import { at, canvas, useDesignZoom } from '../../../sections/home/layout';
import { useI18n } from '../../../i18n';
import { cx } from '../../../utils/format';

export { hs, cx, at };

/** One full page canvas. */
export function Page({ dh, mh, children }) {
  const ref = useRef(null);
  useDesignZoom(ref);
  return <div ref={ref} className={hs.home}><section className={hs.section}><div {...canvas(dh, mh)}>{children}</div></section></div>;
}

export const Rect = ({ d, m, bg, border, children }) => {
  const p = at({ d, m });
  return <div className={p.className} style={{ ...p.style, background: bg, border }}>{children}</div>;
};

export const Img = ({ src, d, m, fit = 'cover', alt = '' }) => (src ? <img src={src} alt={alt} {...at({ d, m, className: fit === 'cover' ? hs.cover : hs.contain })} /> : null);

/**
 * Text that keeps the desktop line breaks of the CMS copy on the 1440 frame and re-wraps on the 390 frame
 * (mobile Figma frames break the same copy differently): pass mw = mobile text width.
 */
export function Text({ v, d, m, f, mf, mw, className, as: Tag = 'p', center }) {
  if (!v) return null;
  const flowed = typeof v === 'string' ? v.replace(/\n/g, ' ') : v;
  const cls = cx(className, center && hs.center);
  if (!m) return <Tag {...at({ d, f, className: cls })}>{v}</Tag>;
  if (!d) return <Tag {...at({ m: mw ? [...m.slice(0, 2), mw] : m, mf: mf || f, className: cls })}>{mw ? flowed : v}</Tag>;
  return (
    <>
      <Tag {...at({ d, f, className: cls })}>{v}</Tag>
      <Tag {...at({ m: mw ? [...m.slice(0, 2), mw] : m, mf: mf || f, className: cls })}>{mw ? flowed : v}</Tag>
    </>
  );
}

export function LinkTo({ link, d, m, className, children }) {
  const { href } = useI18n();
  if (!link || !link.href) return null;
  return <Link to={href(link.href)} {...at({ d, m, className })}>{children || link.label}</Link>;
}

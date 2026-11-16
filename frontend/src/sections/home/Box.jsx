/** Absolutely positioned coloured/image box on the design canvas. */
import { at, s, cx } from './shared';

export default function Box({ d, m, bg, img, className, children, as: Tag = 'div', ...rest }) {
  const p = at({ d, m, className: cx(className) });
  return (
    <Tag className={p.className} style={{ ...p.style, background: bg, overflow: 'hidden' }} {...rest}>
      {img && <img src={img} alt="" aria-hidden="true" className={s.cover} style={{ width: '100%', height: '100%' }} />}
      {children}
    </Tag>
  );
}

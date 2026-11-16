/** Figma "Page Title" (Regular: cream; Christmas: emerald bokeh). */
import s from './layout.module.css';
import { useIsChristmas } from '../../store/ThemeContext';
import holidayBokeh from '../../assets/figma/photos/holiday-bokeh.jpg';
import bauble from '../../assets/figma/decor/bauble-red.svg';

export default function PageTitle({ eyebrow, title, text, meta, children }) {
  const christmas = useIsChristmas();
  return (
    <section className={s.pageTitle}>
      {christmas && <img className={s.pageTitleBg} src={holidayBokeh} alt="" aria-hidden="true" />}
      {christmas && <img src={bauble} alt="" aria-hidden="true" style={{ position: 'absolute', right: '9%', top: 70, width: 44, zIndex: 1 }} />}
      <div className={s.pageTitleInner}>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className={s.pageTitleTitle}>{title}</h1>
        {text && <p className={s.pageTitleText}>{text}</p>}
        {children}
      </div>
      {meta && <p className={s.pageTitleMeta}>{meta}</p>}
    </section>
  );
}

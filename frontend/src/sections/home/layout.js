/**
 * Figma coordinates → CSS variables for the design canvases (see home.module.css).
 * at({ d: [x, y, w, h], m: [x, y, w, h] }) — omit d or m to hide the element at that breakpoint;
 * x = 'c' centres horizontally. Text: add f: [desktopSize, desktopLineHeight], mf: [mobileSize, mobileLineHeight].
 */
import { useEffect } from 'react';
import s from './home.module.css';
import { cx } from '../../utils/format';

const px = (v) => (v === undefined || v === null ? undefined : `${v}px`);

export function at({ d, m, f, mf, className } = {}) {
  const style = {};
  const set = (pre, box) => {
    if (!box) return;
    const [x, y, w, h] = box;
    if (x !== 'c') style[`--${pre}x`] = px(x);
    style[`--${pre}y`] = px(y);
    if (w !== undefined) style[`--${pre}w`] = px(w);
    if (h !== undefined) style[`--${pre}h`] = px(h);
  };
  set('d', d); set('m', m);
  if (f) { style['--dfs'] = px(f[0]); style['--dlh'] = px(f[1]); }
  if (mf || f) { const t = mf || f; style['--mfs'] = px(t[0]); style['--mlh'] = px(t[1]); }
  const centred = (d && d[0] === 'c') || (m && m[0] === 'c');
  return {
    className: cx(s.abs, (f || mf) && s.tx, centred && s.center, !d && s.hideD, !m && s.hideM, className),
    style,
  };
}

/** Canvas heights: desktop/mobile Figma section heights. */
export const canvas = (dh, mh) => ({ className: s.canvas, style: { '--dh-c': `${dh}px`, '--mh-c': `${mh}px` } });

/** Zoom factor so the 1440 (≥1024 px) or 390 (<1024 px) design frame fits the viewport. */
export function useDesignZoom(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const apply = () => {
      const w = el.clientWidth || window.innerWidth;
      const z = w >= 1024 ? Math.min(1.25, Math.max(0.7, w / 1440)) : Math.min(1.6, Math.max(0.8, w / 390));
      el.style.setProperty('--dz', String(Math.round(z * 1000) / 1000));
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}

/** Line thumbnail: Regular #f7f5f0 box; Christmas "Photo / bottle-bg" with the two Figma snow-dot pairs (alternating). */
import s from './cart.module.css';
import { useIsChristmas } from '../../store/ThemeContext';
import { useI18n } from '../../i18n';
import bottleBg from '../../assets/figma/photos/bottle-bg.jpg';

const DOTS = [
  [[0.4, 56.4, 2.4], [35.8, 14.8, 1.8]],   // 33 Christmas, line 1 "Snow" 40×46 at (-2, 13)
  [[37.9, 27.2, 3.2], [7.4, 72.5, 2.4]],   // line 2 "Snow" 37×51 at (5, 24)
];

export default function CartThumb({ imageUrl, name, isPlaceholder, index = 0 }) {
  const christmas = useIsChristmas();
  const { t } = useI18n();
  return (
    <span className={s.thumb}>
      {christmas && <img className={s.thumbPhoto} src={bottleBg} alt="" aria-hidden="true" />}
      {christmas && (
        <svg className={s.dots} viewBox="0 0 110 150" aria-hidden="true">
          {DOTS[index % 2].map(([cx, cy, r]) => <circle key={`${cx}`} cx={cx} cy={cy} r={r} fill="#fff" opacity=".64" />)}
        </svg>
      )}
      {imageUrl && <img className={s.bottle} src={imageUrl} alt={isPlaceholder ? t('card.temporaryImage') : name} />}
    </span>
  );
}

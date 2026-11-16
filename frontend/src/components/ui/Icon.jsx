/** Icons exported from the Figma icon set (Regular — Components, 22 icons). Stroke follows currentColor. */
import search from '../../assets/figma/icons/search.svg?raw';
import user from '../../assets/figma/icons/user.svg?raw';
import heart from '../../assets/figma/icons/heart.svg?raw';
import bag from '../../assets/figma/icons/bag.svg?raw';
import menu from '../../assets/figma/icons/menu.svg?raw';
import close from '../../assets/figma/icons/close.svg?raw';
import plus from '../../assets/figma/icons/plus.svg?raw';
import minus from '../../assets/figma/icons/minus.svg?raw';
import check from '../../assets/figma/icons/check.svg?raw';
import checkSmall from '../../assets/figma/icons/check-small.svg?raw';
import calendar from '../../assets/figma/icons/calendar.svg?raw';
import filter from '../../assets/figma/icons/filter.svg?raw';
import gift from '../../assets/figma/icons/gift.svg?raw';
import truck from '../../assets/figma/icons/truck.svg?raw';
import bell from '../../assets/figma/icons/bell.svg?raw';
import card from '../../assets/figma/icons/card.svg?raw';
import grid from '../../assets/figma/icons/grid.svg?raw';
import warning from '../../assets/figma/icons/warning.svg?raw';
import chevronLeft from '../../assets/figma/icons/chevron-left.svg?raw';
import chevronRight from '../../assets/figma/icons/chevron-right.svg?raw';
import chevronDown from '../../assets/figma/icons/chevron-down-muted.svg?raw';
import chevronUp from '../../assets/figma/icons/chevron-up.svg?raw';

const ICONS = { search, user, heart, bag, menu, close, plus, minus, check, checkSmall, calendar, filter, gift, truck, bell, card, grid, warning, chevronLeft, chevronRight, chevronDown, chevronUp };

export default function Icon({ name, className, filled = false, title }) {
  const svg = ICONS[name];
  if (!svg) return null;
  return (
    <span
      className={className}
      style={{ display: 'inline-flex', lineHeight: 0, ...(filled ? { '--icon-fill': 'currentColor' } : null) }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

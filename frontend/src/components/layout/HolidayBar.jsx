/** Christmas "Holiday Bar": countdown to holiday_countdown_at (D27) — text is Figma placeholder copy. */
import { useEffect, useState } from 'react';
import s from './layout.module.css';
import { useI18n } from '../../i18n';
import { useTheme } from '../../store/ThemeContext';
import flake from '../../assets/figma/decor/snowflake.svg';

function remaining(target) {
  const ms = Math.max(0, new Date(target).getTime() - Date.now());
  return { days: String(Math.floor(ms / 86400000)).padStart(2, '0'), hours: String(Math.floor((ms % 86400000) / 3600000)).padStart(2, '0') };
}

export default function HolidayBar() {
  const { t } = useI18n();
  const { bootstrap } = useTheme();
  const target = bootstrap && bootstrap.holidayCountdownAt;
  const [r, setR] = useState(() => (target ? remaining(target) : { days: '00', hours: '00' }));
  useEffect(() => {
    if (!target) return undefined;
    setR(remaining(target));
    const id = setInterval(() => setR(remaining(target)), 60_000);
    return () => clearInterval(id);
  }, [target]);
  return (
    <div className={s.holidayBar} data-cms-section="holiday-bar">
      <img className={`${s.holidayFlake} ${s.flakeL}`} src={flake} alt="" />
      <span className={s.holidayD}>{t('holiday.bar', r)}</span>
      <span className={s.holidayM}>{t('holiday.barMobile', r)}</span>
      <img className={`${s.holidayFlake} ${s.flakeR}`} src={flake} alt="" />
    </div>
  );
}

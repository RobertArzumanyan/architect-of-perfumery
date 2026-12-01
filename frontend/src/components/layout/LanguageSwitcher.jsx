/** "EN · ՀՅ · РУ" — added to the header per owner decision (Phase 2 F.5 / D22 styling approval pending). */
import s from './layout.module.css';
import { useI18n } from '../../i18n';

export default function LanguageSwitcher({ className }) {
  const { locale, switchTo, t } = useI18n();
  return (
    <span className={className || s.lang} role="group" aria-label={t('lang.label')}>
      <button type="button" aria-current={locale === 'en'} onClick={() => switchTo('en')} lang="en">{t('lang.en')}</button>
      <span aria-hidden="true">·</span>
      <button type="button" aria-current={locale === 'hy'} onClick={() => switchTo('hy')} lang="hy">{t('lang.hy')}</button>
      <span aria-hidden="true">·</span>
      <button type="button" aria-current={locale === 'ru'} onClick={() => switchTo('ru')} lang="ru">{t('lang.ru')}</button>
    </span>
  );
}

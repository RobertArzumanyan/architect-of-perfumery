/**
 * Buy-N-get-M banner — layout of Figma 12/13/41 "Gift banner"; mechanic per Phase 1 decision 1 (gift added automatically).
 * Offer (nothing eligible in the cart yet): promotion title + terms (Figma 12).
 * Progress: "add n more" with a progress bar. Unlocked (Figma 13/41): the gift is in the cart; the button opens the cart.
 * Copy comes from the promotion (A15, editable per locale) with i18n fallbacks; all of it is D11 (owner approval pending).
 */
import s from './cart.module.css';
import { Button, Icon } from '../ui';
import { useCart } from '../../store/CartContext';
import { useTheme } from '../../store/ThemeContext';
import { useI18n } from '../../i18n';
import promoBg from '../../assets/figma/photos/promo-bg.jpg';

export default function GiftProgressBanner({ cart, showButton = true, showOffer = false }) {
  const { t } = useI18n();
  const { theme, bootstrap } = useTheme();
  const christmas = theme === 'christmas';
  const { openDrawer } = useCart();
  const summary = bootstrap && bootstrap.activePromotion;
  const promo = (cart && cart.promotion) || null;
  const progress = promo && promo.progress;
  const buyQty = (promo && promo.buyQty) || (summary && summary.buyQty);
  const getQty = (promo && promo.getQty) || (summary && summary.getQty);
  if (!buyQty) return null;

  const unlocked = !!(cart && cart.gifts && cart.gifts.length);
  const inProgress = !unlocked && progress && progress.eligibleUnits > 0;
  if (!unlocked && !inProgress && !showOffer) return null;

  const giftOut = cart && cart.issues && cart.issues.some((i) => i.code === 'GIFT_UNAVAILABLE');
  const have = progress && progress.nextGiftIn != null ? buyQty - progress.nextGiftIn : 0;
  let title; let text;
  if (unlocked) { title = t('promo.unlocked.title'); text = (summary && summary.bannerUnlocked) || t('promo.unlocked.text'); }
  else if (inProgress) { title = (summary && summary.title) || t('promo.locked.title', { buy: buyQty, get: getQty }); text = (summary && summary.bannerLocked) || t('promo.locked.text', { n: progress.nextGiftIn }); }
  else { title = (summary && summary.title) || t('promo.locked.title', { buy: buyQty, get: getQty }); text = summary && summary.terms; }
  if (giftOut) text = t('promo.giftUnavailable');

  return (
    <section className={s.banner} aria-live="polite">
      {christmas && <img className={s.bannerPhoto} src={promoBg} alt="" aria-hidden="true" />}
      <span className={s.bannerIcon}><Icon name="gift" /></span>
      <div className={s.bannerBody}>
        <h3 className={s.bannerTitle}>{title}</h3>
        {text && <p className={s.bannerText}>{text}</p>}
        {inProgress && progress.nextGiftIn != null && (
          <div className={s.bar} role="progressbar" aria-valuemin={0} aria-valuemax={buyQty} aria-valuenow={have} aria-label={t('promo.progress', { have, buy: buyQty })}>
            <i style={{ width: `${(have / buyQty) * 100}%` }} />
          </div>
        )}
      </div>
      {unlocked && showButton && <Button className={s.bannerBtn} variant={christmas ? 'gold' : 'primary'} onClick={openDrawer}>{t('promo.viewCart')}</Button>}
    </section>
  );
}

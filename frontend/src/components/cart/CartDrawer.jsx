/** 33 Popup-Cart-Drawer — 480 px panel under the header; lines, total, "Proceed to checkout". */
import { useNavigate } from 'react-router-dom';
import s from './cart.module.css';
import { Drawer, Button, Icon, LoadingState, ErrorState } from '../ui';
import { CartLines } from './CartLine';
import GiftProgressBanner from './GiftProgressBanner';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';
import { formatAmd } from '../../utils/format';

export default function CartDrawer() {
  const { t, href } = useI18n();
  const { cart, loading, error, refetch, drawerOpen, closeDrawer, count } = useCart();
  const navigate = useNavigate();
  const go = (path) => { closeDrawer(); navigate(href(path)); };
  const empty = cart && count === 0;

  return (
    <Drawer open={drawerOpen} onClose={closeDrawer} label={t('cart.title')} belowHeader>
      <div className={s.panel}>
        <div className={s.head}>
          <h2 className={s.title}>{t('cart.titleCount', { count })}</h2>
          <button type="button" className={s.close} onClick={closeDrawer} aria-label={t('nav.close')}><Icon name="close" /></button>
        </div>
        {loading && !cart && <LoadingState />}
        {error && !cart && <ErrorState error={error} onRetry={refetch} />}
        {empty && (
          <div className={s.empty}>
            <p style={{ fontSize: 18 }}>{t('cart.empty')}</p>
            <p className="muted">{t('cart.emptyText')}</p>
            <Button variant="secondary" onClick={() => go('/shop')}>{t('cart.continue')}</Button>
          </div>
        )}
        {cart && !empty && (
          <>
            <div className={s.lines}>
              <GiftProgressBanner cart={cart} showButton={false} />
              <CartLines cart={cart} onNavigate={closeDrawer} />
            </div>
            <div className={s.foot}>
              <div className={s.totalRow}><span>{t('cart.total')}</span><strong>{formatAmd(cart.totals.total)}</strong></div>
              <div className={s.cta}><Button variant="checkout" block onClick={() => go('/checkout')}>{t('cart.checkout')}</Button></div>
              <p style={{ marginTop: 12, textAlign: 'center' }}><button type="button" className="muted" onClick={() => go('/cart')} style={{ fontSize: 13, textDecoration: 'underline' }}>{t('cart.viewCart')}</button></p>
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}

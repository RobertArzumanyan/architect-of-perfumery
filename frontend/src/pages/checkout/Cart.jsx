/** 41 Shopping Cart. */
import { useNavigate } from 'react-router-dom';
import s from './checkout.module.css';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { CartLines } from '../../components/cart/CartLine';
import OrderSummary from '../../components/cart/OrderSummary';
import GiftProgressBanner from '../../components/cart/GiftProgressBanner';
import { Button, LoadingState, ErrorState, EmptyState } from '../../components/ui';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';

/** Checkout is blocked while a line cannot be fulfilled (server issues list). */
const busyCart = (cart) => cart.issues.some((i) => i.code === 'INSUFFICIENT_STOCK' || i.code === 'PRODUCT_UNAVAILABLE' || i.code === 'PRICE_NOT_SET');

export default function Cart() {
  const { t, href } = useI18n();
  const navigate = useNavigate();
  const { cart, error, refetch, count } = useCart();
  return (
    <>
      <Seo title={t('cart.title')} />
      <PageTitle eyebrow={t('cart.eyebrow')} title={t('cart.title')} meta={cart && count > 0 ? t('cart.itemsCount', { count }) : undefined} />
      <div className="container">
        {error && !cart && <ErrorState error={error} onRetry={refetch} />}
        {!cart && !error && <LoadingState />}
        {cart && count === 0 && <div style={{ padding: '40px 0 120px' }}><EmptyState title={t('cart.empty')} text={t('cart.emptyText')} action={<Button to={href('/shop')}>{t('cart.continue')}</Button>} /></div>}
        {cart && count > 0 && (
          <div className={s.layout}>
            <div>
              <div className={s.lines}><CartLines cart={cart} page /></div>
              <div className={s.banner}><GiftProgressBanner cart={cart} showButton={false} /></div>
            </div>
            <OrderSummary cart={cart} cta={<Button variant="checkout" block disabled={busyCart(cart)} onClick={() => navigate(href('/checkout'))}>{t('cart.checkout')}</Button>} />
          </div>
        )}
      </div>
    </>
  );
}

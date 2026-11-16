/** Storefront chrome: Holiday Bar (Christmas only), Header, page, Footer, cart drawer. */
import { Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Header from '../components/layout/Header';
import Footer from '../components/layout/Footer';
import HolidayBar from '../components/layout/HolidayBar';
import CartDrawer from '../components/cart/CartDrawer';
import { useIsChristmas } from '../store/ThemeContext';

export default function StoreLayout() {
  const christmas = useIsChristmas();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      {christmas && <HolidayBar />}
      <Header />
      <main id="main"><Outlet /></main>
      <Footer />
      <CartDrawer />
    </>
  );
}

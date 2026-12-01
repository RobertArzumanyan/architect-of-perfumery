/**
 * Route map. Storefront and account routes exist three times: unprefixed (English, default), /hy (Armenian), /ru (Russian).
 * Admin is not localised by URL (its Figma labels are fixed). Pages are lazy-loaded per area.
 */
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import StoreLayout from '../layouts/StoreLayout';
import { RequireAuth, RequireStaff } from './guards';
import { LoadingState } from '../components/ui';
import Home from '../pages/Home';
import NotFound from '../pages/NotFound';

const Shop = lazy(() => import('../pages/shop/Shop'));
const Product = lazy(() => import('../pages/product/Product'));
const Cart = lazy(() => import('../pages/checkout/Cart'));
const Checkout = lazy(() => import('../pages/checkout/Checkout'));
const PaymentResult = lazy(() => import('../pages/checkout/PaymentResult'));
const ContentPage = lazy(() => import('../pages/content/ContentPage'));
const Laboratory = lazy(() => import('../pages/content/Laboratory'));
const Booking = lazy(() => import('../pages/booking/Booking'));
const BookingConfirmation = lazy(() => import('../pages/booking/BookingConfirmation'));
const GiftCard = lazy(() => import('../pages/giftcard/GiftCard'));
const AuthPages = lazy(() => import('../pages/auth/AuthPages').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('../pages/auth/AuthPages').then((m) => ({ default: m.Register })));
const Forgot = lazy(() => import('../pages/auth/AuthPages').then((m) => ({ default: m.ForgotPassword })));
const Reset = lazy(() => import('../pages/auth/AuthPages').then((m) => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('../pages/auth/AuthPages').then((m) => ({ default: m.VerifyEmail })));
const AcceptInvite = lazy(() => import('../pages/auth/AcceptInvite'));
const AccountLayout = lazy(() => import('../layouts/AccountLayout'));
const AdminLayout = lazy(() => import('../layouts/AdminLayout'));
const SiteEditor = lazy(() => import('../pages/admin/siteEditor/SiteEditor'));
const MediaPage = lazy(() => import('../pages/admin/siteEditor/MediaPage'));
const DesktopLogin = lazy(() => import('../desktop/DesktopLogin'));
const PolicyPage = lazy(() => import('../pages/legal/PolicyPage'));
const ContactPage = lazy(() => import('../pages/legal/ContactPage'));

const acc = (name) => lazy(() => import('../pages/account/AccountPages').then((m) => ({ default: m[name] })));
const adm = (name) => lazy(() => import('../pages/admin/AdminPages').then((m) => ({ default: m[name] })));
const A = Object.fromEntries(['Dashboard', 'Personal', 'Orders', 'OrderDetail', 'Wishlist', 'Passport', 'GiftCards', 'Bookings', 'Addresses', 'Notifications', 'Settings', 'Password'].map((n) => [n, acc(n)]));
const M = Object.fromEntries(['Dashboard', 'Analytics', 'Orders', 'Products', 'Collections', 'Categories', 'Inventory', 'Customers', 'ScentPassports', 'GiftCards',
  'BookingsCalendar', 'BookingManagement', 'Promo', 'Content', 'Homepage', 'UsersRoles', 'Notifications', 'Settings', 'Payments', 'PaymentTransactions', 'Delivery', 'Legal'].map((n) => [n, adm(n)]));

function storeRoutes() {
  return (
    <>
      <Route index element={<Home />} />
      <Route path="shop" element={<Shop />} />
      <Route path="product/:slug" element={<Product />} />
      <Route path="cart" element={<Cart />} />
      <Route path="checkout" element={<Checkout />} />
      <Route path="checkout/success/:number" element={<PaymentResult outcome="success" />} />
      <Route path="checkout/failed/:number" element={<PaymentResult outcome="failed" />} />
      <Route path="checkout/cancelled/:number" element={<PaymentResult outcome="cancelled" />} />
      <Route path="checkout/pending/:number" element={<PaymentResult outcome="pending" />} />
      <Route path="maison-de-parfum" element={<ContentPage slug="maison-de-parfum" />} />
      <Route path="architect-of-perfumery" element={<ContentPage slug="architect-of-perfumery" />} />
      <Route path="iaapf" element={<ContentPage slug="iaapf" />} />
      <Route path="arsenyan" element={<ContentPage slug="arsenyan" />} />
      {/* Legal policies (versioned, Admin → Legal); public, no sign-in. */}
      <Route path="policies/:key" element={<PolicyPage />} />
      <Route path="policies/:key/v/:version" element={<PolicyPage />} />
      <Route path="contact" element={<ContactPage />} />
      <Route path="laboratory" element={<Laboratory />} />
      <Route path="booking" element={<Booking />} />
      <Route path="booking/confirmation/:ref" element={<BookingConfirmation />} />
      <Route path="gift-card" element={<GiftCard />} />
      <Route path="login" element={<AuthPages />} />
      <Route path="register" element={<Register />} />
      <Route path="forgot-password" element={<Forgot />} />
      <Route path="reset-password/:token" element={<Reset />} />
      <Route path="verify-email/:token" element={<VerifyEmail />} />
      <Route path="scent-passport" element={<RequireAuth><A.Passport /></RequireAuth>} />
      <Route path="account" element={<RequireAuth><AccountLayout /></RequireAuth>}>
        <Route index element={<A.Dashboard />} />
        <Route path="personal" element={<A.Personal />} />
        <Route path="orders" element={<A.Orders />} />
        <Route path="orders/:number" element={<A.OrderDetail />} />
        <Route path="wishlist" element={<A.Wishlist />} />
        <Route path="passport" element={<A.Passport />} />
        <Route path="gift-cards" element={<A.GiftCards />} />
        <Route path="bookings" element={<A.Bookings />} />
        <Route path="addresses" element={<A.Addresses />} />
        <Route path="notifications" element={<A.Notifications />} />
        <Route path="settings" element={<A.Settings />} />
        <Route path="password" element={<A.Password />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </>
  );
}

const ADMIN_ROUTES = [['', 'Dashboard'], ['analytics', 'Analytics'], ['orders', 'Orders'], ['products', 'Products'], ['collections', 'Collections'], ['categories', 'Categories'],
  ['inventory', 'Inventory'], ['customers', 'Customers'], ['scent-passports', 'ScentPassports'], ['gift-cards', 'GiftCards'], ['bookings-calendar', 'BookingsCalendar'],
  ['bookings', 'BookingManagement'], ['promo', 'Promo'], ['content', 'Content'], ['homepage', 'Homepage'], ['users', 'UsersRoles'], ['notifications', 'Notifications'],
  ['settings', 'Settings'], ['payments', 'Payments'], ['payment-transactions', 'PaymentTransactions'], ['delivery', 'Delivery'], ['legal', 'Legal']];

export default function AppRoutes() {
  return (
    <Suspense fallback={<LoadingState />}>
      <Routes>
        <Route path="/admin/accept-invite/:token" element={<AcceptInvite />} />
        <Route path="/desktop/login" element={<DesktopLogin />} />
        <Route path="/admin/site-editor" element={<RequireStaff permission="site_editor.manage"><SiteEditor /></RequireStaff>} />
        <Route path="/admin" element={<RequireStaff><AdminLayout /></RequireStaff>}>
          <Route path="media" element={<RequireStaff permission="site_editor.manage"><MediaPage /></RequireStaff>} />
          {ADMIN_ROUTES.map(([p, c]) => { const C = M[c]; return p ? <Route key={p} path={p} element={<C />} /> : <Route key="i" index element={<C />} />; })}
        </Route>
        <Route path="/hy" element={<StoreLayout />}>{storeRoutes()}</Route>
        <Route path="/ru" element={<StoreLayout />}>{storeRoutes()}</Route>
        <Route path="/" element={<StoreLayout />}>{storeRoutes()}</Route>
      </Routes>
    </Suspense>
  );
}

/** Barrel for the lazily loaded admin area. */
export { default as Dashboard, Analytics } from './Dashboard';
export { Products, Collections, Categories, Inventory } from './Catalog';
export { Orders, Customers, GiftCards, Promo } from './Sales';
export { BookingsCalendar, BookingManagement, ScentPassports } from './Operations';
export { Content, Homepage, UsersRoles, Notifications, Settings, Delivery } from './Config';
export { PaymentSettings as Payments, PaymentTransactions } from './payments/PaymentsAdmin';
export { default as Legal } from './legal/LegalAdmin';

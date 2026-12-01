/** Typed-by-convention wrappers for every endpoint the web app uses (one place to change paths). */
import { api, newIdempotencyKey } from './http';

export const publicApi = {
  bootstrap: () => api.get('/public/bootstrap'),
  theme: () => api.get('/public/theme'),
  homepage: (theme) => api.get('/content/homepage', { query: { theme } }),
  page: (slug) => api.get(`/content/pages/${slug.split('/').map(encodeURIComponent).join('/')}`),
  collections: () => api.get('/content/collections'),
};
/** Legal policies (bank VPOS compliance): public, no sign-in. */
export const legalApi = {
  overview: () => api.get('/public/legal'),
  policy: (key) => api.get(`/public/legal/policies/${encodeURIComponent(key)}`),
  version: (key, v) => api.get(`/public/legal/policies/${encodeURIComponent(key)}/versions/${encodeURIComponent(v)}`),
};
export const authApi = {
  me: () => api.get('/auth/me'),
  login: (b) => api.post('/auth/login', b),
  register: (b) => api.post('/auth/register', b),
  logout: () => api.post('/auth/logout'),
  forgot: (b) => api.post('/auth/forgot-password', b),
  reset: (b) => api.post('/auth/reset-password', b),
  acceptInvite: (b) => api.post('/auth/accept-invite', b),
  verifyEmail: (token) => api.post('/auth/verify-email', { token }),
  resendVerification: () => api.post('/auth/resend-verification'),
};
export const catalogApi = {
  products: (query) => api.get('/products', { query }),
  product: (slug) => api.get(`/products/${encodeURIComponent(slug)}`),
  similar: (slug) => api.get(`/products/${encodeURIComponent(slug)}/similar`),
  filters: () => api.get('/filters'),
  suggest: (q) => api.get('/search/suggest', { query: { q } }),
};
export const cartApi = {
  get: (deliveryMethodId) => api.get('/cart', { query: { deliveryMethodId } }),
  add: (b) => api.post('/cart/items', b),
  update: (id, b) => api.patch(`/cart/items/${id}`, b),
  remove: (id) => api.del(`/cart/items/${id}`),
  addGiftCard: (b) => api.post('/cart/gift-cards', b),
  removeGiftCard: (id) => api.del(`/cart/gift-cards/${id}`),
  applyPromo: (code) => api.post('/cart/promo-code', { code }),
  removePromo: () => api.del('/cart/promo-code'),
  applyGiftCard: (code) => api.post('/cart/applied-gift-cards', { code }),
  removeAppliedGiftCard: (id) => api.del(`/cart/applied-gift-cards/${id}`),
};
export const checkoutApi = {
  quote: (deliveryMethodId, email) => api.get('/checkout/quote', { query: { deliveryMethodId, email } }),
  placeOrder: (b, key = newIdempotencyKey()) => api.post('/checkout/orders', b, { idempotencyKey: key }),
  status: (number, email) => api.get(`/checkout/orders/${encodeURIComponent(number)}/status`, { query: { email } }),
  retry: (number, paymentMethod) => api.post(`/checkout/orders/${encodeURIComponent(number)}/retry-payment`, paymentMethod ? { paymentMethod } : {}),
};
export const wishlistApi = {
  list: () => api.get('/wishlist'),
  add: (productId) => api.post(`/wishlist/${productId}`),
  remove: (productId) => api.del(`/wishlist/${productId}`),
};
export const accountApi = {
  dashboard: () => api.get('/account/dashboard'),
  profile: () => api.get('/account/profile'),
  updateProfile: (b) => api.patch('/account/profile', b),
  updateSettings: (b) => api.patch('/account/settings', b),
  changePassword: (b) => api.patch('/account/password', b),
  deleteAccount: (b) => api.post('/account/delete', b),
  orders: (page) => api.get('/account/orders', { query: { page } }),
  order: (number) => api.get(`/account/orders/${encodeURIComponent(number)}`),
  addresses: () => api.get('/account/addresses'),
  createAddress: (b) => api.post('/account/addresses', b),
  updateAddress: (id, b) => api.patch(`/account/addresses/${id}`, b),
  deleteAddress: (id) => api.del(`/account/addresses/${id}`),
  giftCards: () => api.get('/account/gift-cards'),
  claimGiftCard: (code) => api.post('/account/gift-cards', { code }),
  bookings: () => api.get('/account/bookings'),
  notifications: () => api.get('/account/notifications'),
  readNotification: (id) => api.post(`/account/notifications/${id}/read`),
  passport: () => api.get('/account/scent-passport'),
};
export const bookingApi = {
  services: () => api.get('/booking/services'),
  availability: (month, service = 'lab_visit') => api.get('/booking/availability', { query: { month, service } }),
  slots: (date, service = 'lab_visit') => api.get('/booking/slots', { query: { date, service } }),
  book: (b, key = newIdempotencyKey()) => api.post('/booking/bookings', b, { idempotencyKey: key }),
  byRef: (ref, email) => api.get(`/booking/bookings/${ref}`, { query: { email } }),
  cancel: (ref, email) => api.post(`/booking/bookings/${ref}/cancel`, { email }),
  icsUrl: (ref, email) => `/api/v1/booking/bookings/${ref}/ics${email ? `?email=${encodeURIComponent(email)}` : ''}`,
  labRequest: (b, key = newIdempotencyKey()) => api.post('/lab-requests', b, { idempotencyKey: key }),
};
export const giftCardApi = {
  options: () => api.get('/gift-cards/options'),
  balance: (code) => api.post('/gift-cards/check-balance', { code }),
};
export const adminApi = {
  get: (p, query) => api.get(`/admin${p}`, { query }),
  post: (p, b) => api.post(`/admin${p}`, b),
  patch: (p, b) => api.patch(`/admin${p}`, b),
  put: (p, b) => api.put(`/admin${p}`, b),
  del: (p) => api.del(`/admin${p}`),
};

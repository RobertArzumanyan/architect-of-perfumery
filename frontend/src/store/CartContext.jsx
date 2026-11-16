/** Cart = server-priced view (incl. computed Buy 5 Get 1 gifts). The client never prices anything. */
import { createContext, useCallback, useContext, useState } from 'react';
import { cartApi } from '../services/endpoints';
import { setCache, useApi } from '../hooks/useApi';

const CartContext = createContext(null);
const KEY = 'cart';

export function CartProvider({ children }) {
  const { data: cart, loading, error, refetch } = useApi(KEY, () => cartApi.get(), { staleMs: 10_000 });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (fn, { open = false } = {}) => {
    setBusy(true);
    try {
      const view = await fn();
      setCache(KEY, view);
      if (open) setDrawerOpen(true);
      return view;
    } finally { setBusy(false); }
  }, []);

  const value = {
    cart, loading, error, busy, refetch, drawerOpen,
    openDrawer: () => setDrawerOpen(true), closeDrawer: () => setDrawerOpen(false),
    add: (variantId, quantity = 1, giftWrapOptionId = null) => run(() => cartApi.add({ variantId, quantity, giftWrapOptionId }), { open: true }),
    update: (itemId, quantity, giftWrapOptionId) => run(() => cartApi.update(itemId, { quantity, giftWrapOptionId })),
    remove: (itemId) => run(() => cartApi.remove(itemId)),
    addGiftCard: (b) => run(() => cartApi.addGiftCard(b), { open: true }),
    removeGiftCard: (id) => run(() => cartApi.removeGiftCard(id)),
    applyPromo: (code) => run(() => cartApi.applyPromo(code)),
    removePromo: () => run(() => cartApi.removePromo()),
    applyGiftCard: (code) => run(() => cartApi.applyGiftCard(code)),
    removeAppliedGiftCard: (id) => run(() => cartApi.removeAppliedGiftCard(id)),
    count: cart ? cart.itemCount : 0,
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);

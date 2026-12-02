import type { CartItem } from './types';

const KEY = 'broffees_cart';
export const CART_EVENT = 'cart:updated';

const isValid = (i: Partial<CartItem>): i is CartItem =>
  typeof i?.sku === 'string' && typeof i.qty === 'number' && i.qty > 0 && typeof i.grind === 'string';

export function readCart(): CartItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    // Descarta ítems del formato anterior (sin SKU).
    return Array.isArray(raw) ? raw.filter(isValid) : [];
  } catch {
    return [];
  }
}

export function writeCart(items: CartItem[]): void {
  localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(CART_EVENT));
}

export function addItem(item: CartItem): void {
  const cart = readCart();
  const match = cart.find((e) => e.sku === item.sku && e.grind === item.grind);
  if (match) match.qty = Math.min(50, match.qty + item.qty);
  else cart.push(item);
  writeCart(cart);
}

export function updateQty(index: number, qty: number): void {
  const cart = readCart();
  if (!cart[index]) return;
  cart[index].qty = Math.max(1, Math.min(50, qty));
  writeCart(cart);
}

export function removeItem(index: number): void {
  const cart = readCart();
  cart.splice(index, 1);
  writeCart(cart);
}

export const clearCart = () => writeCart([]);

export const cartCount = () => readCart().reduce((sum, i) => sum + i.qty, 0);

/** Lo único que se envía a la API: SKU, molienda y cantidad. */
export const cartPayload = () => readCart().map(({ sku, grind, qty }) => ({ sku, grind, qty }));

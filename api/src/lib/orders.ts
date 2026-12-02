import { supabase } from './supabase.js';
import { apiError, assertNoDbError } from './errors.js';
import type { Quote } from './quote.js';
import type { Customer } from '../schemas.js';

export interface OrderRow {
  id: string;
  number: string;
  public_token: string;
  status: string;
  market: 'national' | 'international';
  currency: 'USD' | 'CRC';
  payment_method: 'paypal' | 'sinpe';
  subtotal: number;
  shipping: number;
  total: number;
  customer_name: string;
  email: string;
  phone: string;
  country: string;
  address: Record<string, string>;
  note: string | null;
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  sinpe_receipt_path: string | null;
  created_at: string;
}

export interface OrderItemRow {
  product_name: string;
  sku: string;
  weight_g: number;
  grind: string;
  qty: number;
  unit_price: number;
}

/** Crea el pedido en estado pending_payment con los precios ya calculados por buildQuote. */
export async function createOrder(quote: Quote, customer: Customer): Promise<OrderRow> {
  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      market: quote.market,
      currency: quote.currency,
      payment_method: quote.paymentMethod,
      subtotal: quote.subtotal,
      shipping: quote.shipping,
      total: quote.total,
      customer_name: customer.name,
      email: customer.email.toLowerCase(),
      phone: customer.phone,
      country: quote.country,
      address: customer.address,
      note: customer.note || null,
    })
    .select('*')
    .single();
  assertNoDbError(error, 'insert order');

  const { error: itemsError } = await supabase.from('order_items').insert(
    quote.lines.map((l) => ({
      order_id: order.id,
      variant_id: l.variantId,
      sku: l.sku,
      product_name: l.productName,
      weight_g: l.weightG,
      grind: l.grind,
      qty: l.qty,
      unit_price: l.unitPrice,
    })),
  );
  if (itemsError) {
    await supabase.from('orders').delete().eq('id', order.id);
    assertNoDbError(itemsError, 'insert order_items');
  }

  return order as OrderRow;
}

export async function getOrderItems(orderId: string): Promise<OrderItemRow[]> {
  const { data, error } = await supabase
    .from('order_items')
    .select('product_name, sku, weight_g, grind, qty, unit_price')
    .eq('order_id', orderId);
  assertNoDbError(error, 'order_items');
  return (data ?? []) as OrderItemRow[];
}

/** Busca un pedido por número + token público (el token solo lo conoce quien hizo el pedido). */
export async function findOrderForCustomer(number: string, token: string): Promise<OrderRow> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(token);
  if (!isUuid) throw apiError(404, 'Pedido no encontrado.');
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('number', number)
    .eq('public_token', token)
    .maybeSingle();
  assertNoDbError(error, 'find order');
  if (!data) throw apiError(404, 'Pedido no encontrado.');
  return data as OrderRow;
}

export async function markOrderPaid(orderId: string, captureId?: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('mark_order_paid', {
    p_order_id: orderId,
    p_capture_id: captureId ?? null,
  });
  assertNoDbError(error, 'mark_order_paid');
  return data === true;
}

/** Vista del pedido que se le puede mostrar al cliente (sin datos internos). */
export function publicOrder(order: OrderRow, items: OrderItemRow[]) {
  return {
    number: order.number,
    status: order.status,
    market: order.market,
    currency: order.currency,
    paymentMethod: order.payment_method,
    subtotal: Number(order.subtotal),
    shipping: Number(order.shipping),
    total: Number(order.total),
    customerName: order.customer_name,
    createdAt: order.created_at,
    hasSinpeReceipt: Boolean(order.sinpe_receipt_path),
    items: items.map((i) => ({
      name: i.product_name,
      sku: i.sku,
      weightG: i.weight_g,
      grind: i.grind,
      qty: i.qty,
      unitPrice: Number(i.unit_price),
    })),
  };
}

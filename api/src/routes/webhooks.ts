import { Hono } from 'hono';
import { supabase } from '../lib/supabase.js';
import { getOrderItems, markOrderPaid, type OrderRow } from '../lib/orders.js';
import { verifyWebhookSignature, type PayPalCapture } from '../lib/paypal.js';
import { sendOrderPaidEmails } from '../lib/email.js';
import { toMinor } from '../lib/money.js';

interface PayPalWebhookEvent {
  id: string;
  event_type: string;
  resource: PayPalCapture & { supplementary_data?: { related_ids?: { order_id?: string } } };
}

/**
 * Webhook de PayPal: respaldo por si el cliente cierra el navegador antes de la captura,
 * o si el pago queda PENDING y se completa después. Todas las operaciones son idempotentes.
 */
export const webhooks = new Hono().post('/paypal', async (c) => {
  const raw = await c.req.text();
  let event: PayPalWebhookEvent;
  try {
    event = JSON.parse(raw);
  } catch {
    return c.json({ error: 'invalid json' }, 400);
  }

  const valid = await verifyWebhookSignature(c.req.raw.headers, event).catch((err) => {
    console.error('[webhook] error verificando firma', err);
    return false;
  });
  if (!valid) return c.json({ error: 'invalid signature' }, 400);

  const capture = event.resource;
  const order = await findOrder(capture);
  if (!order) {
    console.warn(`[webhook] ${event.event_type} sin pedido asociado (${event.id})`);
    return c.json({ ok: true });
  }

  switch (event.event_type) {
    case 'PAYMENT.CAPTURE.COMPLETED': {
      const amountOk =
        capture.amount?.currency_code === 'USD' &&
        toMinor(Number(capture.amount.value), 'USD') === toMinor(order.total, 'USD');
      if (!amountOk) {
        console.error(`[webhook] monto no coincide en ${order.number}`);
        await supabase.from('orders').update({ admin_note: `Webhook: monto ${capture.amount?.value} no coincide` }).eq('id', order.id);
        break;
      }
      if (await markOrderPaid(order.id, capture.id)) {
        await sendOrderPaidEmails(order, await getOrderItems(order.id));
      }
      break;
    }
    case 'PAYMENT.CAPTURE.DENIED':
      await supabase.from('orders').update({ status: 'cancelled', admin_note: 'PayPal: captura denegada' })
        .eq('id', order.id).eq('status', 'pending_payment');
      break;
    case 'PAYMENT.CAPTURE.REFUNDED':
      await supabase.from('orders').update({ status: 'refunded' }).eq('id', order.id);
      break;
    default:
      break;
  }
  return c.json({ ok: true });
});

async function findOrder(capture: PayPalWebhookEvent['resource']): Promise<OrderRow | null> {
  if (capture?.custom_id && /^[0-9a-f-]{36}$/i.test(capture.custom_id)) {
    const { data } = await supabase.from('orders').select('*').eq('id', capture.custom_id).maybeSingle();
    if (data) return data as OrderRow;
  }
  const ppOrderId = capture?.supplementary_data?.related_ids?.order_id;
  if (ppOrderId) {
    const { data } = await supabase.from('orders').select('*').eq('paypal_order_id', ppOrderId).maybeSingle();
    if (data) return data as OrderRow;
  }
  return null;
}

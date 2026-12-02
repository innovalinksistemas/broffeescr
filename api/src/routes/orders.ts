import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { env } from '../env.js';
import { supabase } from '../lib/supabase.js';
import { apiError, assertNoDbError } from '../lib/errors.js';
import { buildQuote } from '../lib/quote.js';
import { parseJson } from '../lib/validate.js';
import { checkoutSchema } from '../schemas.js';
import { toMinor } from '../lib/money.js';
import {
  createOrder,
  findOrderForCustomer,
  getOrderItems,
  markOrderPaid,
  publicOrder,
  type OrderRow,
} from '../lib/orders.js';
import { capturePayPalOrder, createPayPalOrder, PayPalError } from '../lib/paypal.js';
import { sendOrderPaidEmails, sendSinpeCreatedEmail, sendSinpeReceiptEmail } from '../lib/email.js';

const RECEIPT_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const sinpeInfo = (order: OrderRow) => ({
  phone: env.SINPE_PHONE,
  name: env.SINPE_NAME,
  amount: Number(order.total),
  reference: order.number,
});

export const orders = new Hono()
  // ---------------------------------------------------------------- PayPal (internacional, USD)
  .post('/paypal', async (c) => {
    const input = await parseJson(c, checkoutSchema);
    const quote = await buildQuote(input);
    if (quote.paymentMethod !== 'paypal') {
      throw apiError(400, 'Para envíos dentro de Costa Rica el pago es por SINPE Móvil.', 'WRONG_METHOD');
    }

    const order = await createOrder(quote, input.customer);
    try {
      const ppOrder = await createPayPalOrder(order, quote, input.customer);
      const { error } = await supabase.from('orders').update({ paypal_order_id: ppOrder.id }).eq('id', order.id);
      assertNoDbError(error, 'save paypal_order_id');
      return c.json({ number: order.number, token: order.public_token, paypalOrderId: ppOrder.id });
    } catch (err) {
      await supabase.from('orders').update({ status: 'cancelled', admin_note: 'Falló la creación en PayPal' }).eq('id', order.id);
      if (err instanceof PayPalError) {
        console.error('[paypal] create', err.status, JSON.stringify(err.body));
        const field = err.body.details?.[0]?.field ?? '';
        if (field.includes('address') || field.includes('shipping')) {
          throw apiError(422, 'PayPal rechazó la dirección de envío. Revisa ciudad, estado y código postal.', 'ADDRESS');
        }
        throw apiError(502, 'No pudimos iniciar el pago con PayPal. Intenta de nuevo.', 'PAYPAL');
      }
      throw err;
    }
  })

  .post('/paypal/:paypalOrderId/capture', async (c) => {
    const paypalOrderId = c.req.param('paypalOrderId');
    const { data, error } = await supabase.from('orders').select('*').eq('paypal_order_id', paypalOrderId).maybeSingle();
    assertNoDbError(error, 'find order by paypal id');
    if (!data) throw apiError(404, 'Pedido no encontrado.');
    const order = data as OrderRow;

    const done = { number: order.number, token: order.public_token };
    if (order.status !== 'pending_payment') return c.json({ ...done, status: order.status });

    let capture;
    try {
      capture = await capturePayPalOrder(paypalOrderId, order.id);
    } catch (err) {
      if (err instanceof PayPalError) {
        console.error('[paypal] capture', err.status, JSON.stringify(err.body));
        if (err.issue === 'INSTRUMENT_DECLINED') {
          // El frontend llama actions.restart() para que el cliente elija otro medio de pago.
          throw apiError(422, 'PayPal rechazó el medio de pago. Elige otro.', 'INSTRUMENT_DECLINED');
        }
        throw apiError(502, 'No pudimos confirmar el pago con PayPal.', 'PAYPAL');
      }
      throw err;
    }

    if (!capture) throw apiError(502, 'PayPal no devolvió la captura.', 'PAYPAL');

    const amountOk =
      capture.amount.currency_code === 'USD' && toMinor(Number(capture.amount.value), 'USD') === toMinor(order.total, 'USD');
    if (!amountOk) {
      console.error(`[paypal] monto no coincide en ${order.number}: ${capture.amount.value} vs ${order.total}`);
      await supabase
        .from('orders')
        .update({ paypal_capture_id: capture.id, admin_note: `Monto capturado ${capture.amount.value} no coincide` })
        .eq('id', order.id);
      throw apiError(409, 'Hubo un problema verificando el monto. Te contactaremos.', 'AMOUNT_MISMATCH');
    }

    if (capture.status === 'COMPLETED') {
      const changed = await markOrderPaid(order.id, capture.id);
      if (changed) await sendOrderPaidEmails(order, await getOrderItems(order.id));
      return c.json({ ...done, status: 'paid' });
    }

    if (capture.status === 'PENDING') {
      // Pago en revisión por PayPal: el webhook PAYMENT.CAPTURE.COMPLETED lo confirmará.
      await supabase.from('orders').update({ paypal_capture_id: capture.id }).eq('id', order.id);
      return c.json({ ...done, status: 'pending_payment' });
    }

    throw apiError(422, 'El pago no fue aprobado. Intenta con otro medio de pago.', 'INSTRUMENT_DECLINED');
  })

  // ---------------------------------------------------------------- SINPE Móvil (nacional, CRC)
  .post('/sinpe', async (c) => {
    const input = await parseJson(c, checkoutSchema);
    const quote = await buildQuote(input);
    if (quote.paymentMethod !== 'sinpe') {
      throw apiError(400, 'SINPE Móvil solo está disponible para envíos en Costa Rica.', 'WRONG_METHOD');
    }
    const order = await createOrder(quote, input.customer);
    await sendSinpeCreatedEmail(order, await getOrderItems(order.id));
    return c.json({ number: order.number, token: order.public_token, sinpe: sinpeInfo(order) });
  })

  .post('/:number/sinpe-receipt', bodyLimit({ maxSize: MAX_RECEIPT_BYTES + 64 * 1024 }), async (c) => {
    const body = await c.req.parseBody();
    const token = typeof body.token === 'string' ? body.token : '';
    const file = body.file;

    const order = await findOrderForCustomer(c.req.param('number'), token);
    if (order.payment_method !== 'sinpe' || !['pending_payment', 'awaiting_verification'].includes(order.status)) {
      throw apiError(409, 'Este pedido ya no acepta comprobantes.');
    }
    if (!(file instanceof File)) throw apiError(400, 'Adjunta el comprobante.');
    const ext = RECEIPT_TYPES[file.type];
    if (!ext) throw apiError(400, 'Formato no permitido. Usa JPG, PNG, WEBP, HEIC o PDF.');
    if (file.size > MAX_RECEIPT_BYTES) throw apiError(400, 'El archivo supera 5 MB.');

    const path = `${order.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('sinpe-receipts')
      .upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
    assertNoDbError(uploadError, 'upload receipt');

    const { error } = await supabase
      .from('orders')
      .update({ sinpe_receipt_path: path, status: 'awaiting_verification' })
      .eq('id', order.id);
    assertNoDbError(error, 'update receipt');

    await sendSinpeReceiptEmail(order);
    return c.json({ number: order.number, status: 'awaiting_verification' });
  })

  // ---------------------------------------------------------------- Estado del pedido
  .get('/:number', async (c) => {
    const order = await findOrderForCustomer(c.req.param('number'), c.req.query('token') ?? '');
    const items = await getOrderItems(order.id);
    return c.json({
      ...publicOrder(order, items),
      sinpe: order.payment_method === 'sinpe' ? sinpeInfo(order) : undefined,
    });
  });

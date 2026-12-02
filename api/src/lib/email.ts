import { env } from '../env.js';
import type { OrderItemRow, OrderRow } from './orders.js';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const formatMoney = (value: number, currency: 'USD' | 'CRC') =>
  new Intl.NumberFormat(currency === 'CRC' ? 'es-CR' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'CRC' ? 0 : 2,
  }).format(Number(value));

/** Envía un email con Resend. Si no hay RESEND_API_KEY, solo lo registra (útil en desarrollo). */
async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  if (!to) return;
  if (!env.RESEND_API_KEY) {
    console.info(`[email] (sin RESEND_API_KEY) para=${to} asunto="${subject}"`);
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, html }),
    });
    if (!res.ok) console.error('[email] Resend respondió', res.status, await res.text());
  } catch (err) {
    console.error('[email] error enviando', err);
  }
}

function itemsTable(order: OrderRow, items: OrderItemRow[]) {
  const rows = items
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.product_name)} · ${i.weight_g}g · ${escapeHtml(i.grind)}</td>` +
        `<td align="right">${i.qty} × ${formatMoney(i.unit_price, order.currency)}</td></tr>`,
    )
    .join('');
  return `<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:14px">${rows}
    <tr><td>Envío</td><td align="right">${formatMoney(order.shipping, order.currency)}</td></tr>
    <tr><td><strong>Total</strong></td><td align="right"><strong>${formatMoney(order.total, order.currency)}</strong></td></tr>
  </table>`;
}

const orderUrl = (order: OrderRow) =>
  `${env.SITE_URL}/pedido?n=${encodeURIComponent(order.number)}&t=${order.public_token}`;

export async function sendOrderPaidEmails(order: OrderRow, items: OrderItemRow[]) {
  await sendEmail(
    order.email,
    `Recibimos tu pago · Pedido ${order.number}`,
    `<p>Hola ${escapeHtml(order.customer_name)},</p>
     <p>¡Gracias por tu compra! Confirmamos el pago de tu pedido <strong>${order.number}</strong>.
     Lo tostamos y preparamos en La Fortuna y te avisaremos cuando salga.</p>
     ${itemsTable(order, items)}
     <p><a href="${orderUrl(order)}">Ver estado del pedido</a></p>`,
  );
  await sendEmail(
    env.ADMIN_EMAIL,
    `Nuevo pedido pagado ${order.number} (${formatMoney(order.total, order.currency)})`,
    `<p>${escapeHtml(order.customer_name)} · ${escapeHtml(order.email)} · ${escapeHtml(order.phone)} · ${order.country}</p>
     <p>Método: ${order.payment_method}</p>${itemsTable(order, items)}`,
  );
}

export async function sendSinpeCreatedEmail(order: OrderRow, items: OrderItemRow[]) {
  await sendEmail(
    order.email,
    `Tu pedido ${order.number} · Instrucciones de pago SINPE Móvil`,
    `<p>Hola ${escapeHtml(order.customer_name)},</p>
     <p>Para completar tu pedido envía <strong>${formatMoney(order.total, 'CRC')}</strong> por SINPE Móvil al
     <strong>${escapeHtml(env.SINPE_PHONE)}</strong> (${escapeHtml(env.SINPE_NAME)}) con el detalle <strong>${order.number}</strong>,
     y sube el comprobante en el enlace de abajo.</p>
     ${itemsTable(order, items)}
     <p><a href="${orderUrl(order)}">Subir comprobante / ver pedido</a></p>`,
  );
}

export async function sendSinpeReceiptEmail(order: OrderRow) {
  await sendEmail(
    env.ADMIN_EMAIL,
    `Comprobante SINPE por verificar · ${order.number}`,
    `<p>${escapeHtml(order.customer_name)} subió el comprobante del pedido <strong>${order.number}</strong>
     por ${formatMoney(order.total, 'CRC')}. Revísalo en Supabase Storage (bucket sinpe-receipts) y confirma el pago.</p>`,
  );
}

import { env } from '../env.js';
import { formatWeight, type Quote } from './quote.js';
import { paypalAmount } from './money.js';
import type { Customer } from '../schemas.js';
import type { OrderRow } from './orders.js';

const BASE_URL = env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;

  const credentials = Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  const res = await fetch(`${BASE_URL}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`PayPal OAuth falló: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return cachedToken.value;
}

export class PayPalError extends Error {
  constructor(
    public status: number,
    public body: PayPalErrorBody,
  ) {
    super(`PayPal ${status}: ${body.name ?? ''} ${body.message ?? ''}`);
  }
  get issue(): string | undefined {
    return this.body.details?.[0]?.issue;
  }
}

interface PayPalErrorBody {
  name?: string;
  message?: string;
  details?: { issue?: string; description?: string; field?: string }[];
}

async function paypalFetch<T>(path: string, init: RequestInit & { requestId?: string } = {}): Promise<T> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
  if (init.requestId) headers['PayPal-Request-Id'] = init.requestId;

  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) throw new PayPalError(res.status, body as PayPalErrorBody);
  return body as T;
}

export interface PayPalCapture {
  id: string;
  status: 'COMPLETED' | 'PENDING' | 'DECLINED' | 'FAILED' | string;
  amount: { currency_code: string; value: string };
  custom_id?: string;
}

interface PayPalOrderResponse {
  id: string;
  status: string;
  purchase_units?: { custom_id?: string; payments?: { captures?: PayPalCapture[] } }[];
}

/** Crea la orden de PayPal (USD) con desglose de ítems y la dirección que capturamos en el checkout. */
export async function createPayPalOrder(order: OrderRow, quote: Quote, customer: Customer) {
  const items = quote.lines.map((l) => ({
    name: `${l.productName} ${formatWeight(l.weightG)}`.slice(0, 127),
    description: `Molienda: ${l.grind}`.slice(0, 127),
    sku: l.sku,
    quantity: String(l.qty),
    unit_amount: { currency_code: 'USD', value: paypalAmount(l.unitPrice) },
    category: 'PHYSICAL_GOODS',
  }));

  return paypalFetch<PayPalOrderResponse>('/v2/checkout/orders', {
    method: 'POST',
    requestId: `create-${order.id}`,
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: order.number,
          custom_id: order.id,
          invoice_id: order.number,
          description: `Pedido ${order.number} · Broffees`,
          amount: {
            currency_code: 'USD',
            value: paypalAmount(quote.total),
            breakdown: {
              item_total: { currency_code: 'USD', value: paypalAmount(quote.subtotal) },
              shipping: { currency_code: 'USD', value: paypalAmount(quote.shipping) },
            },
          },
          items,
          shipping: {
            name: { full_name: customer.name },
            address: {
              address_line_1: customer.address.line1,
              address_line_2: customer.address.line2 || undefined,
              admin_area_2: customer.address.city,
              admin_area_1: customer.address.state,
              postal_code: customer.address.postalCode || undefined,
              country_code: quote.country,
            },
          },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: 'Broffees',
            shipping_preference: 'SET_PROVIDED_ADDRESS',
            user_action: 'PAY_NOW',
            locale: 'es-CR',
          },
        },
      },
    }),
  });
}

/** Captura el pago. Si ya se había capturado, devuelve la captura existente. */
export async function capturePayPalOrder(paypalOrderId: string, orderId: string): Promise<PayPalCapture | undefined> {
  try {
    const res = await paypalFetch<PayPalOrderResponse>(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      requestId: `capture-${orderId}`,
    });
    return res.purchase_units?.[0]?.payments?.captures?.[0];
  } catch (err) {
    if (err instanceof PayPalError && err.issue === 'ORDER_ALREADY_CAPTURED') {
      const existing = await paypalFetch<PayPalOrderResponse>(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`);
      return existing.purchase_units?.[0]?.payments?.captures?.[0];
    }
    throw err;
  }
}

/** Verifica la firma de un webhook con la API de PayPal. */
export async function verifyWebhookSignature(headers: Headers, event: unknown): Promise<boolean> {
  if (!env.PAYPAL_WEBHOOK_ID) {
    console.error('[paypal] PAYPAL_WEBHOOK_ID no configurado: webhook rechazado');
    return false;
  }
  const res = await paypalFetch<{ verification_status: string }>('/v1/notifications/verify-webhook-signature', {
    method: 'POST',
    body: JSON.stringify({
      auth_algo: headers.get('paypal-auth-algo'),
      cert_url: headers.get('paypal-cert-url'),
      transmission_id: headers.get('paypal-transmission-id'),
      transmission_sig: headers.get('paypal-transmission-sig'),
      transmission_time: headers.get('paypal-transmission-time'),
      webhook_id: env.PAYPAL_WEBHOOK_ID,
      webhook_event: event,
    }),
  });
  return res.verification_status === 'SUCCESS';
}

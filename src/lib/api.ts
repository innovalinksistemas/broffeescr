import type { Currency } from './types';

const API_URL = ((import.meta.env.PUBLIC_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) throw new ApiError('La tienda en línea no está configurada (PUBLIC_API_URL).', 0, 'NO_API');
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError('No pudimos conectar con la tienda. Revisa tu conexión.', 0, 'NETWORK');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? 'Ocurrió un error.', res.status, body.code);
  return body as T;
}

const postJson = <T>(path: string, data: unknown) =>
  request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

export interface CartLineInput {
  sku: string;
  grind: string;
  qty: number;
}

export interface Customer {
  name: string;
  email: string;
  phone: string;
  address: { line1: string; line2?: string; city: string; state: string; postalCode?: string };
  note?: string;
}

export interface Quote {
  market: 'national' | 'international';
  currency: Currency;
  paymentMethod: 'paypal' | 'sinpe';
  lines: { sku: string; productName: string; weightG: number; grind: string; qty: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  shipping: number;
  shippingZone: string;
  total: number;
}

export interface SinpeInfo {
  phone: string;
  name: string;
  amount: number;
  reference: string;
}

export interface PublicOrder {
  number: string;
  status: string;
  currency: Currency;
  paymentMethod: 'paypal' | 'sinpe';
  subtotal: number;
  shipping: number;
  total: number;
  customerName: string;
  createdAt: string;
  hasSinpeReceipt: boolean;
  items: { name: string; weightG: number; grind: string; qty: number; unitPrice: number }[];
  sinpe?: SinpeInfo;
}

export const api = {
  quote: (items: CartLineInput[], country: string) => postJson<Quote>('/checkout/quote', { items, country }),

  createPaypalOrder: (items: CartLineInput[], country: string, customer: Customer) =>
    postJson<{ number: string; token: string; paypalOrderId: string }>('/orders/paypal', { items, country, customer }),

  capturePaypalOrder: (paypalOrderId: string) =>
    postJson<{ number: string; token: string; status: string }>(
      `/orders/paypal/${encodeURIComponent(paypalOrderId)}/capture`,
      {},
    ),

  createSinpeOrder: (items: CartLineInput[], customer: Customer) =>
    postJson<{ number: string; token: string; sinpe: SinpeInfo }>('/orders/sinpe', { items, country: 'CR', customer }),

  uploadSinpeReceipt: (number: string, token: string, file: File) => {
    const form = new FormData();
    form.append('token', token);
    form.append('file', file);
    return request<{ status: string }>(`/orders/${encodeURIComponent(number)}/sinpe-receipt`, { method: 'POST', body: form });
  },

  getOrder: (number: string, token: string) =>
    request<PublicOrder>(`/orders/${encodeURIComponent(number)}?token=${encodeURIComponent(token)}`),
};

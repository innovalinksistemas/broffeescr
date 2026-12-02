import { supabase } from './supabase.js';
import { apiError, assertNoDbError } from './errors.js';
import { currencyForMarket, fromMinor, marketForCountry, toMinor, type Currency, type Market } from './money.js';
import type { QuoteInput } from '../schemas.js';

export interface QuoteLine {
  variantId: string;
  sku: string;
  slug: string;
  productName: string;
  weightG: number;
  grind: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Quote {
  market: Market;
  currency: Currency;
  paymentMethod: 'paypal' | 'sinpe';
  country: string;
  lines: QuoteLine[];
  weightG: number;
  subtotal: number;
  shipping: number;
  shippingZone: string;
  total: number;
}

interface VariantRow {
  id: string;
  sku: string;
  weight_g: number;
  price_usd: number;
  price_crc: number;
  stock: number;
  active: boolean;
  products: { slug: string; name: string; active: boolean };
}

interface ShippingRow {
  zone: string;
  market: Market;
  countries: string[];
  currency: Currency;
  base: number;
  per_kg: number;
  free_over: number | null;
}

/**
 * Calcula el pedido con precios de la base de datos. Nunca confía en precios enviados por el cliente.
 */
export async function buildQuote(input: QuoteInput): Promise<Quote> {
  const market = marketForCountry(input.country);
  const currency = currencyForMarket(market);

  const skus = [...new Set(input.items.map((i) => i.sku))];
  const { data, error } = await supabase
    .from('product_variants')
    .select('id, sku, weight_g, price_usd, price_crc, stock, active, products!inner(slug, name, active)')
    .in('sku', skus);
  assertNoDbError(error, 'variants');

  const variants = new Map((data as unknown as VariantRow[]).map((v) => [v.sku, v]));

  // Unir ítems repetidos (mismo SKU + molienda) y validar disponibilidad.
  const merged = new Map<string, { sku: string; grind: string; qty: number }>();
  for (const item of input.items) {
    const key = `${item.sku}|${item.grind}`;
    const prev = merged.get(key);
    merged.set(key, { sku: item.sku, grind: item.grind, qty: (prev?.qty ?? 0) + item.qty });
  }

  const qtyBySku = new Map<string, number>();
  for (const { sku, qty } of merged.values()) qtyBySku.set(sku, (qtyBySku.get(sku) ?? 0) + qty);

  for (const [sku, qty] of qtyBySku) {
    const v = variants.get(sku);
    if (!v || !v.active || !v.products.active) {
      throw apiError(409, 'Un producto del carrito ya no está disponible.', 'UNAVAILABLE');
    }
    if (v.stock < qty) {
      throw apiError(
        409,
        `Solo quedan ${v.stock} unidades de ${v.products.name} (${formatWeight(v.weight_g)}).`,
        'OUT_OF_STOCK',
      );
    }
  }

  let subtotalMinor = 0;
  let weightG = 0;
  const lines: QuoteLine[] = [...merged.values()].map(({ sku, grind, qty }) => {
    const v = variants.get(sku)!;
    const unitMinor = toMinor(market === 'national' ? v.price_crc : v.price_usd, currency);
    subtotalMinor += unitMinor * qty;
    weightG += v.weight_g * qty;
    return {
      variantId: v.id,
      sku,
      slug: v.products.slug,
      productName: v.products.name,
      weightG: v.weight_g,
      grind,
      qty,
      unitPrice: fromMinor(unitMinor, currency),
      lineTotal: fromMinor(unitMinor * qty, currency),
    };
  });

  const subtotal = fromMinor(subtotalMinor, currency);
  const { shipping, zone } = await computeShipping(market, input.country, weightG, subtotal);
  const shippingMinor = toMinor(shipping, currency);

  return {
    market,
    currency,
    paymentMethod: market === 'national' ? 'sinpe' : 'paypal',
    country: input.country,
    lines,
    weightG,
    subtotal,
    shipping: fromMinor(shippingMinor, currency),
    shippingZone: zone,
    total: fromMinor(subtotalMinor + shippingMinor, currency),
  };
}

async function computeShipping(market: Market, country: string, weightG: number, subtotal: number) {
  const { data, error } = await supabase
    .from('shipping_rates')
    .select('zone, market, countries, currency, base, per_kg, free_over')
    .eq('market', market)
    .eq('active', true);
  assertNoDbError(error, 'shipping_rates');

  const rates = (data ?? []) as ShippingRow[];
  const rate = rates.find((r) => r.countries.includes(country)) ?? rates.find((r) => r.countries.includes('*'));
  if (!rate) throw apiError(422, 'Por ahora no enviamos a ese país.', 'NO_SHIPPING');

  if (rate.free_over != null && subtotal >= Number(rate.free_over)) {
    return { shipping: 0, zone: rate.zone };
  }
  // La tarifa base cubre el primer kilo; cada kilo adicional iniciado suma per_kg. +10% por empaque.
  const kg = Math.max(1, Math.ceil((weightG * 1.1) / 1000));
  return { shipping: Number(rate.base) + Number(rate.per_kg) * (kg - 1), zone: rate.zone };
}

export const formatWeight = (g: number) => (g >= 1000 ? `${g / 1000}kg` : `${g}g`);

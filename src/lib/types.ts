export type Currency = 'USD' | 'CRC';

export interface Variant {
  sku: string;
  weightG: number;
  priceUsd: number;
  priceCrc: number;
  inStock: boolean;
}

export interface Product {
  slug: string;
  name: string;
  note: string | null;
  description: string | null;
  origin: string | null;
  intensity: string;
  flavors: string[];
  badge: string | null;
  featured: boolean;
  images: { url: string; alt: string | null }[];
  variants: Variant[];
}

export interface CartItem {
  sku: string;
  slug: string;
  name: string;
  weightG: number;
  grind: string;
  qty: number;
  image: string;
  /** Solo para mostrar; la API recalcula el precio real. */
  priceUsd: number;
  priceCrc: number;
}

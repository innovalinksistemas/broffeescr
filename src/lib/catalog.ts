import { fallbackProducts } from '../data/products';
import type { Product } from './types';

const API_URL = import.meta.env.PUBLIC_API_URL as string | undefined;

let cache: Promise<Product[]> | null = null;

/**
 * Catálogo usado en build (SSG). Con PUBLIC_API_URL se lee de la API (Supabase);
 * si la API falla el build falla, para no publicar precios desactualizados.
 * Sin PUBLIC_API_URL se usa el catálogo local de respaldo (solo desarrollo).
 */
export function getProducts(): Promise<Product[]> {
  if (!cache) {
    cache = (async () => {
      if (!API_URL) {
        console.warn('[catalog] PUBLIC_API_URL no definido: usando catálogo local de respaldo');
        return fallbackProducts;
      }
      const res = await fetch(`${API_URL.replace(/\/$/, '')}/products`);
      if (!res.ok) throw new Error(`No se pudo cargar el catálogo (${res.status})`);
      return (await res.json()) as Product[];
    })();
  }
  return cache;
}

export const DEFAULT_IMAGE =
  'https://cdn.arenalcloud.com/arenal-a65b6eb9-29d7-4dec-9784-b1b37ff7dfce-broffess/bolsa_ab77a8b0.jpeg';

export const productImage = (p: Product) => p.images[0]?.url ?? DEFAULT_IMAGE;

/** Variante por defecto: 500g si existe, si no la primera disponible. */
export const defaultVariant = (p: Product) =>
  p.variants.find((v) => v.weightG === 500 && v.inStock) ?? p.variants.find((v) => v.inStock) ?? p.variants[0];

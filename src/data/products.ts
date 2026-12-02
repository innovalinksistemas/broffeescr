import type { Product } from '../lib/types';

/**
 * Catálogo de respaldo para desarrollo local sin API (PUBLIC_API_URL vacío).
 * La fuente real es Supabase (ver supabase/seed.sql); los SKU y precios siguen la misma fórmula.
 */
const IMAGE = 'https://cdn.arenalcloud.com/arenal-a65b6eb9-29d7-4dec-9784-b1b37ff7dfce-broffess/bolsa_ab77a8b0.jpeg';
const SIZES = [
  { weightG: 250, factor: 0.55 },
  { weightG: 500, factor: 1 },
  { weightG: 1000, factor: 1.8 },
];

const base = [
  { slug: 'dark-roast-signature', name: 'Dark Roast Signature', note: 'Colombia · Textura audaz', origin: 'Colombia', price: 18.5, intensity: 'oscuro', flavors: ['tostado', 'terroso'], badge: 'Más vendido', featured: true },
  { slug: 'ethiopian-yirgacheffe', name: 'Ethiopian Yirgacheffe', note: 'Etiopía · Floral y cítrico', origin: 'Etiopía', price: 22, intensity: 'ligero', flavors: ['citrico', 'terciopelo'], badge: null, featured: true },
  { slug: 'midnight-fuel', name: 'Midnight Fuel', note: 'Blend · Tueste intenso', origin: 'Blend', price: 24, intensity: 'oscuro', flavors: ['tostado', 'terciopelo'], badge: null, featured: false },
  { slug: 'guatemalan-sunrise', name: 'Guatemalan Sunrise', note: 'Guatemala · Equilibrio limpio', origin: 'Guatemala', price: 17.5, intensity: 'medio', flavors: ['citrico', 'terciopelo'], badge: null, featured: false },
  { slug: 'sumatra-earthy-brew', name: 'Sumatra Earthy Brew', note: 'Sumatra · Tierra y especias', origin: 'Sumatra', price: 21, intensity: 'oscuro', flavors: ['terroso', 'tostado'], badge: null, featured: false },
  { slug: 'costa-rican-honey', name: 'Costa Rican Honey', note: 'Costa Rica · Miel y cacao', origin: 'Costa Rica', price: 20.5, intensity: 'medio', flavors: ['terciopelo', 'tostado'], badge: 'Tostado en La Fortuna', featured: true },
];

export const fallbackProducts: Product[] = base.map(({ price, ...p }) => ({
  ...p,
  description: null,
  images: [{ url: IMAGE, alt: p.name }],
  variants: SIZES.map(({ weightG, factor }) => {
    const priceUsd = Math.round(price * factor * 2) / 2;
    return {
      sku: `${p.slug}-${weightG}`,
      weightG,
      priceUsd,
      priceCrc: Math.round((priceUsd * 520) / 100) * 100,
      inStock: true,
    };
  }),
}));

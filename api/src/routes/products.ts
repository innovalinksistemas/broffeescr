import { Hono } from 'hono';
import { supabase } from '../lib/supabase.js';
import { apiError, assertNoDbError } from '../lib/errors.js';

interface ProductRow {
  slug: string;
  name: string;
  note: string | null;
  description: string | null;
  origin: string | null;
  intensity: string;
  flavors: string[];
  badge: string | null;
  featured: boolean;
  sort: number;
  product_images: { url: string; alt: string | null; position: number }[];
  product_variants: { sku: string; weight_g: number; price_usd: number; price_crc: number; stock: number; active: boolean }[];
}

const SELECT = `slug, name, note, description, origin, intensity, flavors, badge, featured, sort,
  product_images(url, alt, position),
  product_variants(sku, weight_g, price_usd, price_crc, stock, active)`;

function toDto(p: ProductRow) {
  return {
    slug: p.slug,
    name: p.name,
    note: p.note,
    description: p.description,
    origin: p.origin,
    intensity: p.intensity,
    flavors: p.flavors,
    badge: p.badge,
    featured: p.featured,
    images: [...p.product_images].sort((a, b) => a.position - b.position).map(({ url, alt }) => ({ url, alt })),
    variants: p.product_variants
      .filter((v) => v.active)
      .sort((a, b) => a.weight_g - b.weight_g)
      .map((v) => ({
        sku: v.sku,
        weightG: v.weight_g,
        priceUsd: Number(v.price_usd),
        priceCrc: Number(v.price_crc),
        inStock: v.stock > 0,
      })),
  };
}

export const products = new Hono()
  .get('/', async (c) => {
    const { data, error } = await supabase.from('products').select(SELECT).eq('active', true).order('sort');
    assertNoDbError(error, 'products');
    c.header('Cache-Control', 'public, max-age=60');
    return c.json((data as unknown as ProductRow[]).map(toDto));
  })
  .get('/:slug', async (c) => {
    const { data, error } = await supabase
      .from('products')
      .select(SELECT)
      .eq('active', true)
      .eq('slug', c.req.param('slug'))
      .maybeSingle();
    assertNoDbError(error, 'product');
    if (!data) throw apiError(404, 'Producto no encontrado.');
    c.header('Cache-Control', 'public, max-age=60');
    return c.json(toDto(data as unknown as ProductRow));
  });

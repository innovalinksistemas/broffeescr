-- Datos iniciales: los 6 cafés que ya estaban en src/data/products.ts.
-- PRECIOS DE EJEMPLO: el precio actual se tomó como el de 500g; 250g ≈ 0.55x y 1kg ≈ 1.8x.
-- CRC ≈ USD x 520, redondeado a ₡100. Ajustar desde el panel admin / SQL antes de salir a producción.

insert into public.products (slug, name, note, origin, intensity, flavors, badge, featured, sort, description) values
  ('dark-roast-signature',  'Dark Roast Signature',  'Colombia · Textura audaz',       'Colombia',   'oscuro', '{tostado,terroso}',     'Más vendido',      true,  1,
   'Nuestro perfil insignia enfatiza una textura aterciopelada, con cuerpo denso y un final prolongado de cacao oscuro y caramelo ahumado.'),
  ('ethiopian-yirgacheffe', 'Ethiopian Yirgacheffe', 'Etiopía · Floral y cítrico',     'Etiopía',    'ligero', '{citrico,terciopelo}',  null,               true,  2,
   'Tueste claro que resalta notas florales y cítricas, con una acidez brillante y un cuerpo ligero.'),
  ('midnight-fuel',         'Midnight Fuel',         'Blend · Tueste intenso',         'Blend',      'oscuro', '{tostado,terciopelo}',  null,               false, 3,
   'Blend de tueste intenso pensado para espresso: cuerpo pleno, baja acidez y notas de chocolate amargo.'),
  ('guatemalan-sunrise',    'Guatemalan Sunrise',    'Guatemala · Equilibrio limpio',  'Guatemala',  'medio',  '{citrico,terciopelo}',  null,               false, 4,
   'Equilibrio limpio entre dulzor y acidez, con final de nuez y un toque cítrico.'),
  ('sumatra-earthy-brew',   'Sumatra Earthy Brew',   'Sumatra · Tierra y especias',    'Sumatra',    'oscuro', '{terroso,tostado}',     null,               false, 5,
   'Perfil terroso y especiado, de cuerpo pesado y acidez muy baja.'),
  ('costa-rican-honey',     'Costa Rican Honey',     'Costa Rica · Miel y cacao',      'Costa Rica', 'medio',  '{terciopelo,tostado}',  'Tostado en La Fortuna', true, 6,
   'Proceso honey costarricense: dulzor de miel, notas de cacao y un cuerpo sedoso.')
on conflict (slug) do nothing;

-- Imagen temporal (la misma que usaba el sitio). Reemplazar por fotos reales en el bucket "products".
insert into public.product_images (product_id, url, alt, position)
select p.id,
       'https://cdn.arenalcloud.com/arenal-a65b6eb9-29d7-4dec-9784-b1b37ff7dfce-broffess/bolsa_ab77a8b0.jpeg',
       p.name, 0
  from public.products p
 where not exists (select 1 from public.product_images i where i.product_id = p.id);

with base(slug, price_500_usd) as (
  values ('dark-roast-signature', 18.5), ('ethiopian-yirgacheffe', 22.0), ('midnight-fuel', 24.0),
         ('guatemalan-sunrise', 17.5), ('sumatra-earthy-brew', 21.0), ('costa-rican-honey', 20.5)
), sizes(weight_g, factor) as (
  values (250, 0.55), (500, 1.0), (1000, 1.8)
), priced as (
  select p.id as product_id, p.slug, s.weight_g,
         round(b.price_500_usd * s.factor * 2) / 2 as price_usd
    from base b
    join public.products p on p.slug = b.slug
   cross join sizes s
)
insert into public.product_variants (product_id, sku, weight_g, price_usd, price_crc, stock)
select product_id,
       slug || '-' || weight_g,
       weight_g,
       price_usd,
       round(price_usd * 520 / 100) * 100,
       50
  from priced
on conflict (sku) do nothing;

-- Tarifas de envío DE EJEMPLO (ajustar con tarifas reales de Correos de CR / courier).
insert into public.shipping_rates (market, zone, countries, currency, base, per_kg, free_over) values
  ('national',      'Costa Rica',             '{CR}',                                                   'CRC', 3000, 1000, 40000),
  ('international', 'Norteamérica',           '{US,CA,MX}',                                             'USD', 25,   8,    null),
  ('international', 'Centroamérica y Caribe', '{PA,NI,HN,SV,GT,BZ,DO,PR}',                              'USD', 20,   7,    null),
  ('international', 'Europa',                 '{ES,DE,FR,IT,NL,BE,PT,GB,IE,CH,AT,SE,DK,NO,FI,PL}',      'USD', 35,   12,   null),
  ('international', 'Resto del mundo',        '{*}',                                                    'USD', 40,   15,   null);

-- Broffees: esquema inicial de la tienda (catálogo, pedidos, envíos)
-- Ejecutar con `supabase db push` o pegar en el SQL Editor de Supabase.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------
create table public.products (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  note        text,
  description text,
  origin      text,
  intensity   text not null check (intensity in ('ligero', 'medio', 'oscuro')),
  flavors     text[] not null default '{}',
  badge       text,
  featured    boolean not null default false,
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.product_images (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url        text not null,
  alt        text,
  position   int not null default 0
);
create index product_images_product_idx on public.product_images(product_id, position);

-- Una variante = un peso con su precio. La molienda es una opción del ítem (no cambia precio).
create table public.product_variants (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku        text not null unique,
  weight_g   int not null check (weight_g > 0),
  price_usd  numeric(10, 2) not null check (price_usd >= 0),
  price_crc  numeric(12, 0) not null check (price_crc >= 0),
  stock      int not null default 0 check (stock >= 0),
  active     boolean not null default true,
  unique (product_id, weight_g)
);
create index product_variants_product_idx on public.product_variants(product_id);

-- ---------------------------------------------------------------------------
-- Envíos
-- ---------------------------------------------------------------------------
-- countries: códigos ISO-2; '{*}' = resto del mundo para ese mercado.
create table public.shipping_rates (
  id        uuid primary key default gen_random_uuid(),
  market    text not null check (market in ('national', 'international')),
  zone      text not null,
  countries text[] not null,
  currency  text not null check (currency in ('USD', 'CRC')),
  base      numeric(12, 2) not null default 0,
  per_kg    numeric(12, 2) not null default 0,
  free_over numeric(12, 2),
  active    boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id                 uuid primary key default gen_random_uuid(),
  number             text not null unique default ('BRF-' || nextval('public.order_number_seq')::text),
  public_token       uuid not null default gen_random_uuid(),
  status             text not null default 'pending_payment' check (status in (
                       'pending_payment', 'awaiting_verification', 'paid', 'preparing',
                       'shipped', 'delivered', 'cancelled', 'refunded')),
  market             text not null check (market in ('national', 'international')),
  currency           text not null check (currency in ('USD', 'CRC')),
  payment_method     text not null check (payment_method in ('paypal', 'sinpe')),
  subtotal           numeric(12, 2) not null,
  shipping           numeric(12, 2) not null,
  total              numeric(12, 2) not null,
  customer_name      text not null,
  email              text not null,
  phone              text not null,
  country            text not null,
  address            jsonb not null,
  note               text,
  paypal_order_id    text unique,
  paypal_capture_id  text,
  sinpe_receipt_path text,
  admin_note         text,
  paid_at            timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index orders_status_idx on public.orders(status, created_at desc);

create table public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders(id) on delete cascade,
  variant_id   uuid references public.product_variants(id) on delete set null,
  sku          text not null,
  product_name text not null,
  weight_g     int not null,
  grind        text not null,
  qty          int not null check (qty > 0),
  unit_price   numeric(12, 2) not null
);
create index order_items_order_idx on public.order_items(order_id);

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Marcar pedido como pagado (idempotente) y descontar inventario
-- ---------------------------------------------------------------------------
create or replace function public.mark_order_paid(p_order_id uuid, p_capture_id text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated int;
begin
  update orders
     set status = 'paid',
         paid_at = now(),
         paypal_capture_id = coalesce(p_capture_id, paypal_capture_id)
   where id = p_order_id
     and status in ('pending_payment', 'awaiting_verification');

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return false; -- ya estaba pagado (o cancelado): no descontar dos veces
  end if;

  update product_variants v
     set stock = greatest(0, v.stock - oi.qty)
    from (
      select variant_id, sum(qty)::int as qty
        from order_items
       where order_id = p_order_id and variant_id is not null
       group by variant_id
    ) oi
   where v.id = oi.variant_id;

  return true;
end $$;

revoke execute on function public.mark_order_paid(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: el público solo lee el catálogo activo. Todo lo demás pasa por la API (service role).
-- ---------------------------------------------------------------------------
alter table public.products         enable row level security;
alter table public.product_images   enable row level security;
alter table public.product_variants enable row level security;
alter table public.shipping_rates   enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;

create policy "catalog: read active products" on public.products
  for select to anon, authenticated using (active);

create policy "catalog: read images of active products" on public.product_images
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.active));

create policy "catalog: read active variants" on public.product_variants
  for select to anon, authenticated
  using (active and exists (select 1 from public.products p where p.id = product_id and p.active));

-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('products', 'products', true),
       ('sinpe-receipts', 'sinpe-receipts', false)
on conflict (id) do nothing;

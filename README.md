# Broffees · Tienda en línea

Café de especialidad tostado en La Fortuna, Costa Rica. Ventas nacionales (CRC, SINPE Móvil) e internacionales (USD, PayPal).

## Arquitectura

```
Astro (estático, Vercel)  ──►  API Hono /api (Railway/Render)  ──►  Supabase (Postgres + Storage)
   └─ PayPal JS SDK (botones)        └─ PayPal Orders v2 + Webhooks
```

| Carpeta | Qué es |
|---|---|
| `/` (raíz) | Sitio Astro 5 + Tailwind 4. El catálogo se genera en build desde `GET /products`. |
| `/api` | API Node + Hono + TypeScript: catálogo, cotización, pedidos, PayPal, SINPE, webhooks. |
| `/supabase` | Migraciones SQL (esquema, RLS, buckets) y `seed.sql` con los productos iniciales. |

Reglas clave:
- **Costa Rica** → pedido en colones, pago por **SINPE Móvil** (el cliente sube el comprobante; un admin lo verifica).
- **Exterior** → pedido en dólares, pago con **PayPal** o tarjeta (PayPal no procesa colones).
- El navegador solo envía `{ sku, grind, qty }`. **La API recalcula precios, envío y total** desde Supabase.

## Puesta en marcha local

1. **Supabase**: crear proyecto y ejecutar `supabase/migrations/*.sql` y luego `supabase/seed.sql`
   (con la CLI: `supabase link` + `supabase db push` + `supabase db reset`, o pegándolos en el SQL Editor).
   ⚠️ Los precios en CRC/USD y las tarifas de envío del seed son de ejemplo: ajústalos.
2. **PayPal**: en [developer.paypal.com](https://developer.paypal.com) crear una app (sandbox) y copiar Client ID y Secret.
3. **API**:
   ```sh
   cd api
   cp .env.example .env   # completar Supabase, PayPal y SINPE
   npm install
   npm run dev            # http://localhost:8787/health
   ```
4. **Sitio**:
   ```sh
   cp .env.example .env   # PUBLIC_API_URL y PUBLIC_PAYPAL_CLIENT_ID
   npm install
   npm run dev            # http://localhost:4321
   ```
   Sin `PUBLIC_API_URL` el sitio usa el catálogo local de respaldo (`src/data/products.ts`) y el checkout queda deshabilitado.

## Endpoints de la API

| Método | Ruta | Uso |
|---|---|---|
| GET | `/products`, `/products/:slug` | Catálogo con variantes (peso/precio/stock) e imágenes |
| POST | `/checkout/quote` | Subtotal + envío + total según país |
| POST | `/orders/paypal` | Crea pedido + orden PayPal (USD) |
| POST | `/orders/paypal/:paypalOrderId/capture` | Captura el pago y marca el pedido como pagado |
| POST | `/orders/sinpe` | Crea pedido en CRC y devuelve datos SINPE |
| POST | `/orders/:number/sinpe-receipt` | Sube comprobante (multipart: `token`, `file`) |
| GET | `/orders/:number?token=` | Estado del pedido para el cliente |
| POST | `/webhooks/paypal` | Webhook PayPal (firma verificada, idempotente) |

## Despliegue

- **API (Railway/Render)**: root directory `api`, build `npm install && npm run build`, start `npm start`.
  Variables: ver `api/.env.example`. `ALLOWED_ORIGINS` debe incluir el dominio del sitio.
- **Webhook PayPal**: crear webhook a `https://<api>/webhooks/paypal` con los eventos
  `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.REFUNDED`; guardar su ID en `PAYPAL_WEBHOOK_ID`.
- **Sitio (Vercel)**: framework Astro, variables `PUBLIC_API_URL` y `PUBLIC_PAYPAL_CLIENT_ID`.
  Para que los cambios de catálogo se publiquen, crear un *Deploy Hook* en Vercel y llamarlo desde un
  Database Webhook de Supabase (tablas `products` / `product_variants`) o desde el futuro panel admin.
- **Producción**: cambiar `PAYPAL_ENV=live` y usar credenciales live en ambos lados.

## Verificar pagos SINPE (hasta que exista el panel admin)

Ver comprobante en Storage → bucket `sinpe-receipts`, y confirmar el pago en el SQL Editor:
```sql
select mark_order_paid(id) from orders where number = 'BRF-1001';
```

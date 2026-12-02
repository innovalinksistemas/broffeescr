import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { HTTPException } from 'hono/http-exception';
import { allowedOrigins, env } from './env.js';
import { products } from './routes/products.js';
import { checkout } from './routes/checkout.js';
import { orders } from './routes/orders.js';
import { webhooks } from './routes/webhooks.js';

const app = new Hono();

app.use('*', logger());
app.use('*', secureHeaders());
app.use(
  '*',
  cors({
    origin: (origin) => (allowedOrigins.includes(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
    maxAge: 600,
  }),
);

app.get('/health', (c) => c.json({ ok: true, paypal: env.PAYPAL_ENV }));
app.route('/products', products);
app.route('/checkout', checkout);
app.route('/orders', orders);
app.route('/webhooks', webhooks);

app.notFound((c) => c.json({ error: 'No encontrado' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  console.error('[api] error no controlado', err);
  return c.json({ error: 'Error interno, intenta de nuevo.' }, 500);
});

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`Broffees API escuchando en http://localhost:${info.port} (PayPal ${env.PAYPAL_ENV})`);
});

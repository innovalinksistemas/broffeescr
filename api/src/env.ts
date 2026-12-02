import { z } from 'zod';

// En local carga api/.env; en Railway/Render las variables vienen del entorno.
try {
  process.loadEnvFile();
} catch {
  // sin .env: se usan las variables del entorno
}

const schema = z.object({
  PORT: z.coerce.number().default(8787),
  ALLOWED_ORIGINS: z.string().default('http://localhost:4321'),

  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  PAYPAL_ENV: z.enum(['sandbox', 'live']).default('sandbox'),
  PAYPAL_CLIENT_ID: z.string().min(1),
  PAYPAL_CLIENT_SECRET: z.string().min(1),
  PAYPAL_WEBHOOK_ID: z.string().default(''),

  SINPE_PHONE: z.string().min(1),
  SINPE_NAME: z.string().default('Broffees'),

  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('Broffees <pedidos@broffees.com>'),
  ADMIN_EMAIL: z.string().default(''),
  SITE_URL: z.string().default('http://localhost:4321'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Variables de entorno inválidas:', z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const allowedOrigins = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);

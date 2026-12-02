import type { Context } from 'hono';
import type { z } from 'zod';
import { apiError } from './errors.js';

export async function parseJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw apiError(400, 'JSON inválido.');
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path.join('.') || 'datos';
    throw apiError(400, `Revisa el campo "${field}": ${first?.message ?? 'inválido'}`, 'VALIDATION');
  }
  return result.data;
}

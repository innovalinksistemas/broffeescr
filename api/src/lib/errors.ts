import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Error con mensaje apto para mostrar al cliente y un código para que el frontend reaccione. */
export function apiError(status: ContentfulStatusCode, message: string, code?: string): HTTPException {
  return new HTTPException(status, {
    message,
    res: new Response(JSON.stringify({ error: message, code }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  });
}

export function assertNoDbError(error: { message: string } | null, context: string): void {
  if (error) {
    console.error(`[db] ${context}:`, error.message);
    throw apiError(500, 'Error interno, intenta de nuevo.');
  }
}

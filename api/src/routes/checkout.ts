import { Hono } from 'hono';
import { buildQuote } from '../lib/quote.js';
import { parseJson } from '../lib/validate.js';
import { quoteSchema } from '../schemas.js';

export const checkout = new Hono().post('/quote', async (c) => {
  const input = await parseJson(c, quoteSchema);
  const quote = await buildQuote(input);
  return c.json(quote);
});

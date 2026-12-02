import { z } from 'zod';

export const GRINDS = ['Grano entero', 'Goteo', 'Espresso'] as const;

export const cartItemSchema = z.object({
  sku: z.string().min(1).max(64),
  qty: z.number().int().min(1).max(50),
  grind: z.enum(GRINDS),
});

const countrySchema = z
  .string()
  .length(2)
  .transform((c) => c.toUpperCase());

export const quoteSchema = z.object({
  items: z.array(cartItemSchema).min(1).max(30),
  country: countrySchema,
});

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(200),
  phone: z.string().trim().min(6).max(30),
  address: z.object({
    line1: z.string().trim().min(3).max(200), // señas / calle
    line2: z.string().trim().max(200).optional(), // distrito / apto
    city: z.string().trim().min(1).max(100), // cantón / ciudad
    state: z.string().trim().min(1).max(100), // provincia / estado
    postalCode: z.string().trim().max(20).optional(),
  }),
  note: z.string().trim().max(1000).optional(),
});

export const checkoutSchema = quoteSchema.extend({ customer: customerSchema });

export type CartItemInput = z.infer<typeof cartItemSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type Customer = z.infer<typeof customerSchema>;

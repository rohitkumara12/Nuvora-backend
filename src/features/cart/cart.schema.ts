import { z } from 'zod';

export const addCartItemSchema = z.object({
  productId: z.uuid({ error: 'Produk tidak valid' }),
  quantity: z
    .number({ error: 'Jumlah wajib diisi' })
    .int('Jumlah harus bilangan bulat')
    .min(1, 'Jumlah minimal 1')
    .max(125, 'Jumlah maksimal 125'),
});

export type AddCartItemInput = z.infer<typeof addCartItemSchema>;

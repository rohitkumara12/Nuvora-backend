import { z } from 'zod';
import { OrderStatus } from '@prisma/client';

export const orderIdParamSchema = z.object({ orderId: z.uuid('ID pesanan tidak valid') });

export const updateOrderStatusSchema = z.object({
  nextStatus: z.enum(OrderStatus, { error: 'Status pesanan tidak valid' }),
  note: z.string().trim().max(500, 'Catatan maksimal 500 karakter').optional(),
});

export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

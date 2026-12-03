import type { Request, Response } from 'express';
import { AppError } from '../../errors/appError';
import { updateOrderStatus } from './order.service';
import { orderIdParamSchema } from './order.schema';

export async function updateOrderStatusController(req: Request, res: Response) {
  const params = orderIdParamSchema.safeParse(req.params);
  if (!params.success) throw AppError.badRequest('ID pesanan tidak valid');

  // Body sudah divalidasi oleh validateBody(updateOrderStatusSchema) di router.
  const updatedOrder = await updateOrderStatus(params.data.orderId, req.user!, req.body);

  res.status(200).json({
    success: true,
    message: 'Status pesanan berhasil diperbarui',
    data: updatedOrder,
  });
}

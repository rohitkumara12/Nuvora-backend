import { Role } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { storeScope } from '../admin/admin.service';
import { isValidOrderTransition } from './order-status';
import type { UpdateOrderStatusInput } from './order.schema';

type Actor = { id: string; role: Role; storeId: string | null };

/** Ubah status pesanan sesuai alur yang diizinkan dan catat riwayatnya. */
export async function updateOrderStatus(orderId: string, actor: Actor, { nextStatus, note }: UpdateOrderStatusInput) {
  return prisma.$transaction(async (tx) => {
    // Store admin hanya bisa mengubah pesanan tokonya sendiri.
    const order = await tx.order.findFirst({ where: { id: orderId, ...storeScope(actor) } });
    if (!order) throw AppError.notFound('Pesanan tidak ditemukan');

    if (!isValidOrderTransition(order.status, nextStatus)) {
      throw AppError.badRequest(`Status pesanan tidak bisa diubah dari ${order.status} ke ${nextStatus}`);
    }

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: { status: nextStatus },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: nextStatus,
        changedById: actor.id,
        note: note ?? null,
      },
    });

    return updatedOrder;
  });
}

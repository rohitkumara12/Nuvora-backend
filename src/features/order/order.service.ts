import { OrderStatus, Role, type Order, type Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { storeScope } from '../admin/admin.service';
import { issueOrderVouchers } from '../vouchers/voucher-issuer';
import { isValidOrderTransition } from './order-status';
import type { UpdateOrderStatusInput } from './order.schema';

type Actor = { id: string; role: Role; storeId: string | null };
type Tx = Prisma.TransactionClient;

/** DB remote kadang lambat; default 5 detik Prisma terlalu ketat untuk ubah status + terbitkan voucher. */
const TX_OPTIONS = { timeout: 15_000 };

type StatusChange = {
  order: Pick<Order, 'id' | 'status'>;
  nextStatus: OrderStatus;
  /** null = sistem (mis. konfirmasi otomatis). */
  changedById: string | null;
  note?: string | null;
};

/** Status lama ikut di where: dari dua request bersamaan hanya satu yang berhasil. */
async function saveStatus(tx: Tx, { order, nextStatus, changedById, note }: StatusChange, now: Date) {
  const { count } = await tx.order.updateMany({
    where: { id: order.id, status: order.status },
    data: { status: nextStatus, ...(nextStatus === OrderStatus.CONFIRMED && { confirmedAt: now }) },
  });
  if (count === 0) throw AppError.conflict('Status pesanan baru saja diubah, muat ulang halaman');

  await tx.orderStatusHistory.create({
    data: { orderId: order.id, fromStatus: order.status, toStatus: nextStatus, changedById, note: note ?? null },
  });
}

/**
 * Satu-satunya jalan mengubah status pesanan: cek alur, catat riwayat, dan saat CONFIRMED mengisi
 * `confirmedAt` (dasar laporan penjualan) + menerbitkan voucher. Dipakai juga Fitur 3 untuk
 * konfirmasi oleh user atau otomatis. Panggil di dalam transaksi.
 */
export async function changeOrderStatus(tx: Tx, change: StatusChange): Promise<Order> {
  const { order, nextStatus } = change;
  if (!isValidOrderTransition(order.status, nextStatus)) {
    throw AppError.badRequest(`Status pesanan tidak bisa diubah dari ${order.status} ke ${nextStatus}`);
  }

  const now = new Date();
  await saveStatus(tx, change, now);
  const updated = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
  if (nextStatus === OrderStatus.CONFIRMED) await issueOrderVouchers(tx, updated, now);
  return updated;
}

/** Ubah status pesanan oleh admin. Store admin hanya bisa mengubah pesanan tokonya sendiri. */
export async function updateOrderStatus(orderId: string, actor: Actor, { nextStatus, note }: UpdateOrderStatusInput) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, ...storeScope(actor) } });
    if (!order) throw AppError.notFound('Pesanan tidak ditemukan');
    return changeOrderStatus(tx, { order, nextStatus, changedById: actor.id, note });
  }, TX_OPTIONS);
}

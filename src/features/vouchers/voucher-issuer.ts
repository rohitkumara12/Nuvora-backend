import { randomBytes } from 'node:crypto';
import { OrderStatus, Prisma, VoucherTrigger } from '@prisma/client';
import { computeUserVoucherExpiry, voucherStatusWhere } from './vouchers.admin.service';

// FEATURE 2 - SPRINT 5: Penerbitan voucher otomatis ke user_vouchers.
// Aturannya dari template Voucher buatan admin (trigger, triggerMinPurchase, triggerOrderCount).

type Tx = Prisma.TransactionClient;

const templateSelect = {
  id: true,
  storeId: true,
  trigger: true,
  triggerMinPurchase: true,
  triggerOrderCount: true,
  validDays: true,
  expiresAt: true,
} satisfies Prisma.VoucherSelect;

export type VoucherTemplate = Prisma.VoucherGetPayload<{ select: typeof templateSelect }>;

export type ConfirmedOrder = { id: string; userId: string; storeId: string; subtotal: number; discountTotal: number };

export type OrderProgress = {
  /** Nilai belanja pesanan ini setelah diskon, tanpa ongkir. */
  spend: number;
  /** Jumlah pesanan selesai user, termasuk pesanan ini. */
  completedAll: number;
  completedInStore: number;
};

const ORDER_TRIGGERS: VoucherTrigger[] = [VoucherTrigger.MIN_PURCHASE_REWARD, VoucherTrigger.ORDER_COUNT_REWARD];

/** Template yang terpicu pesanan ini. ORDER_COUNT_REWARD: setiap kelipatan N. */
export function isTriggered(t: VoucherTemplate, p: OrderProgress): boolean {
  if (t.trigger === VoucherTrigger.MIN_PURCHASE_REWARD) {
    return t.triggerMinPurchase != null && p.spend >= t.triggerMinPurchase;
  }
  if (t.trigger !== VoucherTrigger.ORDER_COUNT_REWARD || !t.triggerOrderCount) return false;
  const completed = t.storeId ? p.completedInStore : p.completedAll;
  return completed > 0 && completed % t.triggerOrderCount === 0;
}

/** Kode voucher milik user, mis. "NV-3F9A01BC77D2". */
export function generateVoucherCode() {
  return `NV-${randomBytes(6).toString('hex').toUpperCase()}`;
}

/** Template aktif untuk pemicu ini. Dengan `storeId`: hanya template global atau toko itu. */
export function findActiveTemplates(tx: Tx, triggers: VoucherTrigger[], now: Date, storeId?: string) {
  return tx.voucher.findMany({
    where: {
      deletedAt: null,
      trigger: { in: triggers },
      AND: [voucherStatusWhere('active', now), storeId ? { OR: [{ storeId: null }, { storeId }] } : {}],
    },
    select: templateSelect,
    orderBy: { id: 'asc' },
  });
}

/** Satu voucher per template untuk user ini. Mengembalikan jumlah yang terbit. */
export async function issueVouchers(
  tx: Tx,
  params: { userId: string; templates: VoucherTemplate[]; now: Date; sourceOrderId?: string },
): Promise<number> {
  const { userId, templates, now, sourceOrderId = null } = params;
  if (templates.length === 0) return 0;
  const { count } = await tx.userVoucher.createMany({
    data: templates.map((t) => ({
      userId,
      voucherId: t.id,
      code: generateVoucherCode(),
      sourceOrderId,
      expiresAt: computeUserVoucherExpiry(t, now),
    })),
  });
  return count;
}

async function getOrderProgress(tx: Tx, order: ConfirmedOrder): Promise<OrderProgress> {
  const completed = { userId: order.userId, status: OrderStatus.CONFIRMED };
  // Berurutan: transaksi hanya punya satu koneksi.
  const completedAll = await tx.order.count({ where: completed });
  const completedInStore = await tx.order.count({ where: { ...completed, storeId: order.storeId } });
  return { spend: order.subtotal - order.discountTotal, completedAll, completedInStore };
}

/**
 * Hook pesanan CONFIRMED: terbitkan voucher minimal belanja dan jumlah transaksi.
 * Panggil di transaksi yang sama, SETELAH status diubah. Aman dipanggil ulang untuk pesanan yang sama.
 */
export async function issueOrderVouchers(tx: Tx, order: ConfirmedOrder, now = new Date()): Promise<number> {
  // Dua pesanan user yang sama dikonfirmasi bersamaan: hitung bergantian supaya kelipatan N tidak terlewat.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`voucher:${order.userId}`}, 0))`;
  const templates = await findActiveTemplates(tx, ORDER_TRIGGERS, now, order.storeId);
  if (templates.length === 0) return 0;

  const progress = await getOrderProgress(tx, order);
  const issued = await tx.userVoucher.findMany({ where: { sourceOrderId: order.id }, select: { voucherId: true } });
  const issuedIds = new Set(issued.map((v) => v.voucherId));
  const eligible = templates.filter((t) => !issuedIds.has(t.id) && isTriggered(t, progress));
  return issueVouchers(tx, { userId: order.userId, templates: eligible, now, sourceOrderId: order.id });
}

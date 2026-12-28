import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import { calculateOrderDiscounts } from '../discounts/discounts.checkout.service';
import type { ValidateVoucherInput } from '../discounts/discounts.schema';
import { effectiveExpiry, userVoucherStatus, userVoucherStatusWhere } from './voucher-usability';
import type { ListMyVouchersQuery } from './vouchers.user.schema';

// FEATURE 2 - SPRINT 5: Voucher milik user yang login

const myVoucherSelect = {
  id: true,
  code: true,
  usedAt: true,
  expiresAt: true,
  createdAt: true,
  voucher: {
    select: {
      name: true,
      description: true,
      scope: true,
      valueType: true,
      value: true,
      maxDiscount: true,
      minPurchase: true,
      isActive: true,
      deletedAt: true,
      expiresAt: true,
      store: { select: { id: true, name: true } },
      product: { select: { id: true, name: true, slug: true } },
    },
  },
} satisfies Prisma.UserVoucherSelect;

type MyVoucherRow = Prisma.UserVoucherGetPayload<{ select: typeof myVoucherSelect }>;

export function toMyVoucher(row: MyVoucherRow, now: Date) {
  const { isActive: _isActive, deletedAt: _deletedAt, expiresAt: _expiresAt, ...voucher } = row.voucher;
  return {
    ...voucher,
    id: row.id,
    code: row.code,
    status: userVoucherStatus(row, now),
    expiresAt: effectiveExpiry(row),
    usedAt: row.usedAt,
    createdAt: row.createdAt,
  };
}

// FEATURE 2 - SPRINT 5: Daftar Voucher Saya
export async function listMyVouchers(userId: string, query: ListMyVouchersQuery) {
  const now = new Date();
  // AND: filter status dan jenis sama-sama memakai kunci `voucher`.
  const filters: Prisma.UserVoucherWhereInput[] = [];
  if (query.status) filters.push(userVoucherStatusWhere(query.status, now));
  if (query.scope) filters.push({ voucher: { scope: query.scope } });
  const where: Prisma.UserVoucherWhereInput = { userId, AND: filters };

  const [items, total] = await Promise.all([
    prisma.userVoucher.findMany({
      where,
      select: myVoucherSelect,
      orderBy: [{ [query.sortBy]: query.order }, { id: query.order }],
      ...toPrismaPage(query),
    }),
    prisma.userVoucher.count({ where }),
  ]);
  return paginated(
    items.map((row) => toMyVoucher(row, now)),
    query,
    total,
  );
}

/** Alasan penolakan voucher dari mesin checkout, atau null bila error-nya bukan soal voucher. */
export function voucherRejection(err: unknown): string | null {
  if (!(err instanceof AppError) || err.status !== 400) return null;
  const details = err.details as { userVoucherId?: string[] } | undefined;
  return details?.userVoucherId?.[0] ?? null;
}

// FEATURE 2 - SPRINT 5: Cek voucher untuk satu keranjang
/** Tidak mengikat dan tidak menandai voucher terpakai. Toko / produk bermasalah tetap melempar 4xx. */
export async function validateVoucher(
  userId: string,
  input: ValidateVoucherInput,
  calculate: typeof calculateOrderDiscounts = calculateOrderDiscounts,
) {
  try {
    const calc = await calculate({ ...input, userId });
    const { voucherDiscount, discountTotal, shippingDiscount, total } = calc;
    return { valid: true as const, reason: null, voucherDiscount, discountTotal, shippingDiscount, total };
  } catch (err) {
    const reason = voucherRejection(err);
    if (!reason) throw err;
    return { valid: false as const, reason };
  }
}

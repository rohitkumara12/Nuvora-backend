import type { Prisma } from '@prisma/client';
import { voucherStatusWhere } from './vouchers.admin.service';

// FEATURE 2 - SPRINT 5: Status dan kelayakan voucher milik user (fungsi murni).

export const USER_VOUCHER_STATUSES = ['available', 'used', 'expired', 'inactive'] as const;
export type UserVoucherStatus = (typeof USER_VOUCHER_STATUSES)[number];

export type UsabilityInput = {
  usedAt: Date | null;
  expiresAt: Date;
  voucher: { isActive: boolean; deletedAt: Date | null; expiresAt: Date | null; storeId: string | null };
};

/** Yang lebih dulu: kedaluwarsa milik user atau template (admin bisa memajukannya setelah terbit). */
export function effectiveExpiry(uv: {
  expiresAt: Date;
  voucher: Pick<UsabilityInput['voucher'], 'expiresAt'>;
}): Date {
  const { expiresAt } = uv.voucher;
  return expiresAt && expiresAt < uv.expiresAt ? expiresAt : uv.expiresAt;
}

export function userVoucherStatus(
  uv: Omit<UsabilityInput, 'voucher'> & { voucher: Omit<UsabilityInput['voucher'], 'storeId'> },
  now = new Date(),
): UserVoucherStatus {
  if (uv.usedAt) return 'used';
  if (effectiveExpiry(uv) <= now) return 'expired';
  return uv.voucher.isActive && !uv.voucher.deletedAt ? 'available' : 'inactive';
}

/** Padanan `userVoucherStatus` dalam bentuk filter Prisma. */
export function userVoucherStatusWhere(status: UserVoucherStatus, now: Date): Prisma.UserVoucherWhereInput {
  const notExpired: Prisma.VoucherWhereInput = { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  switch (status) {
    case 'used':
      return { usedAt: { not: null } };
    case 'expired':
      return { usedAt: null, OR: [{ expiresAt: { lte: now } }, { voucher: { expiresAt: { lte: now } } }] };
    case 'available':
      return {
        usedAt: null,
        expiresAt: { gt: now },
        voucher: { deletedAt: null, ...voucherStatusWhere('active', now) },
      };
    case 'inactive':
      return {
        usedAt: null,
        expiresAt: { gt: now },
        voucher: { AND: [notExpired, { OR: [{ isActive: false }, { deletedAt: { not: null } }] }] },
      };
  }
}

const REASON: Record<Exclude<UserVoucherStatus, 'available'>, string> = {
  used: 'Voucher sudah dipakai',
  expired: 'Voucher sudah kedaluwarsa',
  inactive: 'Voucher sudah tidak aktif',
};

/** Alasan voucher tidak bisa dipakai di toko ini, atau null bila bisa. */
export function unusableReason(uv: UsabilityInput, storeId: string, now: Date): string | null {
  const status = userVoucherStatus(uv, now);
  if (status !== 'available') return REASON[status];
  if (uv.voucher.storeId && uv.voucher.storeId !== storeId) return 'Voucher tidak berlaku di toko ini';
  return null;
}

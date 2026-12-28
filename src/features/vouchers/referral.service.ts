import { Prisma, VoucherTrigger } from '@prisma/client';
import { AppError } from '../../errors/appError';
import { normalizeReferralCode } from '../../utils/referral-code';
import { findActiveTemplates, issueVouchers } from './voucher-issuer';

type Tx = Prisma.TransactionClient;

const INVALID_CODE = 'Kode referral tidak ditemukan';

/** Tautkan user baru ke pemilik kode. Satu user hanya bisa memakai referral sekali. */
async function linkReferrer(tx: Tx, userId: string, code: string) {
  const referrer = await tx.user.findFirst({
    where: { referralCode: code, deletedAt: null, id: { not: userId } },
    select: { id: true },
  });
  if (!referrer) throw AppError.badRequest(INVALID_CODE, { referralCode: [INVALID_CODE] });

  const { count } = await tx.user.updateMany({
    where: { id: userId, referredById: null },
    data: { referredById: referrer.id },
  });
  if (count === 0) throw AppError.conflict('Kode referral sudah pernah dipakai');
}

// FEATURE 2 - SPRINT 5: Voucher referral
/**
 * Hook registrasi (Fitur 1): tautkan user baru ke pemilik kode dan terbitkan voucher REFERRAL untuknya.
 * Panggil di transaksi pembuatan user. Kode kosong = dilewati. Kontrak: ./README.md
 *
 * @throws AppError 400 `details.referralCode` bila kode tidak dikenal (registrasi ikut batal).
 * @returns jumlah voucher yang terbit
 */
export async function applyReferral(
  tx: Tx,
  { userId, referralCode, now = new Date() }: { userId: string; referralCode?: string | null; now?: Date },
): Promise<number> {
  const code = normalizeReferralCode(referralCode);
  if (!code) return 0;
  await linkReferrer(tx, userId, code);
  const templates = await findActiveTemplates(tx, [VoucherTrigger.REFERRAL], now);
  return issueVouchers(tx, { userId, templates, now });
}

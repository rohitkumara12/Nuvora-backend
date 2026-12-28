import { randomBytes } from 'node:crypto';

/** Kode referral unik per user (10 karakter hex). Dipakai setiap kali akun dibuat. */
export function generateReferralCode() {
  return randomBytes(5).toString('hex').toUpperCase();
}

/** Input user → bentuk yang disimpan. Kosong = tidak memakai referral. */
export function normalizeReferralCode(input?: string | null) {
  return input?.trim().toUpperCase() || null;
}

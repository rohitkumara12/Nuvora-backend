import { createHash, randomBytes } from 'node:crypto';

/**
 * Token sekali pakai untuk link di email (aktivasi, reset password).
 * Yang dikirim ke user adalah token mentah; yang disimpan di DB hanya hash-nya,
 * jadi kalau database bocor, link tetap tidak bisa dipakai.
 */
export function generateToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

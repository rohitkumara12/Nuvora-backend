import type { RequestHandler } from 'express';
import { prisma } from '../lib/prisma';
import { AppError } from '../errors/appError';
import { verifyAccessToken } from '../utils/jwt';
import { ACCESS_TOKEN_COOKIE } from '../utils/cookie';

function extractToken(cookies: Record<string, string> | undefined, authHeader?: string) {
  const fromCookie = cookies?.[ACCESS_TOKEN_COOKIE];
  if (fromCookie) return fromCookie;
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7);
  return null;
}

/**
 * Memastikan request berasal dari user yang login.
 * Role & storeId diambil ulang dari database (bukan hanya dari isi token),
 * supaya perubahan role atau user yang dihapus langsung berlaku.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = extractToken(req.cookies, req.headers.authorization);
  if (!token) throw AppError.unauthorized();

  let userId: string;
  try {
    userId = verifyAccessToken(token).sub;
  } catch {
    throw AppError.unauthorized('Sesi tidak valid atau sudah berakhir, silakan login ulang');
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: { id: true, role: true, storeId: true },
  });
  if (!user) throw AppError.unauthorized('Akun tidak ditemukan');

  req.user = user;
  next();
};

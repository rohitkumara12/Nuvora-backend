import type { RequestHandler } from 'express';
import { Role } from '@prisma/client';
import { AppError } from '../errors/appError';

export const ADMIN_ROLES: Role[] = [Role.SUPER_ADMIN, Role.STORE_ADMIN];

/**
 * Membatasi akses berdasarkan role. Pasang SETELAH `authenticate`.
 *
 * @example
 * router.get('/users', authenticate, authorize(Role.SUPER_ADMIN), handler)
 * router.get('/orders', authenticate, authorize(...ADMIN_ROLES), handler)
 */
export const authorize =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) throw AppError.unauthorized();
    if (!allowed.includes(req.user.role)) throw AppError.forbidden();
    next();
  };

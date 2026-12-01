import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/appError';
import { Jwt } from '../lib/jwt.lib';
import { prisma } from '../config/prisma-client.config';
import type { Role } from '@prisma/client';

interface AuthPayload {
  id: string;
  role: Role;
}

// Decode Access Token
async function decodeAccessToken(token: string) {
  const payload = await Jwt.verify(token, process.env.JWT_ACCESS_SECRET_KEY!);

  if (typeof payload === 'string' || typeof payload.id !== 'string') {
    throw new Error('Invalid token payload');
  }

  return payload as AuthPayload;
}

// Verify Access Token
async function verifyAccessToken(token?: string) {
  if (!token) {
    throw new AppError(401, 'Access token is required');
  }

  try {
    return await decodeAccessToken(token);
  } catch {
    throw new AppError(401, 'Invalid or expired access token');
  }
}

// Find Authenticated User
async function findAuthenticatedUser(id: string) {
  const user = await prisma.user.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, role: true, isVerified: true },
  });

  if (!user) {
    throw new AppError(401, 'User not found');
  }

  return user;
}

// Authentication
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const payload = await verifyAccessToken(req.cookies.accessToken);
    const user = await findAuthenticatedUser(payload.id);

    res.locals.payload = user;
    next();
  } catch (error) {
    next(error);
  }
}

// Authorization
export function authorize(roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const { payload } = res.locals;
    if (!payload) {
      return next(new AppError(401, 'Unauthorized'));
    }
    if (!roles.includes(payload.role)) {
      return next(new AppError(403, 'Forbidden'));
    }
    next();
  };
}

// Email Verification Authorization
export function requireVerified(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!res.locals.payload) {
    return next(new AppError(401, 'Unauthorized'));
  }

  if (!res.locals.payload.isVerified) {
    return next(new AppError(403, 'Please verify your email first'));
  }

  next();
}

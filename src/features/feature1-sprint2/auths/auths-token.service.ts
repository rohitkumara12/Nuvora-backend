import { randomBytes, createHash } from 'node:crypto';
import { prisma } from '../../../config/prisma-client.config';
import { AppError } from '../../../errors/appError';
import { Jwt } from '../../../lib/jwt.lib';
import type { Prisma, Role } from '@prisma/client';

// REFRESH TOKEN INCLUDE
const refreshTokenInclude = {
  user: true,
} satisfies Prisma.UserTokenInclude;

type RefreshTokenRecord = Prisma.UserTokenGetPayload<{
  include: typeof refreshTokenInclude;
}>;

export class AuthsTokenService {
  // Hash Token
  private static hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  // Generate Access Token
  static async generateAccessToken(id: string, role: Role) {
    return Jwt.generate({ id, role }, process.env.JWT_ACCESS_SECRET_KEY!, {
      expiresIn: '5m',
    });
  }

  // Prepare Refresh Token Data
  private static getRefreshTokenData(
    userId: string,
    token: string,
    expiresAt: Date,
  ): Prisma.UserTokenUncheckedCreateInput {
    return {
      userId,
      type: 'REFRESH_TOKEN',
      tokenHash: this.hashToken(token),
      expiresAt,
    };
  }

  // Generate Refresh Token
  static async generateRefreshToken(
    userId: string,
    tx: Prisma.TransactionClient = prisma,
    expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000),
  ) {
    const token = randomBytes(32).toString('hex');
    await tx.userToken.create({
      data: this.getRefreshTokenData(userId, token, expiresAt),
    });
    return token;
  }

  // Check Account Status
  private static checkAccountStatus(record: RefreshTokenRecord) {
    if (record.user.deletedAt || !record.user.isVerified) {
      throw new AppError(401, 'Account is unavailable');
    }
  }

  // Validate Refresh Token
  private static validateRefreshToken(record: RefreshTokenRecord | null) {
    if (
      !record ||
      record.type !== 'REFRESH_TOKEN' ||
      record.usedAt ||
      record.expiresAt <= new Date()
    ) {
      throw new AppError(401, 'Invalid or expired refresh token');
    }
    this.checkAccountStatus(record);
    return record;
  }

  // Find Refresh Token
  static async findRefreshToken(token: string) {
    const record = await prisma.userToken.findUnique({
      where: { tokenHash: this.hashToken(token) },
      include: refreshTokenInclude,
    });
    return this.validateRefreshToken(record);
  }

  // Prepare Consume Token Filter
  private static getConsumeTokenFilter(
    tokenId: string,
  ): Prisma.UserTokenWhereInput {
    return {
      id: tokenId,
      type: 'REFRESH_TOKEN',
      usedAt: null,
      expiresAt: { gt: new Date() },
    };
  }

  // Consume Refresh Token
  private static async consumeRefreshToken(
    tx: Prisma.TransactionClient,
    tokenId: string,
  ) {
    const result = await tx.userToken.updateMany({
      where: this.getConsumeTokenFilter(tokenId),
      data: { usedAt: new Date() },
    });
    if (result.count !== 1) {
      throw new AppError(401, 'Invalid or expired refresh token');
    }
  }

  // Rotate Refresh Token
  static async rotateRefreshToken(
    tokenId: string,
    userId: string,
    expiresAt: Date,
  ) {
    return prisma.$transaction(async (tx) => {
      await this.consumeRefreshToken(tx, tokenId);
      return this.generateRefreshToken(userId, tx, expiresAt);
    });
  }

  // Revoke Refresh Token
  static async revokeRefreshToken(token: string) {
    await prisma.userToken.updateMany({
      where: {
        tokenHash: this.hashToken(token),
        type: 'REFRESH_TOKEN',
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });
  }
}
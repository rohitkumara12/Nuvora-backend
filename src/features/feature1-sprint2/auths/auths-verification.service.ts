import { randomBytes, createHash } from 'node:crypto';
import { AppError } from '../../../errors/appError';
import { prisma } from '../../../config/prisma-client.config';
import { Bcrypt } from '../../../lib/bcrypt.lib';
import transporter from '../../../lib/transporter.lib';
import type { Prisma } from '@prisma/client';
import type {
  VerifyEmailInput,
  ResendVerificationInput,
} from '../../../validators/auths.validator';

type VerificationTokenRecord = Prisma.UserTokenGetPayload<{
  include: { user: true };
}>;

export class AuthsVerificationService {
  // Generate Token Hash
  private static hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  // Create Verification Token
  static async createVerificationToken(userId: string) {
    const token = randomBytes(32).toString('hex');
    await prisma.userToken.create({
      data: {
        userId,
        type: 'VERIFY_EMAIL',
        tokenHash: this.hashToken(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    return token;
  }

  // Verification Email Template
  private static getVerificationEmailTemplate(token: string) {
    const url = `${process.env.FRONTEND_URL}/verify-email?token=${token}`;

    return `
      <h2>Welcome to Nuvora!</h2>
      <p>Please verify your email and set your password.</p>
      <a href="${url}">Verify Email</a>
      <p>This link expires in 1 hour.</p>
    `;
  }

  // Send Verification Email
  static async sendVerificationEmail(email: string, token: string) {
    await transporter.sendMail({
      from: process.env.NODEMAILER_EMAIL,
      to: email,
      subject: 'Verify Your Nuvora Account',
      html: this.getVerificationEmailTemplate(token),
    });
  }

  // Check Verification Account
  private static checkVerificationAccount(record: VerificationTokenRecord) {
    if (record.user.deletedAt || record.user.isVerified) {
      throw new AppError(400, 'Account cannot be verified');
    }
  }

  // Validate Verification Token
  private static validateVerificationToken(
    record: VerificationTokenRecord | null,
  ) {
    if (
      !record ||
      record.type !== 'VERIFY_EMAIL' ||
      record.usedAt ||
      record.expiresAt <= new Date()
    ) {
      throw new AppError(400, 'Invalid or expired verification token');
    }
    this.checkVerificationAccount(record);
    return record;
  }

  // Find Verification Token
  private static async findVerificationToken(token: string) {
    const record = await prisma.userToken.findUnique({
      where: { tokenHash: this.hashToken(token) },
      include: { user: true },
    });
    return this.validateVerificationToken(record);
  }

  // Prepare Verification Token Filter
  private static getConsumeTokenFilter(
    tokenId: string,
  ): Prisma.UserTokenWhereInput {
    return {
      id: tokenId,
      type: 'VERIFY_EMAIL',
      usedAt: null,
      expiresAt: { gt: new Date() },
    };
  }

  // Consume Verification Token
  private static async consumeVerificationToken(
    tx: Prisma.TransactionClient,
    tokenId: string,
  ) {
    const result = await tx.userToken.updateMany({
      where: this.getConsumeTokenFilter(tokenId),
      data: { usedAt: new Date() },
    });
    if (result.count !== 1) {
      throw new AppError(400, 'Invalid or expired verification token');
    }
  }

  // Update Verified User
  private static async updateVerifiedUser(
    tx: Prisma.TransactionClient,
    userId: string,
    passwordHash: string,
  ) {
    const result = await tx.user.updateMany({
      where: { id: userId, isVerified: false, deletedAt: null },
      data: { passwordHash, isVerified: true },
    });
    if (result.count !== 1) {
      throw new AppError(400, 'Account cannot be verified');
    }
  }

  // Complete Verification
  private static async completeVerification(
    tokenId: string,
    userId: string,
    passwordHash: string,
  ) {
    await prisma.$transaction(async (tx) => {
      await this.consumeVerificationToken(tx, tokenId);
      await this.updateVerifiedUser(tx, userId, passwordHash);
    });
  }

  // Verify Email and Set Password
  static async verifyEmail({ body }: VerifyEmailInput) {
    const record = await this.findVerificationToken(body.token);
    const passwordHash = await Bcrypt.hashPassword(body.password);

    await this.completeVerification(record.id, record.userId, passwordHash);
  }

  // Invalidate Previous Verification Tokens
  private static async invalidateVerificationTokens(userId: string) {
    await prisma.userToken.updateMany({
      where: {
        userId,
        type: 'VERIFY_EMAIL',
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });
  }

  // Resend Verification Email
  static async resendVerification({ body }: ResendVerificationInput) {
    const user = await prisma.user.findUnique({
      where: { email: body.email.trim().toLowerCase() },
    });
    if (!user || user.deletedAt || user.isVerified) {
      return;
    }
    await this.invalidateVerificationTokens(user.id);
    const token = await this.createVerificationToken(user.id);
    await this.sendVerificationEmail(user.email, token);
  }
}

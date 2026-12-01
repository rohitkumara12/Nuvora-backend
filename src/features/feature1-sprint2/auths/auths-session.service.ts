import { prisma } from '../../../config/prisma-client.config';
import { AppError } from '../../../errors/appError';
import { Bcrypt } from '../../../lib/bcrypt.lib';
import { AuthsTokenService } from './auths-token.service';
import type { Prisma, Role, User } from '@prisma/client';
import type { LoginUserInput } from '../../../validators/auths.validator';

const userSelect = {
  email: true,
  name: true,
  avatarUrl: true,
  role: true,
  isVerified: true,
  referralCode: true,
  storeId: true,
} satisfies Prisma.UserSelect;

export class AuthsSessionService {
  // Validate Login Credentials
  private static async validateCredentials({ body }: LoginUserInput) {
    const user = await prisma.user.findUnique({
      where: { email: body.email },
    });
    if (!user || user.deletedAt || !user.passwordHash) {
      throw new AppError(401, 'Email or password is incorrect');
    }
    await this.checkPassword(body.password, user.passwordHash);
    return user;
  }

  // Check Password
  private static async checkPassword(password: string, passwordHash: string) {
    const isValid = await Bcrypt.comparePassword(password, passwordHash);
    if (!isValid) {
      throw new AppError(401, 'Email or password is incorrect');
    }
  }

  // Check Verification Status
  private static checkVerification(isVerified: boolean) {
    if (!isVerified) {
      throw new AppError(403, 'Please verify your email first');
    }
  }

  // Remove Sensitive User Data
  static sanitizeUser(user: User) {
    return {
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role,
      isVerified: user.isVerified,
      referralCode: user.referralCode,
      storeId: user.storeId,
    };
  }

  // Create Session
  static async createSession(userId: string, role: Role) {
    const accessToken = await AuthsTokenService.generateAccessToken(
      userId,
      role,
    );
    const refreshToken = await AuthsTokenService.generateRefreshToken(userId);

    return { accessToken, refreshToken };
  }

  // Login
  static async login(input: LoginUserInput) {
    const user = await this.validateCredentials(input);
    this.checkVerification(user.isVerified);

    const session = await this.createSession(user.id, user.role);
    const userWithoutPassword = this.sanitizeUser(user);

    return { ...session, userWithoutPassword };
  }

  // Refresh Session
  static async refreshToken(token: string) {
    if (!token) throw new AppError(401, 'Refresh token is required');
    const record = await AuthsTokenService.findRefreshToken(token);
    const { id, userId, expiresAt, user } = record;
    const accessToken = await AuthsTokenService.generateAccessToken(
      userId,
      user.role,
    );
    const refreshToken = await AuthsTokenService.rotateRefreshToken(
      id,
      userId,
      expiresAt,
    );
    return { accessToken, refreshToken, expiresAt };
  }

  // Logout
  static async logout(token?: string) {
    if (!token) return;

    await AuthsTokenService.revokeRefreshToken(token);
  }

  // Get Current User
  static async me(id: string) {
    const user = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: userSelect,
    });

    if (!user) {
      throw new AppError(404, 'User not found');
    }

    return user;
  }
}
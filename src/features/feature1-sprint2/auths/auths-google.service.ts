import { randomBytes } from 'node:crypto';
import { prisma } from '../../../config/prisma-client.config';
import { AppError } from '../../../errors/appError';
import { Google } from '../../../lib/google.lib';
import type { TokenPayload } from 'google-auth-library';
import type { GoogleLoginInput } from '../../../validators/auths.validator';
import { AuthsSessionService } from './auths-session.service';

export class AuthsGoogleService {
  // Verify Google Token
  private static async verifyGoogleToken(idToken: string) {
    const payload = await Google.verifyToken(idToken).catch(() => {
      throw new AppError(401, 'Invalid Google ID token');
    });

    if (!payload?.email || !payload.email_verified || !payload.sub) {
      throw new AppError(401, 'Invalid Google account');
    }

    return payload;
  }

  // Generate Referral Code
  private static generateReferralCode() {
    return `NUVORA-${randomBytes(8).toString('hex').toUpperCase()}`;
  }

  // Find Google Account
  private static async findGoogleAccount(providerAccountId: string) {
    return prisma.oauthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: 'google',
          providerAccountId,
        },
      },
      include: { user: true },
    });
  }

  // Check Registered Email
  private static async checkEmail(email: string) {
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (user) {
      throw new AppError(
        409,
        'Email already registered. Please log in using your existing account',
      );
    }
  }

  // Prepare Google User Data
  private static getGoogleUserData(payload: TokenPayload) {
    return {
      email: payload.email!.trim().toLowerCase(),
      name: payload.name,
      avatarUrl: payload.picture,
      isVerified: true,
      referralCode: this.generateReferralCode(),
    };
  }

  // Create Google User
  private static async createGoogleUser(payload: TokenPayload) {
    return prisma.user.create({
      data: {
        ...this.getGoogleUserData(payload),
        role: 'USER',
        oauthAccounts: {
          create: {
            provider: 'google',
            providerAccountId: payload.sub,
          },
        },
      },
    });
  }

  // Get or Create Google User
  private static async getOrCreateUser(payload: TokenPayload) {
    const account = await this.findGoogleAccount(payload.sub);

    if (account) {
      if (account.user.deletedAt || !account.user.isVerified) {
        throw new AppError(401, 'Account is unavailable');
      }
      return account.user;
    }

    await this.checkEmail(payload.email!.trim().toLowerCase());
    return this.createGoogleUser(payload);
  }

  // Google Login
  static async login({ body }: GoogleLoginInput) {
    const payload = await this.verifyGoogleToken(body.idToken);
    const user = await this.getOrCreateUser(payload);

    const session = await AuthsSessionService.createSession(user.id, user.role);
    const userWithoutPassword = AuthsSessionService.sanitizeUser(user);

    return { ...session, userWithoutPassword };
  }
}
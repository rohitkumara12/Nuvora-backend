import { AppError } from '../../../errors/appError';
import { randomBytes } from 'node:crypto';
import { prisma } from '../../../config/prisma-client.config';
import type {
  RegisterUserInput,
  VerifyEmailInput,
  ResendVerificationInput,
} from '../../../validators/auths.validator';
import { AuthsVerificationService } from './auths-verification.service';

const registrationUserSelect = {
  id: true,
  email: true,
  isVerified: true,
};

export class AuthsService {
  // Generate Referral Code
  private static generateReferralCode() {
    return `NUVORA-${randomBytes(8).toString('hex').toUpperCase()}`;
  }

  // Check Registered Email
  private static async checkEmail(email: string) {
    const findUser = await prisma.user.findUnique({
      where: { email },
    });

    if (findUser) {
      throw new AppError(409, 'Email already exists');
    }
  }

  // Create User
  private static async createUser(email: string) {
    return prisma.user.create({
      data: {
        email,
        referralCode: this.generateReferralCode(),
        role: 'USER',
        isVerified: false,
      },
      select: registrationUserSelect,
    });
  }

  // Send Registration Verification
  private static async sendRegistrationVerification(
    userId: string,
    email: string,
  ) {
    const token =
      await AuthsVerificationService.createVerificationToken(userId);

    await AuthsVerificationService.sendVerificationEmail(email, token);
  }

  // Register User
  static async register({ body }: RegisterUserInput) {
    const email = body.email.trim().toLowerCase();
    await this.checkEmail(email);

    const user = await this.createUser(email);
    await this.sendRegistrationVerification(user.id, user.email);

    return {
      email: user.email,
      isVerified: user.isVerified,
    };
  }

  // Verify Email and Set Password
  static async verifyEmail(input: VerifyEmailInput) {
    return AuthsVerificationService.verifyEmail(input);
  }

  // Resend Verification Email
  static async resendVerification(input: ResendVerificationInput) {
    return AuthsVerificationService.resendVerification(input);
  }
}
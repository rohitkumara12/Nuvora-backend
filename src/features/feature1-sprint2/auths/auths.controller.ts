import { Request, Response } from 'express';
import {
  registerUserSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  loginUserSchema,
  googleLoginSchema,
} from '../../../validators/auths.validator';
import { validate } from '../../../validators/validate';
import { AuthsService } from './auths.service';
import { AuthsSessionService } from './auths-session.service';
import { AuthsGoogleService } from './auths-google.service';

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};

export class AuthController {
  // Set Access Token Cookie
  private static setAccessCookie(res: Response, accessToken: string) {
    res.cookie('accessToken', accessToken, {
      ...cookieOptions,
      maxAge: 5 * 60 * 1000,
    });
  }

  // Set Refresh Token Cookie
  private static setRefreshCookie(
    res: Response,
    refreshToken: string,
    expiresAt: Date,
  ) {
    res.cookie('refreshToken', refreshToken, {
      ...cookieOptions,
      expires: expiresAt,
    });
  }

  // Set Authentication Cookies
  private static setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
    expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000),
  ) {
    AuthController.setAccessCookie(res, accessToken);
    AuthController.setRefreshCookie(res, refreshToken, expiresAt);
  }

  // Register User
  static async register(req: Request, res: Response) {
    const { body } = validate(registerUserSchema, { body: req.body });
    const user = await AuthsService.register({ body });

    res.status(201).json({
      success: true,
      message: 'Registration successful. Please verify your email',
      data: user,
    });
  }

  // Verify Email and Set Password
  static async verifyEmail(req: Request, res: Response) {
    const { body } = validate(verifyEmailSchema, { body: req.body });
    await AuthsService.verifyEmail({ body });

    res.status(200).json({
      success: true,
      message: 'Email verified successfully. Please log in',
      data: {},
    });
  }

  // Resend Verification Email
  static async resendVerification(req: Request, res: Response) {
    const { body } = validate(resendVerificationSchema, { body: req.body });
    await AuthsService.resendVerification({ body });

    res.status(200).json({
      success: true,
      message: 'If eligible, a verification email will be sent',
      data: {},
    });
  }

  // Login
  static async login(req: Request, res: Response) {
    const { body } = validate(loginUserSchema, { body: req.body });
    const session = await AuthsSessionService.login({ body });
    AuthController.setAuthCookies(res, session.accessToken, session.refreshToken);

    res.status(200).json({
      success: true,
      message: 'Logged in successfully',
      data: session.userWithoutPassword,
    });
  }

  // Google Login
  static async googleLogin(req: Request, res: Response) {
    const { body } = validate(googleLoginSchema, { body: req.body });
    const session = await AuthsGoogleService.login({ body });
    AuthController.setAuthCookies(res, session.accessToken, session.refreshToken);

    res.status(200).json({
      success: true,
      message: 'Logged in with Google successfully',
      data: session.userWithoutPassword,
    });
  }

  // Refresh Token
  static async refreshToken(req: Request, res: Response) {
    const session = await AuthsSessionService.refreshToken(req.cookies.refreshToken);
    AuthController.setAuthCookies(
      res, session.accessToken, session.refreshToken, session.expiresAt,
    );

    res.status(200).json({
      success: true,
      message: 'Session refreshed successfully',
      data: {},
    });
  }

  // Logout
  static async logout(req: Request, res: Response) {
    await AuthsSessionService.logout(req.cookies.refreshToken);

    res.clearCookie('accessToken', cookieOptions);
    res.clearCookie('refreshToken', cookieOptions);

    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
      data: {},
    });
  }

  // Get Current User
  static async me(req: Request, res: Response) {
    const { payload } = res.locals;
    const user = await AuthsSessionService.me(payload.id);

    res.status(200).json({
      success: true,
      message: 'Session login valid',
      data: user,
    });
  }
}
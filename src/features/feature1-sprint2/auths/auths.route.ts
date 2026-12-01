import { Router } from 'express';
import { AuthController } from './auths.controller';
import {
  authenticate,
  requireVerified,
} from '../../../middleware/auths.middleware';

export const AuthsRoute = Router();

// Registration
AuthsRoute.post('/register', AuthController.register);

// Email Verification
AuthsRoute.post('/verify-email', AuthController.verifyEmail);

// Resend Verification
AuthsRoute.post('/resend-verification', AuthController.resendVerification);

// Login
AuthsRoute.post('/login', AuthController.login);

// Google Login
AuthsRoute.post('/google', AuthController.googleLogin);

// Refresh Token
AuthsRoute.post('/refresh-token', AuthController.refreshToken);

// Logout
AuthsRoute.post('/logout', AuthController.logout);

// Get Current User
AuthsRoute.get(
  '/me',
  authenticate,
  requireVerified,
  AuthController.me,
);
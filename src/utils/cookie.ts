import type { CookieOptions } from 'express';
import { isProduction } from '../config/env';

export const ACCESS_TOKEN_COOKIE = 'nuvora_token';

export const accessTokenCookieOptions: CookieOptions = {
  httpOnly: true, // tidak bisa dibaca JavaScript di browser (aman dari XSS)
  secure: isProduction, // hanya lewat HTTPS di production
  sameSite: 'lax',
  path: '/',
  maxAge: 24 * 60 * 60 * 1000, // 1 hari, samakan dengan JWT_EXPIRES_IN
};

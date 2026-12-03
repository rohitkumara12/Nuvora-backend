import type { Request, Response } from 'express';
import * as authService from './auth.service';
import { getInvitation } from './invitation.service';
import { ACCESS_TOKEN_COOKIE, accessTokenCookieOptions } from '../../utils/cookie';

export async function login(req: Request, res: Response) {
  const { token, user } = await authService.login(req.body);
  res.cookie(ACCESS_TOKEN_COOKIE, token, accessTokenCookieOptions);
  res.json({ message: 'Login berhasil', data: user });
}

export function logout(_req: Request, res: Response) {
  const { maxAge: _maxAge, ...clearOptions } = accessTokenCookieOptions;
  res.clearCookie(ACCESS_TOKEN_COOKIE, clearOptions);
  res.json({ message: 'Logout berhasil' });
}

export async function me(req: Request, res: Response) {
  const user = await authService.getProfile(req.user!.id);
  res.json({ data: user });
}

export async function checkInvitation(req: Request<{ token: string }>, res: Response) {
  const data = await getInvitation(req.params.token);
  res.json({ data });
}

export async function setPassword(req: Request, res: Response) {
  const { token, user } = await authService.setPassword(req.body);
  res.cookie(ACCESS_TOKEN_COOKIE, token, accessTokenCookieOptions);
  res.json({ message: 'Password berhasil dibuat', data: user });
}

export async function updateAvatar(req: Request, res: Response) {
  // req.file dijamin ada oleh middleware uploadImage (required).
  const user = await authService.updateAvatar(req.user!.id, req.file!);
  res.json({ message: 'Foto profil berhasil diperbarui', data: user });
}

export async function removeAvatar(req: Request, res: Response) {
  const user = await authService.removeAvatar(req.user!.id);
  res.json({ message: 'Foto profil dihapus', data: user });
}

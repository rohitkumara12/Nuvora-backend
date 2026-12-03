import { Router } from 'express';
import * as authController from './auth.controller';
import { loginSchema, setPasswordSchema } from './auth.schema';
import { validateBody } from '../../middlewares/validate';
import { authenticate } from '../../middlewares/authenticate';
import { uploadImage } from '../../middlewares/upload';

export const authRouter = Router();

authRouter.post('/login', validateBody(loginSchema), authController.login);
authRouter.post('/logout', authController.logout);
authRouter.get('/me', authenticate, authController.me);

// Foto profil: multipart/form-data, field "avatar" (.jpg/.jpeg/.png/.gif, maks 1MB).
authRouter.patch('/me/avatar', authenticate, uploadImage('avatar'), authController.updateAvatar);
authRouter.delete('/me/avatar', authenticate, authController.removeAvatar);

// Aktivasi akun dari link email (publik, tanpa login).
authRouter.get('/invitations/:token', authController.checkInvitation);
authRouter.post('/set-password', validateBody(setPasswordSchema), authController.setPassword);

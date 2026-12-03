import { z } from 'zod';

export const loginSchema = z.object({
  email: z.email('Format email tidak valid').trim().toLowerCase(),
  password: z.string({ error: 'Password wajib diisi' }).min(1, 'Password wajib diisi'),
});

export const passwordSchema = z
  .string({ error: 'Password wajib diisi' })
  .min(8, 'Password minimal 8 karakter')
  .max(72, 'Password maksimal 72 karakter') // batas bcrypt
  .regex(/[a-zA-Z]/, 'Password harus mengandung huruf')
  .regex(/[0-9]/, 'Password harus mengandung angka');

export const setPasswordSchema = z.object({
  token: z.string({ error: 'Token wajib diisi' }).min(1, 'Token wajib diisi'),
  password: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type SetPasswordInput = z.infer<typeof setPasswordSchema>;

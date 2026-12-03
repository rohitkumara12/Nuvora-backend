import type { Request, Response } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import * as adminService from './admin.service';
import { AppError } from '../../errors/appError';
import { userIdParamSchema } from './admin.schema';

export async function overview(req: Request, res: Response) {
  const data = await adminService.getOverview(req.user!);
  res.json({ data });
}

const listUsersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().min(1).optional(),
  role: z.enum(Role).optional(),
});

export async function listUsers(req: Request, res: Response) {
  const parsed = listUsersQuery.safeParse(req.query);
  if (!parsed.success) {
    throw AppError.badRequest('Query tidak valid', z.flattenError(parsed.error).fieldErrors);
  }
  const result = await adminService.listUsers(parsed.data);
  res.json(result);
}

export async function listStores(_req: Request, res: Response) {
  const data = await adminService.listStores();
  res.json({ data });
}

export async function createStoreAdmin(req: Request, res: Response) {
  const { user, emailSent } = await adminService.createStoreAdmin(req.body);
  res.status(201).json({
    message: emailSent
      ? `Store admin dibuat. Undangan untuk membuat password dikirim ke ${user.email}`
      : 'Store admin dibuat, tetapi email undangan gagal dikirim. Gunakan "Kirim ulang undangan".',
    data: user,
    emailSent,
  });
}

export async function updateStoreAdmin(req: Request, res: Response) {
  const params = userIdParamSchema.safeParse(req.params);
  if (!params.success) throw AppError.badRequest('ID user tidak valid');

  const { user, emailSent } = await adminService.updateStoreAdmin(params.data.id, req.body);
  const message =
    emailSent === null
      ? 'Store admin berhasil diperbarui'
      : emailSent
        ? `Store admin diperbarui. Undangan baru dikirim ke ${user.email}`
        : 'Store admin diperbarui, tetapi email undangan gagal dikirim. Gunakan "Kirim ulang undangan".';
  res.json({ message, data: user, emailSent });
}

export async function resendInvitation(req: Request, res: Response) {
  const params = userIdParamSchema.safeParse(req.params);
  if (!params.success) throw AppError.badRequest('ID user tidak valid');

  const data = await adminService.resendInvitation(params.data.id);
  res.json({ message: `Undangan baru dikirim ke ${data.email}`, data });
}

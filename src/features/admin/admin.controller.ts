import type { Request, Response } from 'express';
import * as adminService from './admin.service';
import type { ListStoresQuery, ListUsersQuery } from './admin.schema';

// Query, params, dan body sudah divalidasi + di-parse oleh middleware `validate` di router.

export async function overview(req: Request, res: Response) {
  const data = await adminService.getOverview(req.user!);
  res.json({ data });
}

export async function listUsers(req: Request, res: Response) {
  const result = await adminService.listUsers(req.query as unknown as ListUsersQuery);
  res.json(result);
}

export async function listStores(req: Request, res: Response) {
  const result = await adminService.listStores(req.query as unknown as ListStoresQuery);
  res.json(result);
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

export async function updateStoreAdmin(req: Request<{ id: string }>, res: Response) {
  const { user, emailSent } = await adminService.updateStoreAdmin(req.params.id, req.body);
  const message =
    emailSent === null
      ? 'Store admin berhasil diperbarui'
      : emailSent
        ? `Store admin diperbarui. Undangan baru dikirim ke ${user.email}`
        : 'Store admin diperbarui, tetapi email undangan gagal dikirim. Gunakan "Kirim ulang undangan".';
  res.json({ message, data: user, emailSent });
}

export async function resendInvitation(req: Request<{ id: string }>, res: Response) {
  const data = await adminService.resendInvitation(req.params.id);
  res.json({ message: `Undangan baru dikirim ke ${data.email}`, data });
}

import type { Request, Response } from 'express';
import * as vouchers from './vouchers.admin.service';
import type { CreateVoucherInput, ListVouchersQuery, UpdateVoucherInput, VoucherIdParam } from './vouchers.schema';

// ==================== ADMIN (super admin & store admin) ====================
// Query, params, dan body sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 4: Daftar voucher
export async function adminListVouchers(req: Request, res: Response) {
  res.json(await vouchers.listVouchers(req.user!, req.query as unknown as ListVouchersQuery));
}

// FEATURE 2 - SPRINT 4: Detail voucher
export async function adminGetVoucher(req: Request, res: Response) {
  const { id } = req.params as VoucherIdParam;
  res.json({ data: await vouchers.getVoucher(req.user!, id) });
}

// FEATURE 2 - SPRINT 4: Buat voucher
export async function adminCreateVoucher(req: Request, res: Response) {
  const data = await vouchers.createVoucher(req.user!, req.body as CreateVoucherInput);
  res.status(201).json({ message: `Voucher "${data.name}" berhasil dibuat`, data });
}

// FEATURE 2 - SPRINT 4: Ubah voucher
export async function adminUpdateVoucher(req: Request, res: Response) {
  const { id } = req.params as VoucherIdParam;
  const data = await vouchers.updateVoucher(req.user!, id, req.body as UpdateVoucherInput);
  res.json({ message: `Voucher "${data.name}" berhasil diperbarui`, data });
}

// FEATURE 2 - SPRINT 4: Hapus voucher
export async function adminDeleteVoucher(req: Request, res: Response) {
  const { id } = req.params as VoucherIdParam;
  const data = await vouchers.deleteVoucher(req.user!, id);
  res.json({ message: `Voucher "${data.name}" berhasil dihapus`, data });
}

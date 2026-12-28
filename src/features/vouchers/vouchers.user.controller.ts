import type { Request, Response } from 'express';
import type { ValidateVoucherInput } from '../discounts/discounts.schema';
import * as myVouchers from './vouchers.user.service';
import type { ListMyVouchersQuery } from './vouchers.user.schema';

// ==================== USER (semua role yang login) ====================
// Query dan body sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 5: Daftar Voucher Saya
export async function listMyVouchers(req: Request, res: Response) {
  res.json(await myVouchers.listMyVouchers(req.user!.id, req.query as unknown as ListMyVouchersQuery));
}

// FEATURE 2 - SPRINT 5: Cek voucher untuk satu keranjang
export async function validateVoucher(req: Request, res: Response) {
  const data = await myVouchers.validateVoucher(req.user!.id, req.body as ValidateVoucherInput);
  res.json({ data });
}

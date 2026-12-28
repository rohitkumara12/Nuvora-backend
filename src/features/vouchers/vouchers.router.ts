import { Router } from 'express';
import { validate } from '../../middlewares/validate';
import {
  adminCreateVoucher,
  adminDeleteVoucher,
  adminGetVoucher,
  adminListVouchers,
  adminUpdateVoucher,
} from './vouchers.controller';
import {
  createVoucherSchema,
  listVouchersQuerySchema,
  updateVoucherSchema,
  voucherIdParamSchema,
} from './vouchers.schema';

// Dipasang di bawah /api/admin/vouchers (sudah melewati authenticate + authorize admin).
// Super admin: semua toko + voucher global. Store admin: hanya voucher tokonya (dicek di service).
export const adminVouchersRouter = Router();

// FEATURE 2 - SPRINT 4: Voucher list, detail, create, update, delete
adminVouchersRouter.get('/', validate({ query: listVouchersQuerySchema }), adminListVouchers);
adminVouchersRouter.get('/:id', validate({ params: voucherIdParamSchema }), adminGetVoucher);
adminVouchersRouter.post('/', validate({ body: createVoucherSchema }), adminCreateVoucher);
adminVouchersRouter.patch(
  '/:id',
  validate({ params: voucherIdParamSchema, body: updateVoucherSchema }),
  adminUpdateVoucher,
);
adminVouchersRouter.delete('/:id', validate({ params: voucherIdParamSchema }), adminDeleteVoucher);

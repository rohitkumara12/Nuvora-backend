import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { validate } from '../../middlewares/validate';
import { validateVoucherSchema } from '../discounts/discounts.schema';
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
import { listMyVouchers, validateVoucher } from './vouchers.user.controller';
import { listMyVouchersQuerySchema } from './vouchers.user.schema';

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

// Dipasang di bawah /api/vouchers. Voucher milik user yang login.
export const userVouchersRouter = Router();
userVouchersRouter.use(authenticate);

// FEATURE 2 - SPRINT 5: Voucher Saya dan cek voucher checkout
userVouchersRouter.get('/', validate({ query: listMyVouchersQuerySchema }), listMyVouchers);
userVouchersRouter.post('/validate', validate({ body: validateVoucherSchema }), validateVoucher);

import { Router } from 'express';
import { Role } from '@prisma/client';
import * as adminController from './admin.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize, ADMIN_ROLES } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import {
  createStoreAdminSchema,
  listUsersQuerySchema,
  updateStoreAdminSchema,
  userIdParamSchema,
} from './admin.schema';
import { adminProductsRouter } from '../products/products.router';
import { adminCategoriesRouter } from '../categories/categories.router';
import { adminStoresRouter } from '../stores/stores.router';
import { adminInventoryRouter } from '../stocks/stocks.router';
import { adminDiscountsRouter } from '../discounts/discounts.router';
import { adminVouchersRouter } from '../vouchers/vouchers.router';
import { adminReportsRouter } from '../reports/reports.router';

export const adminRouter = Router();

// Semua route di bawah /api/admin wajib login sebagai admin (super atau store).
adminRouter.use(authenticate, authorize(...ADMIN_ROLES));

adminRouter.get('/overview', adminController.overview);

// Produk: semua admin (store admin read-only, stok hanya tokonya).
adminRouter.use('/products', adminProductsRouter);

// Kategori: semua admin bisa melihat, hanya super admin yang bisa tambah/ubah/hapus.
adminRouter.use('/categories', adminCategoriesRouter);

// Toko: hanya super admin (dicek di adminStoresRouter).
adminRouter.use('/stores', adminStoresRouter);

// Inventori: semua admin; store admin hanya tokonya sendiri (dicek di service).
adminRouter.use('/inventory', adminInventoryRouter);

// Diskon: semua admin; store admin hanya tokonya sendiri (dicek di service).
adminRouter.use('/discounts', adminDiscountsRouter);

// Voucher: semua admin; store admin hanya voucher tokonya (dicek di service).
adminRouter.use('/vouchers', adminVouchersRouter);

// Laporan: semua admin; store admin hanya tokonya (dicek di service).
adminRouter.use('/reports', adminReportsRouter);

// Manage User Data: hanya super admin.
const superOnly = authorize(Role.SUPER_ADMIN);

adminRouter.get('/users', superOnly, validate({ query: listUsersQuerySchema }), adminController.listUsers);
adminRouter.post('/users', superOnly, validate({ body: createStoreAdminSchema }), adminController.createStoreAdmin);
adminRouter.patch(
  '/users/:id',
  superOnly,
  validate({ params: userIdParamSchema, body: updateStoreAdminSchema }),
  adminController.updateStoreAdmin,
);
adminRouter.post(
  '/users/:id/resend-invitation',
  superOnly,
  validate({ params: userIdParamSchema }),
  adminController.resendInvitation,
);

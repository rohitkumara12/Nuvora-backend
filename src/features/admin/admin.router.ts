import { Router } from 'express';
import { Role } from '@prisma/client';
import * as adminController from './admin.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize, ADMIN_ROLES } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import {
  createStoreAdminSchema,
  listStoresQuerySchema,
  listUsersQuerySchema,
  updateStoreAdminSchema,
  userIdParamSchema,
} from './admin.schema';

export const adminRouter = Router();

// Semua route di bawah /api/admin wajib login sebagai admin (super atau store).
adminRouter.use(authenticate, authorize(...ADMIN_ROLES));

adminRouter.get('/overview', adminController.overview);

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

adminRouter.get('/stores', superOnly, validate({ query: listStoresQuerySchema }), adminController.listStores);

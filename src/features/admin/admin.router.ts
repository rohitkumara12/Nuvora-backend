import { Router } from 'express';
import { Role } from '@prisma/client';
import * as adminController from './admin.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize, ADMIN_ROLES } from '../../middlewares/authorize';
import { validateBody } from '../../middlewares/validate';
import { createStoreAdminSchema, updateStoreAdminSchema } from './admin.schema';

export const adminRouter = Router();

// Semua route di bawah /api/admin wajib login sebagai admin (super atau store).
adminRouter.use(authenticate, authorize(...ADMIN_ROLES));

adminRouter.get('/overview', adminController.overview);

// Manage User Data: hanya super admin.
const superOnly = authorize(Role.SUPER_ADMIN);

adminRouter.get('/users', superOnly, adminController.listUsers);
adminRouter.post('/users', superOnly, validateBody(createStoreAdminSchema), adminController.createStoreAdmin);
adminRouter.patch('/users/:id', superOnly, validateBody(updateStoreAdminSchema), adminController.updateStoreAdmin);
adminRouter.post('/users/:id/resend-invitation', superOnly, adminController.resendInvitation);

adminRouter.get('/stores', superOnly, adminController.listStores);

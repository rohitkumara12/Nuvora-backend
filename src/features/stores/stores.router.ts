import { Router } from 'express';
import { Role } from '@prisma/client';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import {
  StoresController,
  adminCreateStore,
  adminDeleteStore,
  adminGetStore,
  adminListCities,
  adminListStores,
  adminUpdateStore,
} from './stores.controller';
import {
  adminListStoresQuerySchema,
  createStoreSchema,
  storeIdParamSchema,
  updateStoreSchema,
} from './stores.schema';

// Publik (tanpa login): dipakai homepage untuk memilih toko.
export const storesRouter = Router();

// FEATURE 1 - SPRINT 1: Main Store
storesRouter.get('/main', StoresController.getMainStore);

// FEATURE 1 - SPRINT 1: Nearest Store
storesRouter.get('/nearest', StoresController.getNearestStore);

// ==================== ADMIN ====================
// Dipasang di bawah /api/admin/stores (sudah melewati authenticate + authorize admin). Khusus super admin.
export const adminStoresRouter = Router();
adminStoresRouter.use(authorize(Role.SUPER_ADMIN));

// FEATURE 2 - SPRINT 3: Store List, Detail, Create, Update, Delete
adminStoresRouter.get('/', validate({ query: adminListStoresQuerySchema }), adminListStores);
// Sebelum '/:id' supaya "cities" tidak dibaca sebagai ID toko.
adminStoresRouter.get('/cities', adminListCities);
adminStoresRouter.get('/:id', validate({ params: storeIdParamSchema }), adminGetStore);
adminStoresRouter.post('/', validate({ body: createStoreSchema }), adminCreateStore);
adminStoresRouter.patch(
  '/:id',
  validate({ params: storeIdParamSchema, body: updateStoreSchema }),
  adminUpdateStore,
);
adminStoresRouter.delete('/:id', validate({ params: storeIdParamSchema }), adminDeleteStore);

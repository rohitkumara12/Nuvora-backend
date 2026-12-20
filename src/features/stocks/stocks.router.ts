import { Router } from 'express';
import { validate } from '../../middlewares/validate';
import {
  adminAdjustStock,
  adminClearStock,
  adminCreateStock,
  adminListInventory,
  adminListInventoryStores,
  adminListStockJournals,
  adminSetStock,
} from './stocks.controller';
import {
  adjustStockSchema,
  clearStockSchema,
  createStockSchema,
  inventoryQuerySchema,
  journalQuerySchema,
  setStockSchema,
  stockProductParamSchema,
  storeScopeQuerySchema,
} from './stocks.schema';

// Dipasang di bawah /api/admin/inventory (sudah melewati authenticate + authorize admin).
// Super admin wajib mengirim storeId; store admin selalu tokonya sendiri (dicek di service).
export const adminInventoryRouter = Router();

adminInventoryRouter.get('/', validate({ query: inventoryQuerySchema }), adminListInventory);
adminInventoryRouter.get('/stores', adminListInventoryStores);
adminInventoryRouter.get('/journals', validate({ query: journalQuerySchema }), adminListStockJournals);
adminInventoryRouter.post('/adjustments', validate({ body: adjustStockSchema }), adminAdjustStock);

// CRUD stok satu produk di satu toko. storeId: body untuk POST/PUT, query untuk DELETE.
adminInventoryRouter.post('/stocks', validate({ body: createStockSchema }), adminCreateStock);
adminInventoryRouter.put(
  '/stocks/:productId',
  validate({ params: stockProductParamSchema, body: setStockSchema }),
  adminSetStock,
);
adminInventoryRouter.delete(
  '/stocks/:productId',
  validate({ params: stockProductParamSchema, query: storeScopeQuerySchema, body: clearStockSchema }),
  adminClearStock,
);

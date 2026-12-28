import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { validate } from '../../middlewares/validate';
import {
  adminCreateDiscount,
  adminDeleteDiscount,
  adminGetDiscount,
  adminListDiscounts,
  adminUpdateDiscount,
  applyDiscounts,
} from './discounts.controller';
import {
  applyDiscountsSchema,
  createDiscountSchema,
  discountIdParamSchema,
  listDiscountsQuerySchema,
  updateDiscountSchema,
} from './discounts.schema';

// Dipasang di bawah /api/admin/discounts (sudah melewati authenticate + authorize admin).
// Super admin: semua toko (storeId wajib saat membuat). Store admin: hanya tokonya (dicek di service).
export const adminDiscountsRouter = Router();

// FEATURE 2 - SPRINT 3: Diskon list, detail, create, update, delete
adminDiscountsRouter.get('/', validate({ query: listDiscountsQuerySchema }), adminListDiscounts);
adminDiscountsRouter.get('/:id', validate({ params: discountIdParamSchema }), adminGetDiscount);
adminDiscountsRouter.post('/', validate({ body: createDiscountSchema }), adminCreateDiscount);
adminDiscountsRouter.patch(
  '/:id',
  validate({ params: discountIdParamSchema, body: updateDiscountSchema }),
  adminUpdateDiscount,
);
adminDiscountsRouter.delete('/:id', validate({ params: discountIdParamSchema }), adminDeleteDiscount);

// Dipasang di bawah /api/discounts. Semua user yang login (pembeli maupun admin).
export const checkoutDiscountsRouter = Router();
checkoutDiscountsRouter.use(authenticate);

// FEATURE 2 - SPRINT 4: Pratinjau diskon checkout
checkoutDiscountsRouter.post('/apply', validate({ body: applyDiscountsSchema }), applyDiscounts);

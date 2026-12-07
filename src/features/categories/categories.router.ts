import { Router } from 'express';
import { Role } from '@prisma/client';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import * as categoriesController from './categories.controller';
import {
  categoryIdParamSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from './categories.schema';

/**
 * Dipasang di bawah /api/admin/categories (sudah melewati authenticate + authorize admin).
 * - Super admin: CRUD penuh
 * - Store admin: read-only (GET saja)
 */
export const adminCategoriesRouter = Router();

const superOnly = authorize(Role.SUPER_ADMIN);

// FEATURE 2 - SPRINT 2: Category List & Detail (semua admin)
adminCategoriesRouter.get('/', validate({ query: listCategoriesQuerySchema }), categoriesController.listCategories);
adminCategoriesRouter.get('/:id', validate({ params: categoryIdParamSchema }), categoriesController.getCategory);

// FEATURE 2 - SPRINT 2: Create / Update / Delete Category (super admin)
adminCategoriesRouter.post('/', superOnly, validate({ body: createCategorySchema }), categoriesController.createCategory);
adminCategoriesRouter.patch(
  '/:id',
  superOnly,
  validate({ params: categoryIdParamSchema, body: updateCategorySchema }),
  categoriesController.updateCategory,
);
adminCategoriesRouter.delete(
  '/:id',
  superOnly,
  validate({ params: categoryIdParamSchema }),
  categoriesController.deleteCategory,
);

// Publik (tanpa login): dipasang di /api/categories, dipakai filter kategori di katalog produk.
export const categoriesRouter = Router();

// FEATURE 1 - SPRINT 2: Category List publik
categoriesRouter.get('/', categoriesController.listPublicCategories);

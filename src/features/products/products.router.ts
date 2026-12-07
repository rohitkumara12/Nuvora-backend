import { Router } from 'express';
import { Role } from '@prisma/client';
import { authorize } from '../../middlewares/authorize';
import { uploadImages } from '../../middlewares/upload';
import { validate } from '../../middlewares/validate';
import {
  ProductsController,
  adminCreateProduct,
  adminDeleteProduct,
  adminGetProductDetail,
  adminListProducts,
  adminUpdateProduct,
  adminDeleteProductImage,
  adminListProductImages,
  adminSetPrimaryProductImage,
  adminUploadProductImages,
} from './products.controller';
import {
  PRODUCT_IMAGES_MAX,
  adminListProductsQuerySchema,
  createProductSchema,
  listProductsQuerySchema,
  productDetailQuerySchema,
  productIdParamSchema,
  productImageParamSchema,
  productParamSchema,
  updateProductSchema,
} from './products.schema';

// Publik (tanpa login): dipakai halaman detail produk.
export const productsRouter = Router();

// FEATURE 1 - SPRINT 2: Product List (+ stok di toko terpilih, default toko utama)
productsRouter.get('/', validate({ query: listProductsQuerySchema }), ProductsController.listProducts);

// FEATURE 1 - SPRINT 2: Product Detail (+ stok di toko terpilih, default toko utama)
productsRouter.get(
  '/:slug',
  validate({ params: productParamSchema, query: productDetailQuerySchema }),
  ProductsController.getProductDetail,
);

// FEATURE 1 - SPRINT 2: Stok produk di semua toko aktif
productsRouter.get(
  '/:slug/stocks',
  validate({ params: productParamSchema }),
  ProductsController.getProductStocks,
);

// ==================== ADMIN ====================
// Dipasang di bawah /api/admin/products (sudah melewati authenticate + authorize admin).
// Super admin melihat stok semua toko; store admin hanya tokonya sendiri.
export const adminProductsRouter = Router();

// FEATURE 1 - SPRINT 2: Admin Product List
adminProductsRouter.get('/', validate({ query: adminListProductsQuerySchema }), adminListProducts);

// FEATURE 1 - SPRINT 2: Admin Product Detail + stok per toko
adminProductsRouter.get('/:slug', validate({ params: productParamSchema }), adminGetProductDetail);

// FEATURE 1 - SPRINT 2: Create / Update / Delete Product (super admin)
// Create & update memakai multipart/form-data: field teks + file `images` (jpg/jpeg/png/gif, maks 1MB/file).
// Update juga menerima JSON biasa jika tidak ada gambar baru.
const superOnly = authorize(Role.SUPER_ADMIN);
const productImages = uploadImages('images', PRODUCT_IMAGES_MAX);

adminProductsRouter.post('/', superOnly, productImages, validate({ body: createProductSchema }), adminCreateProduct);
adminProductsRouter.patch(
  '/:id',
  superOnly,
  validate({ params: productIdParamSchema }),
  productImages,
  validate({ body: updateProductSchema }),
  adminUpdateProduct,
);
adminProductsRouter.delete('/:id', superOnly, validate({ params: productIdParamSchema }), adminDeleteProduct);

// FEATURE 1 - SPRINT 2: Kelola foto produk (super admin)
// Respons berisi daftar foto terbaru (urut sortOrder; index 0 = foto utama).
adminProductsRouter.get('/:id/images', superOnly, validate({ params: productIdParamSchema }), adminListProductImages);
adminProductsRouter.post(
  '/:id/images',
  superOnly,
  validate({ params: productIdParamSchema }),
  productImages,
  adminUploadProductImages,
);
adminProductsRouter.delete(
  '/:id/images/:imageId',
  superOnly,
  validate({ params: productImageParamSchema }),
  adminDeleteProductImage,
);
adminProductsRouter.patch(
  '/:id/images/:imageId/primary',
  superOnly,
  validate({ params: productImageParamSchema }),
  adminSetPrimaryProductImage,
);

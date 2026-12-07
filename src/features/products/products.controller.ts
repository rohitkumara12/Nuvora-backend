import type { Request, Response } from 'express';
import { ProductsService } from './products.service';
import * as adminProducts from './products.admin.service';
import * as productImages from './products.images.service';
import type {
  AdminListProductsQuery,
  CreateProductInput,
  ListProductsQuery,
  ProductDetailQuery,
  ProductIdParam,
  ProductImageParam,
  ProductParam,
  UpdateProductInput,
} from './products.schema';

export class ProductsController {
  // FEATURE 1 - SPRINT 2: Product List (search, kategori, harga, stok, urutan, pagination)
  static async listProducts(req: Request, res: Response) {
    const data = await ProductsService.listProducts(req.query as unknown as ListProductsQuery);

    res.status(200).json({
      success: true,
      message: 'Products retrieved successfully',
      data,
    });
  }

  // ============================================================

  // FEATURE 1 - SPRINT 2: Product Detail
  static async getProductDetail(req: Request, res: Response) {
    const { slug } = req.params as ProductParam;
    const { storeId } = req.query as ProductDetailQuery;

    const product = await ProductsService.getProductDetail(slug, storeId);

    res.status(200).json({
      success: true,
      message: 'Product detail retrieved successfully',
      data: product,
    });
  }

  // ============================================================

  // FEATURE 1 - SPRINT 2: Product Stock per Store
  static async getProductStocks(req: Request, res: Response) {
    const { slug } = req.params as ProductParam;

    const stocks = await ProductsService.getProductStocks(slug);

    res.status(200).json({
      success: true,
      message: 'Product stocks retrieved successfully',
      data: stocks,
    });
  }
}

// ==================== ADMIN ====================
// Query & params sudah divalidasi oleh middleware `validate` di router.

// FEATURE 1 - SPRINT 2: Admin Product List
export async function adminListProducts(req: Request, res: Response) {
  const result = await adminProducts.listProducts(req.user!, req.query as unknown as AdminListProductsQuery);
  res.json(result);
}

// FEATURE 1 - SPRINT 2: Admin Product Detail
export async function adminGetProductDetail(req: Request, res: Response) {
  const { slug } = req.params as ProductParam;
  const data = await adminProducts.getProductDetail(req.user!, slug);
  res.json({ data });
}

// Body (multipart/form-data) sudah divalidasi oleh `validate`; gambar ada di `req.files` (field `images`).
const uploadedFiles = (req: Request) => (Array.isArray(req.files) ? req.files : []);

// FEATURE 1 - SPRINT 2: Create Product (super admin)
export async function adminCreateProduct(req: Request, res: Response) {
  const data = await adminProducts.createProduct(req.user!, req.body as CreateProductInput, uploadedFiles(req));
  res.status(201).json({ message: `Produk "${data.name}" berhasil dibuat`, data });
}

// FEATURE 1 - SPRINT 2: Update Product (super admin)
export async function adminUpdateProduct(req: Request, res: Response) {
  const { id } = req.params as ProductIdParam;
  const data = await adminProducts.updateProduct(req.user!, id, req.body as UpdateProductInput, uploadedFiles(req));
  res.json({ message: `Produk "${data.name}" berhasil diperbarui`, data });
}

// FEATURE 1 - SPRINT 2: Delete Product (super admin)
export async function adminDeleteProduct(req: Request, res: Response) {
  const { id } = req.params as ProductIdParam;
  const data = await adminProducts.deleteProduct(id);
  res.json({ message: `Produk "${data.name}" berhasil dihapus`, data });
}

// ==================== FOTO PRODUK (super admin) ====================

// FEATURE 1 - SPRINT 2: Daftar foto produk
export async function adminListProductImages(req: Request, res: Response) {
  const { id } = req.params as ProductIdParam;
  const data = await productImages.listImages(id);
  res.json({ data });
}

// FEATURE 1 - SPRINT 2: Upload foto produk
export async function adminUploadProductImages(req: Request, res: Response) {
  const { id } = req.params as ProductIdParam;
  const files = uploadedFiles(req);
  const data = await productImages.uploadImages(id, files);
  res.status(201).json({ message: `${files.length} foto berhasil ditambahkan`, data });
}

// FEATURE 1 - SPRINT 2: Hapus foto produk
export async function adminDeleteProductImage(req: Request, res: Response) {
  const { id, imageId } = req.params as unknown as ProductImageParam;
  const data = await productImages.deleteImageFromProduct(id, imageId);
  res.json({ message: 'Foto berhasil dihapus', data });
}

// FEATURE 1 - SPRINT 2: Set foto utama
export async function adminSetPrimaryProductImage(req: Request, res: Response) {
  const { id, imageId } = req.params as unknown as ProductImageParam;
  const data = await productImages.setPrimaryImage(id, imageId);
  res.json({ message: 'Foto utama berhasil diubah', data });
}

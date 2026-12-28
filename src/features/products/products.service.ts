import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { buildMeta, toPrismaPage } from '../../utils/pagination';
import { getActiveProductDiscounts } from '../discounts/discounts.checkout.service';
import { toProductDiscountSummary } from '../discounts/discount-engine';
import type { ListProductsQuery } from './products.schema';

const productDetailSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  price: true,
  weightGram: true,
  category: { select: { id: true, name: true, slug: true } },
  images: {
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: { id: true, url: true, sortOrder: true },
  },
} satisfies Prisma.ProductSelect;

const storeSummarySelect = {
  id: true,
  name: true,
  isMain: true,
} satisfies Prisma.StoreSelect;

const productListSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  price: true,
  weightGram: true,
  category: { select: { id: true, name: true, slug: true } },
  images: {
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    take: 1,
    select: { url: true },
  },
} satisfies Prisma.ProductSelect;

// id sebagai urutan terakhir supaya pagination stabil.
const PRODUCT_ORDER_BY: Record<ListProductsQuery['sort'], Prisma.ProductOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  name_asc: [{ name: 'asc' }, { id: 'asc' }],
  name_desc: [{ name: 'desc' }, { id: 'desc' }],
  price_asc: [{ price: 'asc' }, { id: 'asc' }],
  price_desc: [{ price: 'desc' }, { id: 'desc' }],
};

const activeStoreWhere = { isActive: true, deletedAt: null } satisfies Prisma.StoreWhereInput;

export class ProductsService {
  // FEATURE 1 - SPRINT 2: Find Product by slug / id
  private static async findActiveProduct(slugOrId: string) {
    const isUuid = z.uuid().safeParse(slugOrId).success;

    const product = await prisma.product.findFirst({
      where: {
        ...(isUuid ? { id: slugOrId } : { slug: slugOrId }),
        isActive: true,
        deletedAt: null,
      },
      select: productDetailSelect,
    });

    if (!product) {
      throw AppError.notFound('Produk tidak ditemukan');
    }

    return product;
  }

  // FEATURE 1 - SPRINT 2: Resolve Store (dipilih user atau toko utama)
  private static async findStore(storeId?: string) {
    const store = await prisma.store.findFirst({
      where: storeId ? { id: storeId, ...activeStoreWhere } : { isMain: true, ...activeStoreWhere },
      select: storeSummarySelect,
    });

    if (!store) {
      throw AppError.notFound(storeId ? 'Toko tidak ditemukan' : 'Toko utama tidak ditemukan');
    }

    return store;
  }

  // FEATURE 1 - SPRINT 2: Product List (publik) + stok di toko terpilih
  /**
   * Hanya produk aktif yang belum dihapus. Stok dihitung di toko terpilih (default toko utama);
   * produk tanpa baris stok di toko itu dianggap stok 0.
   */
  static async listProducts(params: ListProductsQuery) {
    const store = await this.findStore(params.storeId);

    const where: Prisma.ProductWhereInput = {
      isActive: true,
      deletedAt: null,
      category: { deletedAt: null, ...(params.category && { slug: params.category }) },
      ...(params.search && { name: { contains: params.search, mode: 'insensitive' } }),
      ...((params.minPrice !== undefined || params.maxPrice !== undefined) && {
        price: { gte: params.minPrice, lte: params.maxPrice },
      }),
      ...(params.inStock && { stocks: { some: { storeId: store.id, quantity: { gt: 0 } } } }),
    };

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        select: productListSelect,
        orderBy: PRODUCT_ORDER_BY[params.sort],
        ...toPrismaPage(params),
      }),
      prisma.product.count({ where }),
    ]);

    const productIds = products.map((p) => p.id);
    const [stocks, discounts] = await Promise.all([
      prisma.stock.findMany({
        where: { storeId: store.id, productId: { in: productIds } },
        select: { productId: true, quantity: true },
      }),
      // FEATURE 2 - SPRINT 4: diskon produk aktif di toko terpilih
      getActiveProductDiscounts(store.id, productIds),
    ]);
    const quantityByProduct = new Map(stocks.map((s) => [s.productId, s.quantity]));

    const items = products.map(({ images, ...product }) => {
      const quantity = quantityByProduct.get(product.id) ?? 0;
      return {
        ...product,
        imageUrl: images[0]?.url ?? null,
        stock: quantity,
        isAvailable: quantity > 0,
        discount: toProductDiscountSummary(product.price, discounts.get(product.id)),
      };
    });

    return { store, items, meta: buildMeta(params, total) };
  }

  // FEATURE 1 - SPRINT 2: Product Detail + stok di toko terpilih
  static async getProductDetail(slugOrId: string, storeId?: string) {
    const [product, store] = await Promise.all([
      this.findActiveProduct(slugOrId),
      this.findStore(storeId),
    ]);

    const [stock, discounts] = await Promise.all([
      prisma.stock.findUnique({
        where: { storeId_productId: { storeId: store.id, productId: product.id } },
        select: { quantity: true },
      }),
      // FEATURE 2 - SPRINT 4: diskon produk aktif di toko terpilih
      getActiveProductDiscounts(store.id, [product.id]),
    ]);

    // Produk yang belum punya baris stok di toko ini dianggap stok 0.
    const quantity = stock?.quantity ?? 0;

    return {
      ...product,
      store,
      stock: quantity,
      isAvailable: quantity > 0,
      discount: toProductDiscountSummary(product.price, discounts.get(product.id)),
    };
  }

  // FEATURE 1 - SPRINT 2: Stok produk di semua toko aktif
  static async getProductStocks(slugOrId: string) {
    const product = await this.findActiveProduct(slugOrId);

    const [stores, stocks] = await Promise.all([
      prisma.store.findMany({
        where: activeStoreWhere,
        select: storeSummarySelect,
        orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
      }),
      prisma.stock.findMany({
        where: { productId: product.id, store: activeStoreWhere },
        select: { storeId: true, quantity: true },
      }),
    ]);

    const quantityByStore = new Map(stocks.map((s) => [s.storeId, s.quantity]));

    const items = stores.map((store) => {
      const quantity = quantityByStore.get(store.id) ?? 0;
      return { store, stock: quantity, isAvailable: quantity > 0 };
    });

    return {
      product: { id: product.id, name: product.name, slug: product.slug },
      totalStock: items.reduce((sum, item) => sum + item.stock, 0),
      stores: items,
    };
  }
}

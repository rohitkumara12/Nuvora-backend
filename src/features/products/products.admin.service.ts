import { Prisma, type Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import { deleteImage, saveImage } from '../../lib/storage';
import { slugify } from '../../utils/slug';
import { storeScope } from '../admin/admin.service';
import { PRODUCT_IMAGES_MAX } from './products.schema';
import type { AdminListProductsQuery, CreateProductInput, UpdateProductInput } from './products.schema';

type Actor = { role: Role; storeId: string | null };

const RECENT_JOURNAL_LIMIT = 10;

/** Toko yang boleh dilihat: super admin semua toko, store admin hanya tokonya. */
function storeWhere(actor: Actor): Prisma.StoreWhereInput {
  const { storeId } = storeScope(actor);
  return { deletedAt: null, ...(storeId && { id: storeId }) };
}

// FEATURE 1 - SPRINT 2: Admin Product List (+ total stok di toko yang boleh dilihat)
export async function listProducts(actor: Actor, params: AdminListProductsQuery) {
  const where: Prisma.ProductWhereInput = {
    deletedAt: null,
    ...(params.status && { isActive: params.status === 'active' }),
    ...(params.search && {
      OR: [
        { name: { contains: params.search, mode: 'insensitive' } },
        { category: { name: { contains: params.search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        weightGram: true,
        isActive: true,
        category: { select: { id: true, name: true } },
        images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1, select: { url: true } },
      },
      orderBy: { name: 'asc' },
      ...toPrismaPage(params),
    }),
    prisma.product.count({ where }),
  ]);

  const stockSums = await prisma.stock.groupBy({
    by: ['productId'],
    where: { productId: { in: products.map((p) => p.id) }, store: storeWhere(actor) },
    _sum: { quantity: true },
  });
  const stockByProduct = new Map(stockSums.map((s) => [s.productId, s._sum.quantity ?? 0]));

  const items = products.map(({ images, ...product }) => ({
    ...product,
    imageUrl: images[0]?.url ?? null,
    stock: stockByProduct.get(product.id) ?? 0,
  }));

  return paginated(items, params, total);
}

// FEATURE 1 - SPRINT 2: Admin Product Detail + stok per toko + riwayat stok terakhir
export async function getProductDetail(actor: Actor, slugOrId: string) {
  const isUuid = z.uuid().safeParse(slugOrId).success;

  const product = await prisma.product.findFirst({
    where: { ...(isUuid ? { id: slugOrId } : { slug: slugOrId }), deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      price: true,
      weightGram: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      category: { select: { id: true, name: true, slug: true } },
      images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, url: true, sortOrder: true } },
    },
  });
  if (!product) throw AppError.notFound('Produk tidak ditemukan');

  const scopedStores = storeWhere(actor);

  const [stores, stocks, recentJournals] = await Promise.all([
    prisma.store.findMany({
      where: scopedStores,
      select: { id: true, name: true, isMain: true, isActive: true, city: { select: { name: true } } },
      orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
    }),
    prisma.stock.findMany({
      where: { productId: product.id, store: scopedStores },
      select: { storeId: true, quantity: true, updatedAt: true },
    }),
    prisma.stockJournal.findMany({
      where: { stock: { productId: product.id, store: scopedStores } },
      select: {
        id: true,
        type: true,
        reason: true,
        quantity: true,
        quantityBefore: true,
        quantityAfter: true,
        note: true,
        createdAt: true,
        stock: { select: { store: { select: { id: true, name: true } } } },
        createdBy: { select: { name: true, email: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: RECENT_JOURNAL_LIMIT,
    }),
  ]);

  const stockByStore = new Map(stocks.map((s) => [s.storeId, s]));

  const storeStocks = stores.map(({ city, ...store }) => {
    const stock = stockByStore.get(store.id);
    return {
      store: { ...store, cityName: city.name },
      stock: stock?.quantity ?? 0,
      updatedAt: stock?.updatedAt ?? null,
    };
  });

  return {
    ...product,
    totalStock: storeStocks.reduce((sum, s) => sum + s.stock, 0),
    stocks: storeStocks,
    recentJournals: recentJournals.map(({ stock, createdBy, ...journal }) => ({
      ...journal,
      store: stock.store,
      createdBy: createdBy ? (createdBy.name ?? createdBy.email) : null,
    })),
  };
}

// ==================== CREATE / UPDATE / DELETE (super admin) ====================

const DUPLICATE_MESSAGE = 'Nama produk sudah digunakan';
const duplicateError = () => AppError.conflict(DUPLICATE_MESSAGE, { name: [DUPLICATE_MESSAGE] });

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Nama unik tanpa membedakan huruf besar/kecil, dan slug-nya juga unik. */
async function assertNameAvailable(name: string, slug: string, exceptId?: string) {
  const existing = await prisma.product.findFirst({
    where: {
      deletedAt: null,
      OR: [{ name: { equals: name, mode: 'insensitive' } }, { slug }],
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (existing) throw duplicateError();
}

async function assertCategoryExists(categoryId: number) {
  const category = await prisma.category.findFirst({ where: { id: categoryId, deletedAt: null }, select: { id: true } });
  if (!category) {
    throw AppError.badRequest('Kategori tidak ditemukan', { categoryId: ['Kategori tidak ditemukan'] });
  }
}

/** Simpan semua file; jika satu gagal, file yang sudah tersimpan dihapus lagi. */
export async function saveImages(files: Express.Multer.File[]) {
  const results = await Promise.allSettled(files.map((file) => saveImage(file, 'products')));
  const urls = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) {
    await Promise.all(urls.map(deleteImage));
    throw failed.reason;
  }
  return urls;
}

// FEATURE 1 - SPRINT 2: Create Product (super admin)
export async function createProduct(actor: Actor, input: CreateProductInput, files: Express.Multer.File[]) {
  if (files.length === 0) {
    throw AppError.badRequest('Minimal 1 gambar produk wajib diunggah', {
      images: ['Minimal 1 gambar produk wajib diunggah'],
    });
  }

  const slug = slugify(input.name);
  await Promise.all([assertNameAvailable(input.name, slug), assertCategoryExists(input.categoryId)]);

  const urls = await saveImages(files);

  let productId: string;
  try {
    const product = await prisma.product.create({
      data: {
        name: input.name,
        slug,
        description: input.description,
        price: input.price,
        weightGram: input.weightGram,
        isActive: input.isActive,
        categoryId: input.categoryId,
        images: { create: urls.map((url, sortOrder) => ({ url, sortOrder })) },
      },
      select: { id: true },
    });
    productId = product.id;
  } catch (error) {
    await Promise.all(urls.map(deleteImage)); // jangan tinggalkan file yatim
    if (isUniqueViolation(error)) throw duplicateError();
    throw error;
  }

  return getProductDetail(actor, productId);
}

// FEATURE 1 - SPRINT 2: Update Product (super admin)
/**
 * Semua field opsional. Gambar baru (field `images`) ditambahkan di belakang gambar lama;
 * gambar lama dihapus lewat `removeImageIds`. Total gambar harus tetap 1–PRODUCT_IMAGES_MAX.
 */
export async function updateProduct(
  actor: Actor,
  id: string,
  input: UpdateProductInput,
  files: Express.Multer.File[],
) {
  const { removeImageIds = [], ...fields } = input;
  const hasFieldChanges = Object.values(fields).some((v) => v !== undefined);
  if (!hasFieldChanges && removeImageIds.length === 0 && files.length === 0) {
    throw AppError.badRequest('Tidak ada data yang diubah');
  }

  const product = await prisma.product.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, images: { select: { id: true, url: true, sortOrder: true } } },
  });
  if (!product) throw AppError.notFound('Produk tidak ditemukan');

  const ownImageIds = new Set(product.images.map((img) => img.id));
  const unknownIds = removeImageIds.filter((imgId) => !ownImageIds.has(imgId));
  if (unknownIds.length > 0) {
    throw AppError.badRequest('Gambar yang akan dihapus tidak ditemukan pada produk ini', {
      removeImageIds: [`ID gambar tidak ditemukan: ${unknownIds.join(', ')}`],
    });
  }

  const remaining = product.images.length - removeImageIds.length + files.length;
  if (remaining < 1) {
    throw AppError.badRequest('Produk harus memiliki minimal 1 gambar', {
      images: ['Produk harus memiliki minimal 1 gambar'],
    });
  }
  if (remaining > PRODUCT_IMAGES_MAX) {
    throw AppError.badRequest(`Produk maksimal memiliki ${PRODUCT_IMAGES_MAX} gambar`, {
      images: [`Produk maksimal memiliki ${PRODUCT_IMAGES_MAX} gambar (saat ini akan menjadi ${remaining})`],
    });
  }

  const data: Prisma.ProductUpdateInput = {};
  if (fields.name !== undefined) {
    const slug = slugify(fields.name);
    await assertNameAvailable(fields.name, slug, id);
    data.name = fields.name;
    data.slug = slug;
  }
  if (fields.categoryId !== undefined) {
    await assertCategoryExists(fields.categoryId);
    data.category = { connect: { id: fields.categoryId } };
  }
  if (fields.description !== undefined) data.description = fields.description;
  if (fields.price !== undefined) data.price = fields.price;
  if (fields.weightGram !== undefined) data.weightGram = fields.weightGram;
  if (fields.isActive !== undefined) data.isActive = fields.isActive;

  const newUrls = await saveImages(files);
  const nextSortOrder = Math.max(-1, ...product.images.map((img) => img.sortOrder)) + 1;

  try {
    await prisma.$transaction([
      prisma.productImage.deleteMany({ where: { productId: id, id: { in: removeImageIds } } }),
      prisma.product.update({
        where: { id },
        data: {
          ...data,
          images: { create: newUrls.map((url, i) => ({ url, sortOrder: nextSortOrder + i })) },
        },
      }),
    ]);
  } catch (error) {
    await Promise.all(newUrls.map(deleteImage));
    if (isUniqueViolation(error)) throw duplicateError();
    throw error;
  }

  // File gambar lama baru dihapus setelah DB berhasil diubah.
  const removedUrls = product.images.filter((img) => removeImageIds.includes(img.id)).map((img) => img.url);
  await Promise.all(removedUrls.map(deleteImage));

  return getProductDetail(actor, id);
}

// FEATURE 1 - SPRINT 2: Delete Product (super admin)
/**
 * Soft delete: riwayat pesanan, stok, dan jurnal stok tetap menunjuk ke baris ini,
 * jadi gambar produk juga tidak dihapus. Produk dikeluarkan dari keranjang semua user.
 *
 * Kolom name & slug unik di database (termasuk baris yang sudah dihapus), jadi keduanya
 * diberi akhiran agar nama yang sama bisa dipakai lagi untuk produk baru.
 */
export async function deleteProduct(id: string) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true, slug: true },
    });
    if (!product) throw AppError.notFound('Produk tidak ditemukan');

    await tx.cartItem.deleteMany({ where: { productId: id } });
    await tx.product.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        isActive: false,
        name: `${product.name} [dihapus #${id.slice(-8)}]`,
        slug: `${product.slug}--deleted-${id}`,
      },
    });

    return { id, name: product.name };
  });
}

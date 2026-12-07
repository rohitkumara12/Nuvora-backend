import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import { slugify } from '../../utils/slug';
import type { CreateCategoryInput, ListCategoriesQuery, UpdateCategoryInput } from './categories.schema';

const activeProducts = { where: { deletedAt: null } } satisfies Prisma.Category$productsArgs;

const categorySelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { products: activeProducts } },
} satisfies Prisma.CategorySelect;

type CategoryRow = Prisma.CategoryGetPayload<{ select: typeof categorySelect }>;

/** Ganti `_count` dengan `productCount` yang lebih mudah dipakai frontend. */
function toCategory({ _count, ...category }: CategoryRow) {
  return { ...category, productCount: _count.products };
}

const DUPLICATE_MESSAGE = 'Nama kategori sudah digunakan';
const duplicateError = () => AppError.conflict(DUPLICATE_MESSAGE, { name: [DUPLICATE_MESSAGE] });

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Nama unik tanpa membedakan huruf besar/kecil ("sayur" = "Sayur"), dan slug-nya juga unik
 * ("Sayur & Buah" dan "Sayur dan Buah" sama-sama "sayur-dan-buah").
 */
async function assertNameAvailable(name: string, slug: string, exceptId?: number) {
  const existing = await prisma.category.findFirst({
    where: {
      deletedAt: null,
      OR: [{ name: { equals: name, mode: 'insensitive' } }, { slug }],
      ...(exceptId !== undefined && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (existing) throw duplicateError();
}

async function findCategoryOrThrow(id: number) {
  const category = await prisma.category.findFirst({ where: { id, deletedAt: null }, select: categorySelect });
  if (!category) throw AppError.notFound('Kategori tidak ditemukan');
  return category;
}

// FEATURE 2 - SPRINT 2: Category List (semua admin)
export async function listCategories(params: ListCategoriesQuery) {
  const where: Prisma.CategoryWhereInput = {
    deletedAt: null,
    ...(params.search && { name: { contains: params.search, mode: 'insensitive' } }),
  };

  const [items, total] = await Promise.all([
    prisma.category.findMany({
      where,
      select: categorySelect,
      // id sebagai urutan kedua supaya pagination stabil.
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      ...toPrismaPage(params),
    }),
    prisma.category.count({ where }),
  ]);

  return paginated(items.map(toCategory), params, total);
}

// FEATURE 2 - SPRINT 2: Category Detail (semua admin)
export async function getCategory(id: number) {
  return toCategory(await findCategoryOrThrow(id));
}

// FEATURE 2 - SPRINT 2: Create Category (super admin)
export async function createCategory(input: CreateCategoryInput) {
  const slug = slugify(input.name);
  await assertNameAvailable(input.name, slug);

  try {
    const category = await prisma.category.create({
      data: { name: input.name, slug, description: input.description ?? null },
      select: categorySelect,
    });
    return toCategory(category);
  } catch (error) {
    // Jaga-jaga jika dua request membuat nama yang sama bersamaan.
    if (isUniqueViolation(error)) throw duplicateError();
    throw error;
  }
}

// FEATURE 2 - SPRINT 2: Update Category (super admin)
export async function updateCategory(id: number, input: UpdateCategoryInput) {
  await findCategoryOrThrow(id);

  const data: Prisma.CategoryUpdateInput = {};
  if (input.name !== undefined) {
    const slug = slugify(input.name);
    await assertNameAvailable(input.name, slug, id);
    data.name = input.name;
    data.slug = slug;
  }
  if (input.description !== undefined) data.description = input.description;

  try {
    const category = await prisma.category.update({ where: { id }, data, select: categorySelect });
    return toCategory(category);
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateError();
    throw error;
  }
}

// FEATURE 2 - SPRINT 2: Delete Category (super admin)
/**
 * Soft delete. Ditolak jika kategori masih dipakai produk yang belum dihapus,
 * supaya tidak ada produk tanpa kategori.
 *
 * Kolom name & slug unik di database (termasuk baris yang sudah dihapus), jadi keduanya
 * diberi akhiran agar nama yang sama bisa dipakai lagi untuk kategori baru.
 * Riwayat pesanan tetap menunjuk ke baris ini.
 */
export async function deleteCategory(id: number) {
  return prisma.$transaction(async (tx) => {
    const category = await tx.category.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true, slug: true, _count: { select: { products: activeProducts } } },
    });
    if (!category) throw AppError.notFound('Kategori tidak ditemukan');

    const productCount = category._count.products;
    if (productCount > 0) {
      throw AppError.conflict(
        `Kategori "${category.name}" masih dipakai oleh ${productCount} produk. Pindahkan atau hapus produknya terlebih dahulu.`,
      );
    }

    await tx.category.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        name: `${category.name} [dihapus #${id}]`,
        slug: `${category.slug}--deleted-${id}`,
      },
    });

    return { id, name: category.name };
  });
}

// FEATURE 1 - SPRINT 2: Category List publik (untuk filter katalog)
/** Semua kategori + jumlah produk aktif yang bisa dibeli. Jumlahnya sedikit, jadi tanpa pagination. */
export async function listPublicCategories() {
  const categories = await prisma.category.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      imageUrl: true,
      _count: { select: { products: { where: { deletedAt: null, isActive: true } } } },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });

  return categories.map(({ _count, ...category }) => ({ ...category, productCount: _count.products }));
}

import { z } from 'zod';

export const MAX_LIMIT = 100;

/**
 * Query `?page=&limit=` yang dipakai semua endpoint list.
 * Gabungkan dengan filter lain lewat `.extend()`, mis. `paginationQuerySchema.extend({ search })`.
 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number({ error: 'page harus berupa angka' }).int().min(1, 'page minimal 1').default(1),
  limit: z.coerce
    .number({ error: 'limit harus berupa angka' })
    .int()
    .min(1, 'limit minimal 1')
    .max(MAX_LIMIT, `limit maksimal ${MAX_LIMIT}`)
    .default(10),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/** Ubah page & limit menjadi `skip` & `take` untuk Prisma. */
export function toPrismaPage({ page, limit }: PaginationQuery) {
  return { skip: (page - 1) * limit, take: limit };
}

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
};

export function buildMeta({ page, limit }: PaginationQuery, total: number): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 };
}

/** Bentuk respons list yang seragam: `{ items, meta }`. */
export function paginated<T>(items: T[], query: PaginationQuery, total: number) {
  return { items, meta: buildMeta(query, total) };
}

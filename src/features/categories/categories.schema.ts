import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { slugify } from '../../utils/slug';

export const CATEGORY_NAME_MIN = 2;
export const CATEGORY_NAME_MAX = 50;
export const CATEGORY_DESCRIPTION_MAX = 255;

/**
 * Nama kategori:
 * - spasi di awal/akhir dibuang, spasi ganda dirapikan ("Sayur   Buah" → "Sayur Buah")
 * - 2–50 karakter
 * - hanya huruf, angka, spasi, dan tanda baca umum: & - ' ( ) , . /
 * - harus diawali huruf/angka dan mengandung minimal satu huruf (bukan "123")
 * - harus bisa dibuat slug (mis. nama huruf non-latin saja ditolak)
 * Keunikan (tanpa membedakan huruf besar/kecil) dicek di service.
 */
const name = z
  .string({ error: 'Nama kategori wajib diisi' })
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Nama kategori wajib diisi', abort: true })
      .min(CATEGORY_NAME_MIN, { error: `Nama kategori minimal ${CATEGORY_NAME_MIN} karakter`, abort: true })
      .max(CATEGORY_NAME_MAX, { error: `Nama kategori maksimal ${CATEGORY_NAME_MAX} karakter`, abort: true })
      .regex(/^[\p{L}\p{N}]/u, 'Nama kategori harus diawali huruf atau angka')
      .regex(
        /^[\p{L}\p{N} &'(),./-]+$/u,
        "Nama kategori hanya boleh berisi huruf, angka, spasi, dan tanda & - ' ( ) , . /",
      )
      .regex(/\p{L}/u, 'Nama kategori harus mengandung huruf')
      .refine((v) => slugify(v).length > 0, 'Nama kategori harus mengandung huruf latin'),
  );

const description = z
  .string({ error: 'Deskripsi harus berupa teks' })
  .trim()
  .max(CATEGORY_DESCRIPTION_MAX, `Deskripsi maksimal ${CATEGORY_DESCRIPTION_MAX} karakter`)
  .nullable()
  .optional()
  // "" dianggap tidak ada deskripsi.
  .transform((v) => (v === '' ? null : v));

export const createCategorySchema = z.object({ name, description });

export const updateCategorySchema = z
  .object({ name: name.optional(), description })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'Tidak ada data yang diubah',
  });

export const categoryIdParamSchema = z.object({
  id: z.coerce.number({ error: 'ID kategori tidak valid' }).int('ID kategori tidak valid').positive('ID kategori tidak valid'),
});

export const listCategoriesQuerySchema = paginationQuerySchema.extend({
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    // "?search=" (kosong) dianggap tidak mencari.
    .transform((v) => v || undefined),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CategoryIdParam = z.infer<typeof categoryIdParamSchema>;
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

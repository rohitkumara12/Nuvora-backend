import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { slugify } from '../../utils/slug';

// FEATURE 1 - SPRINT 2: Product Detail
// Produk bisa dicari pakai slug (untuk URL yang rapi) atau UUID.
export const productParamSchema = z.object({
  slug: z.string().trim().min(1, 'Produk wajib diisi').max(200, 'Slug produk terlalu panjang'),
});

export const productDetailQuerySchema = z.object({
  // Toko yang dipilih user (dari /stores/nearest). Kosong → toko utama.
  storeId: z
    .uuid('ID toko tidak valid')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

// FEATURE 1 - SPRINT 2: Product List (publik)
export const PRODUCT_SORTS = ['newest', 'name_asc', 'name_desc', 'price_asc', 'price_desc'] as const;

/** Angka opsional dari query string. "" dianggap tidak diisi. */
const optionalQueryInt = (label: string) =>
  z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce
      .number({ error: `${label} harus berupa angka` })
      .int(`${label} harus bilangan bulat`)
      .min(0, `${label} minimal 0`)
      .optional(),
  );

const emptyToUndefined = (v: string | undefined) => v || undefined;

export const listProductsQuerySchema = paginationQuerySchema
  .extend({
    // Toko yang dipilih user (dari /stores/nearest). Kosong → toko utama.
    storeId: z
      .uuid('ID toko tidak valid')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    search: z.string().trim().max(100, 'Pencarian maksimal 100 karakter').optional().transform(emptyToUndefined),
    // Slug kategori, mis. "sayur-segar".
    category: z.string().trim().max(100, 'Kategori tidak valid').optional().transform(emptyToUndefined),
    minPrice: optionalQueryInt('Harga minimum'),
    maxPrice: optionalQueryInt('Harga maksimum'),
    // "true" → hanya produk yang stoknya ada di toko terpilih.
    inStock: z
      .enum(['true', 'false', ''], { error: 'inStock harus true atau false' })
      .optional()
      .transform((v) => v === 'true'),
    sort: z.enum(PRODUCT_SORTS, { error: `Urutan harus salah satu dari: ${PRODUCT_SORTS.join(', ')}` }).default('newest'),
  })
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, {
    message: 'Harga minimum tidak boleh lebih besar dari harga maksimum',
    path: ['minPrice'],
  });

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

export type ProductParam = z.infer<typeof productParamSchema>;
export type ProductDetailQuery = z.infer<typeof productDetailQuerySchema>;

// ==================== ADMIN ====================

// FEATURE 1 - SPRINT 2: Admin Product List
export const adminListProductsQuerySchema = paginationQuerySchema.extend({
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    // "?search=" (kosong) dianggap tidak mencari.
    .transform((v) => v || undefined),
  status: z.enum(['active', 'inactive'], { error: 'Status tidak valid' }).optional(),
});

export type AdminListProductsQuery = z.infer<typeof adminListProductsQuerySchema>;

// FEATURE 1 - SPRINT 2: Create / Update / Delete Product (super admin)
// Body dikirim sebagai multipart/form-data (ada file gambar), jadi semua field
// datang sebagai string: angka di-coerce, boolean dibaca dari "true"/"false".

export const PRODUCT_NAME_MIN = 3;
export const PRODUCT_NAME_MAX = 100;
export const PRODUCT_DESCRIPTION_MIN = 10;
export const PRODUCT_DESCRIPTION_MAX = 2000;
export const PRODUCT_PRICE_MAX = 100_000_000;
export const PRODUCT_WEIGHT_MAX = 100_000; // gram (100 kg)
export const PRODUCT_IMAGES_MAX = 5;

/**
 * Nama produk:
 * - spasi di awal/akhir dibuang, spasi ganda dirapikan
 * - 3–100 karakter, diawali huruf/angka, mengandung minimal satu huruf
 * - hanya huruf, angka, spasi, dan tanda baca umum: & - ' ( ) , . / % +
 * - harus bisa dibuat slug
 * Keunikan (tanpa membedakan huruf besar/kecil) dicek di service.
 */
const productName = z
  .string({ error: 'Nama produk wajib diisi' })
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Nama produk wajib diisi', abort: true })
      .min(PRODUCT_NAME_MIN, { error: `Nama produk minimal ${PRODUCT_NAME_MIN} karakter`, abort: true })
      .max(PRODUCT_NAME_MAX, { error: `Nama produk maksimal ${PRODUCT_NAME_MAX} karakter`, abort: true })
      .regex(/^[\p{L}\p{N}]/u, 'Nama produk harus diawali huruf atau angka')
      .regex(
        /^[\p{L}\p{N} &'(),./%+-]+$/u,
        "Nama produk hanya boleh berisi huruf, angka, spasi, dan tanda & - ' ( ) , . / % +",
      )
      .regex(/\p{L}/u, 'Nama produk harus mengandung huruf')
      .refine((v) => slugify(v).length > 0, 'Nama produk harus mengandung huruf latin'),
  );

const productDescription = z
  .string({ error: 'Deskripsi produk wajib diisi' })
  .trim()
  .min(1, { error: 'Deskripsi produk wajib diisi', abort: true })
  .min(PRODUCT_DESCRIPTION_MIN, `Deskripsi produk minimal ${PRODUCT_DESCRIPTION_MIN} karakter`)
  .max(PRODUCT_DESCRIPTION_MAX, `Deskripsi produk maksimal ${PRODUCT_DESCRIPTION_MAX} karakter`);

/** Angka bulat dari form-data. "" dianggap tidak diisi (bukan 0). */
const intField = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce
      .number({ error: `${label} wajib diisi` })
      .int(`${label} harus bilangan bulat`)
      .min(min, `${label} minimal ${min.toLocaleString('id-ID')}`)
      .max(max, `${label} maksimal ${max.toLocaleString('id-ID')}`),
  );

const price = intField('Harga', 1, PRODUCT_PRICE_MAX);
const weightGram = intField('Berat', 1, PRODUCT_WEIGHT_MAX);
const categoryId = intField('Kategori', 1, 2_147_483_647);

const booleanField = z
  .union([z.boolean(), z.enum(['true', 'false'])], { error: 'Status aktif harus true atau false' })
  .transform((v) => v === true || v === 'true');

/**
 * ID gambar yang dihapus saat update. Bisa dikirim sebagai field berulang
 * (`removeImageIds=1&removeImageIds=2`), "1,2", atau array JSON.
 */
const removeImageIds = z.preprocess(
  (v) => {
    if (v === undefined || v === '') return undefined;
    const list = Array.isArray(v) ? v : String(v).split(',');
    return list.map((s) => (typeof s === 'string' ? s.trim() : s)).filter((s) => s !== '');
  },
  z
    .array(z.coerce.number().int().positive(), { error: 'ID gambar tidak valid' })
    .max(PRODUCT_IMAGES_MAX, 'ID gambar terlalu banyak')
    .transform((ids) => [...new Set(ids)])
    .optional(),
);

export const createProductSchema = z.object({
  name: productName,
  description: productDescription,
  price,
  weightGram,
  categoryId,
  isActive: booleanField.optional().default(true),
});

export const updateProductSchema = z.object({
  name: productName.optional(),
  description: productDescription.optional(),
  price: price.optional(),
  weightGram: weightGram.optional(),
  categoryId: categoryId.optional(),
  isActive: booleanField.optional(),
  removeImageIds,
});

export const productIdParamSchema = z.object({
  id: z.uuid('ID produk tidak valid'),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ProductIdParam = z.infer<typeof productIdParamSchema>;

// FEATURE 1 - SPRINT 2: Kelola foto produk
export const productImageParamSchema = productIdParamSchema.extend({
  imageId: z.coerce
    .number({ error: 'ID foto tidak valid' })
    .int('ID foto tidak valid')
    .positive('ID foto tidak valid'),
});

export type ProductImageParam = z.infer<typeof productImageParamSchema>;

import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

// FEATURE 1 - SPRINT 1: Nearest Store
export const nearestStoreQuerySchema = z.object({
  latitude: z.coerce
    .number({ error: 'Latitude wajib diisi dan berupa angka' })
    .min(-90, 'Latitude harus di antara -90 dan 90')
    .max(90, 'Latitude harus di antara -90 dan 90'),
  longitude: z.coerce
    .number({ error: 'Longitude wajib diisi dan berupa angka' })
    .min(-180, 'Longitude harus di antara -180 dan 180')
    .max(180, 'Longitude harus di antara -180 dan 180'),
});

export type NearestStoreQuery = z.infer<typeof nearestStoreQuerySchema>;

// ==================== ADMIN (super admin) ====================

export const STORE_NAME_MIN = 3;
export const STORE_NAME_MAX = 100;
export const STORE_ADDRESS_MIN = 10;
export const STORE_ADDRESS_MAX = 255;
export const STORE_MAX_DISTANCE_KM = 100;

/** Nama toko: spasi dirapikan, 3–100 karakter. Keunikan (tanpa membedakan huruf besar/kecil) dicek di service. */
const storeName = z
  .string({ error: 'Nama toko wajib diisi' })
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Nama toko wajib diisi', abort: true })
      .min(STORE_NAME_MIN, { error: `Nama toko minimal ${STORE_NAME_MIN} karakter`, abort: true })
      .max(STORE_NAME_MAX, `Nama toko maksimal ${STORE_NAME_MAX} karakter`),
  );

const addressLine = z
  .string({ error: 'Alamat wajib diisi' })
  .trim()
  .min(STORE_ADDRESS_MIN, `Alamat minimal ${STORE_ADDRESS_MIN} karakter`)
  .max(STORE_ADDRESS_MAX, `Alamat maksimal ${STORE_ADDRESS_MAX} karakter`);

const cityId = z.number({ error: 'Kota wajib dipilih' }).int('Kota tidak valid').positive('Kota tidak valid');

const coordinate = (label: string, limit: number) =>
  z
    .number({ error: `${label} wajib diisi` })
    .min(-limit, `${label} harus di antara -${limit} dan ${limit}`)
    .max(limit, `${label} harus di antara -${limit} dan ${limit}`);

const maxDistanceKm = z
  .number({ error: 'Radius layanan wajib diisi' })
  .int('Radius layanan harus bilangan bulat')
  .min(1, 'Radius layanan minimal 1 km')
  .max(STORE_MAX_DISTANCE_KM, `Radius layanan maksimal ${STORE_MAX_DISTANCE_KM} km`);

const flag = (label: string) => z.boolean({ error: `${label} harus true atau false` });

// Body JSON: angka sudah berupa number, jadi tanpa z.coerce.
export const createStoreSchema = z
  .object({
    name: storeName,
    addressLine,
    cityId,
    latitude: coordinate('Latitude', 90),
    longitude: coordinate('Longitude', 180),
    maxDistanceKm,
    isActive: flag('Status aktif').default(true),
    isMain: flag('Toko utama').default(false),
  })
  .refine((v) => !v.isMain || v.isActive, { message: 'Toko utama harus aktif', path: ['isActive'] });

export const updateStoreSchema = z
  .object({
    name: storeName.optional(),
    addressLine: addressLine.optional(),
    cityId: cityId.optional(),
    latitude: coordinate('Latitude', 90).optional(),
    longitude: coordinate('Longitude', 180).optional(),
    maxDistanceKm: maxDistanceKm.optional(),
    isActive: flag('Status aktif').optional(),
    isMain: flag('Toko utama').optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Tidak ada data yang diubah' })
  .refine((v) => !(v.isMain === true && v.isActive === false), {
    message: 'Toko utama harus aktif',
    path: ['isActive'],
  });

export const storeIdParamSchema = z.object({ id: z.uuid('ID toko tidak valid') });

/** GET /admin/stores?page=&limit=&search=&status= — search: nama toko atau nama kota. */
export const adminListStoresQuerySchema = paginationQuerySchema.extend({
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    // "?search=" (kosong) dianggap tidak mencari.
    .transform((v) => v || undefined),
  // Form GET mengirim "?status=" kosong untuk "Semua status".
  status: z
    .enum(['active', 'inactive'], { error: 'Status harus active atau inactive' })
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
export type StoreIdParam = z.infer<typeof storeIdParamSchema>;
export type AdminListStoresQuery = z.infer<typeof adminListStoresQuerySchema>;

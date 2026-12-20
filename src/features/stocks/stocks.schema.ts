import { JournalReason, JournalType } from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

// FEATURE 2 - SPRINT 3: Inventori admin

/** Stok ≤ angka ini dianggap menipis. Sama dengan LOW_STOCK_THRESHOLD di frontend (types/product.ts). */
export const LOW_STOCK_THRESHOLD = 10;
/** Batas satu kali penyesuaian manual, supaya salah ketik angka besar tertahan. */
export const STOCK_ADJUST_MAX = 100_000;
export const STOCK_NOTE_MAX = 255;

/** Alasan yang boleh dipilih admin secara manual. ORDER*, MUTATION*, dan INITIAL dibuat oleh sistem. */
export const MANUAL_REASONS_BY_TYPE: Record<JournalType, readonly JournalReason[]> = {
  [JournalType.IN]: [JournalReason.RESTOCK, JournalReason.ADJUSTMENT],
  [JournalType.OUT]: [JournalReason.ADJUSTMENT],
};

// Nilai kosong dari form GET ("?storeId=&stock=") dianggap tidak diisi.
const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);
const optionalStoreId = z.preprocess(emptyToUndefined, z.uuid('ID toko tidak valid').optional());

export const inventoryQuerySchema = paginationQuerySchema.extend({
  storeId: optionalStoreId,
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    .transform((v) => v || undefined),
  stock: z.preprocess(emptyToUndefined, z.enum(['low', 'empty'], { error: 'Filter stok tidak valid' }).optional()),
});

export const journalQuerySchema = paginationQuerySchema.extend({
  storeId: optionalStoreId,
  productId: z.uuid('ID produk tidak valid'),
});

export const adjustStockSchema = z
  .object({
    // Wajib untuk super admin (dicek di service); store admin selalu memakai tokonya sendiri.
    storeId: z.uuid('ID toko tidak valid').optional(),
    productId: z.uuid('ID produk tidak valid'),
    type: z.enum([JournalType.IN, JournalType.OUT], { error: 'Pilih tambah atau kurangi stok' }),
    reason: z.enum([JournalReason.RESTOCK, JournalReason.ADJUSTMENT], { error: 'Alasan tidak valid' }),
    quantity: z.coerce
      .number({ error: 'Jumlah harus berupa angka' })
      .int('Jumlah harus bilangan bulat')
      .min(1, 'Jumlah minimal 1')
      .max(STOCK_ADJUST_MAX, `Jumlah maksimal ${STOCK_ADJUST_MAX.toLocaleString('id-ID')}`),
    note: z
      .string()
      .trim()
      .max(STOCK_NOTE_MAX, `Catatan maksimal ${STOCK_NOTE_MAX} karakter`)
      .optional()
      .transform((v) => v || undefined),
  })
  .refine((v) => MANUAL_REASONS_BY_TYPE[v.type].includes(v.reason), {
    path: ['reason'],
    error: 'Pengurangan stok manual hanya untuk penyesuaian',
  })
  .refine((v) => v.reason !== JournalReason.ADJUSTMENT || Boolean(v.note), {
    path: ['note'],
    error: 'Catatan wajib diisi untuk penyesuaian stok',
  });

// ==================== CRUD stok per toko ====================
// storeId: super admin wajib (dicek di service), store admin boleh kosong (selalu tokonya).
// POST/PUT lewat body, GET/DELETE lewat query.

/** Jumlah stok absolut untuk create / set. 0 boleh. */
const stockQuantity = z.coerce
  .number({ error: 'Jumlah harus berupa angka' })
  .int('Jumlah harus bilangan bulat')
  .min(0, 'Jumlah tidak boleh negatif')
  .max(STOCK_ADJUST_MAX, `Jumlah maksimal ${STOCK_ADJUST_MAX.toLocaleString('id-ID')}`);

const optionalNote = z
  .string()
  .trim()
  .max(STOCK_NOTE_MAX, `Catatan maksimal ${STOCK_NOTE_MAX} karakter`)
  .optional()
  .transform((v) => v || undefined);

const REQUIRED_NOTE = 'Catatan wajib diisi untuk penyesuaian stok';

export const stockProductParamSchema = z.object({ productId: z.uuid('ID produk tidak valid') });

export const storeScopeQuerySchema = z.object({ storeId: optionalStoreId });

export const createStockSchema = z.object({
  storeId: z.uuid('ID toko tidak valid').optional(),
  productId: z.uuid('ID produk tidak valid'),
  quantity: stockQuantity,
  note: optionalNote,
});

export const setStockSchema = z.object({
  storeId: z.uuid('ID toko tidak valid').optional(),
  quantity: stockQuantity,
  note: z
    .string({ error: REQUIRED_NOTE })
    .trim()
    .min(1, REQUIRED_NOTE)
    .max(STOCK_NOTE_MAX, `Catatan maksimal ${STOCK_NOTE_MAX} karakter`),
});

export const clearStockSchema = z.object({ note: optionalNote });

export type InventoryQuery = z.infer<typeof inventoryQuerySchema>;
export type JournalQuery = z.infer<typeof journalQuerySchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type StockProductParam = z.infer<typeof stockProductParamSchema>;
export type StoreScopeQuery = z.infer<typeof storeScopeQuerySchema>;
export type CreateStockInput = z.infer<typeof createStockSchema>;
export type SetStockInput = z.infer<typeof setStockSchema>;
export type ClearStockInput = z.infer<typeof clearStockSchema>;

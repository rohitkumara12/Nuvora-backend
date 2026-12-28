import { z } from 'zod';
import { currentWibMonth } from './report-period';

// Bagian query yang dipakai semua laporan (penjualan dan stok).

export const REPORT_YEAR_MIN = 2020;
export const REPORT_YEAR_MAX = 2100;

export const YEAR_MESSAGE = `Tahun harus antara ${REPORT_YEAR_MIN} dan ${REPORT_YEAR_MAX}`;
export const inYearRange = (year: number) => year >= REPORT_YEAR_MIN && year <= REPORT_YEAR_MAX;

/** Nilai kosong dari form GET ("?storeId=&month=") dianggap tidak diisi. */
export const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

export const reportStoreId = z.preprocess(emptyToUndefined, z.uuid('ID toko tidak valid').optional());

/** "2026-12" → { year: 2026, month: 12 }. Default bulan ini (WIB). */
export const reportMonth = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Bulan harus berformat YYYY-MM')
    .transform((v) => ({ year: Number(v.slice(0, 4)), month: Number(v.slice(5)) }))
    .refine((v) => inYearRange(v.year), YEAR_MESSAGE)
    .default(() => currentWibMonth()),
);

export const reportSearch = z
  .string()
  .trim()
  .max(100, 'Pencarian maksimal 100 karakter')
  .optional()
  .transform((v) => v || undefined);

/** Tanpa default: setiap laporan menentukan arahnya sendiri. */
export const reportOrder = z.enum(['asc', 'desc'], { error: 'order harus asc atau desc' });

export type ReportMonth = z.infer<typeof reportMonth>;

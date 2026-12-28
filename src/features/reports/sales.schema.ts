import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { currentWibMonth } from './report-period';

// FEATURE 2 - SPRINT 5: Laporan penjualan

export const REPORT_YEAR_MIN = 2020;
export const REPORT_YEAR_MAX = 2100;
export const SALES_SORT_FIELDS = ['revenue', 'quantity', 'name'] as const;

// Nilai kosong dari form GET ("?storeId=&month=") dianggap tidak diisi.
const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);
const storeId = z.preprocess(emptyToUndefined, z.uuid('ID toko tidak valid').optional());
const yearMessage = `Tahun harus antara ${REPORT_YEAR_MIN} dan ${REPORT_YEAR_MAX}`;
const inYearRange = (year: number) => year >= REPORT_YEAR_MIN && year <= REPORT_YEAR_MAX;

/** GET /admin/reports/sales/monthly?year=&storeId= (default: tahun ini, WIB) */
export const monthlySalesQuerySchema = z.object({
  year: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: 'Tahun harus berupa angka' })
      .int('Tahun harus bilangan bulat')
      .refine(inYearRange, yearMessage)
      .default(() => currentWibMonth().year),
  ),
  storeId,
});

/** "2026-12" → { year: 2026, month: 12 } */
const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Bulan harus berformat YYYY-MM')
  .transform((v) => ({ year: Number(v.slice(0, 4)), month: Number(v.slice(5)) }))
  .refine((v) => inYearRange(v.year), yearMessage);

/** GET /admin/reports/sales/{categories,products}?month=&storeId=&search=&sortBy=&order=&page=&limit= */
export const salesBreakdownQuerySchema = paginationQuerySchema.extend({
  month: z.preprocess(emptyToUndefined, month.default(() => currentWibMonth())),
  storeId,
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    .transform((v) => v || undefined),
  sortBy: z
    .enum(SALES_SORT_FIELDS, { error: `sortBy harus salah satu dari: ${SALES_SORT_FIELDS.join(', ')}` })
    .default('revenue'),
  order: z.enum(['asc', 'desc'], { error: 'order harus asc atau desc' }).default('desc'),
});

export type MonthlySalesQuery = z.infer<typeof monthlySalesQuerySchema>;
export type SalesBreakdownQuery = z.infer<typeof salesBreakdownQuerySchema>;

import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { currentWibMonth } from './report-period';
import {
  emptyToUndefined,
  inYearRange,
  reportMonth,
  reportOrder,
  reportSearch,
  reportStoreId,
  YEAR_MESSAGE,
} from './report.schema';

// FEATURE 2 - SPRINT 5: Laporan penjualan

export const SALES_SORT_FIELDS = ['revenue', 'quantity', 'name'] as const;

/** GET /admin/reports/sales/monthly?year=&storeId= (default: tahun ini, WIB) */
export const monthlySalesQuerySchema = z.object({
  year: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: 'Tahun harus berupa angka' })
      .int('Tahun harus bilangan bulat')
      .refine(inYearRange, YEAR_MESSAGE)
      .default(() => currentWibMonth().year),
  ),
  storeId: reportStoreId,
});

/** GET /admin/reports/sales/{categories,products}?month=&storeId=&search=&sortBy=&order=&page=&limit= */
export const salesBreakdownQuerySchema = paginationQuerySchema.extend({
  month: reportMonth,
  storeId: reportStoreId,
  search: reportSearch,
  sortBy: z
    .enum(SALES_SORT_FIELDS, { error: `sortBy harus salah satu dari: ${SALES_SORT_FIELDS.join(', ')}` })
    .default('revenue'),
  order: reportOrder.default('desc'),
});

export type MonthlySalesQuery = z.infer<typeof monthlySalesQuerySchema>;
export type SalesBreakdownQuery = z.infer<typeof salesBreakdownQuerySchema>;

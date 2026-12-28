import { JournalType } from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { emptyToUndefined, reportMonth, reportOrder, reportSearch, reportStoreId } from './report.schema';

// FEATURE 2 - SPRINT 6: Laporan stok

export const STOCK_SORT_FIELDS = ['name', 'openingStock', 'totalIn', 'totalOut', 'closingStock'] as const;

/** GET /admin/reports/stock?month=&storeId=&search=&sortBy=&order=&page=&limit= */
export const stockSummaryQuerySchema = paginationQuerySchema.extend({
  month: reportMonth,
  storeId: reportStoreId,
  search: reportSearch,
  sortBy: z
    .enum(STOCK_SORT_FIELDS, { error: `sortBy harus salah satu dari: ${STOCK_SORT_FIELDS.join(', ')}` })
    .default('name'),
  order: reportOrder.default('asc'),
});

/** GET /admin/reports/stock/:productId?month=&storeId=&type=&order=&page=&limit= */
export const stockHistoryQuerySchema = paginationQuerySchema.extend({
  month: reportMonth,
  storeId: reportStoreId,
  type: z.preprocess(emptyToUndefined, z.enum(JournalType, { error: 'Jenis harus IN atau OUT' }).optional()),
  order: reportOrder.default('desc'),
});

export type StockSummaryQuery = z.infer<typeof stockSummaryQuerySchema>;
export type StockHistoryQuery = z.infer<typeof stockHistoryQuerySchema>;

import { Router } from 'express';
import { validate } from '../../middlewares/validate';
import { stockProductParamSchema } from '../stocks/stocks.schema';
import { categorySales, monthlySales, productSales } from './sales.controller';
import { monthlySalesQuerySchema, salesBreakdownQuerySchema } from './sales.schema';
import { stockHistory, stockSummary } from './stock.controller';
import { stockHistoryQuerySchema, stockSummaryQuerySchema } from './stock.schema';

// Dipasang di bawah /api/admin/reports (sudah melewati authenticate + authorize admin).
// Super admin: semua toko + filter toko. Store admin: hanya tokonya (dicek di service).
export const adminReportsRouter = Router();

// FEATURE 2 - SPRINT 5: Laporan penjualan
adminReportsRouter.get('/sales/monthly', validate({ query: monthlySalesQuerySchema }), monthlySales);
adminReportsRouter.get('/sales/categories', validate({ query: salesBreakdownQuerySchema }), categorySales);
adminReportsRouter.get('/sales/products', validate({ query: salesBreakdownQuerySchema }), productSales);

// FEATURE 2 - SPRINT 6: Laporan stok
adminReportsRouter.get('/stock', validate({ query: stockSummaryQuerySchema }), stockSummary);
adminReportsRouter.get(
  '/stock/:productId',
  validate({ params: stockProductParamSchema, query: stockHistoryQuerySchema }),
  stockHistory,
);

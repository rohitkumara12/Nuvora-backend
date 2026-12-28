import type { Request, Response } from 'express';
import type { StockProductParam } from '../stocks/stocks.schema';
import * as stock from './stock.service';
import type { StockHistoryQuery, StockSummaryQuery } from './stock.schema';

// Params dan query sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 6: Ringkasan stok bulanan
export async function stockSummary(req: Request, res: Response) {
  res.json(await stock.getStockSummary(req.user!, req.query as unknown as StockSummaryQuery));
}

// FEATURE 2 - SPRINT 6: Riwayat stok per produk
export async function stockHistory(req: Request, res: Response) {
  const { productId } = req.params as StockProductParam;
  res.json(await stock.getStockHistory(req.user!, productId, req.query as unknown as StockHistoryQuery));
}

import type { Request, Response } from 'express';
import * as sales from './sales.service';
import type { MonthlySalesQuery, SalesBreakdownQuery } from './sales.schema';

// Query sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 5: Penjualan per bulan
export async function monthlySales(req: Request, res: Response) {
  res.json({ data: await sales.getMonthlySales(req.user!, req.query as unknown as MonthlySalesQuery) });
}

// FEATURE 2 - SPRINT 5: Penjualan per bulan per kategori
export async function categorySales(req: Request, res: Response) {
  res.json(await sales.getCategorySales(req.user!, req.query as unknown as SalesBreakdownQuery));
}

// FEATURE 2 - SPRINT 5: Penjualan per bulan per produk
export async function productSales(req: Request, res: Response) {
  res.json(await sales.getProductSales(req.user!, req.query as unknown as SalesBreakdownQuery));
}

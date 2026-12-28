import { paginated } from '../../utils/pagination';
import { wibMonthStart } from './report-period';
import { monthRange, resolveReportStore, toNumbers, type ReportActor } from './report-scope';
import { type MonthRow, queryCategorySales, queryMonthlySales, queryProductSales } from './sales.query';
import type { MonthlySalesQuery, SalesBreakdownQuery } from './sales.schema';

// FEATURE 2 - SPRINT 5: Laporan penjualan (hanya pesanan CONFIRMED)

const EMPTY_MONTH = { orderCount: 0, grossSales: 0, discountTotal: 0, netSales: 0, shippingTotal: 0, total: 0 };
export type SalesTotals = typeof EMPTY_MONTH;

/** Selalu 12 bulan; bulan tanpa penjualan bernilai 0. */
export function fillMonths(rows: MonthRow[]): (SalesTotals & { month: number })[] {
  const byMonth = new Map(rows.map((row) => [row.month, toNumbers(row)]));
  return Array.from({ length: 12 }, (_, i) => {
    const row = byMonth.get(i + 1);
    if (!row) return { month: i + 1, ...EMPTY_MONTH };
    return { ...row, netSales: row.grossSales - row.discountTotal };
  });
}

export function sumMonths(months: SalesTotals[]): SalesTotals {
  const totals = { ...EMPTY_MONTH };
  for (const month of months) {
    for (const key of Object.keys(totals) as (keyof SalesTotals)[]) totals[key] += month[key];
  }
  return totals;
}

// FEATURE 2 - SPRINT 5: Penjualan per bulan dalam satu tahun
export async function getMonthlySales(actor: ReportActor, { year, storeId }: MonthlySalesQuery) {
  const store = await resolveReportStore(actor, storeId);
  const rows = await queryMonthlySales({
    start: wibMonthStart(year, 1),
    end: wibMonthStart(year + 1, 1),
    storeId: store?.id,
  });
  const months = fillMonths(rows);
  return { year, store, months, totals: sumMonths(months) };
}

async function breakdownRange(actor: ReportActor, { month, storeId }: SalesBreakdownQuery) {
  const store = await resolveReportStore(actor, storeId);
  return monthRange(month, store?.id);
}

// FEATURE 2 - SPRINT 5: Penjualan satu bulan per kategori
export async function getCategorySales(actor: ReportActor, query: SalesBreakdownQuery) {
  const { rows, total } = await queryCategorySales(await breakdownRange(actor, query), query);
  return paginated(rows.map(toNumbers), query, total);
}

// FEATURE 2 - SPRINT 5: Penjualan satu bulan per produk
export async function getProductSales(actor: ReportActor, query: SalesBreakdownQuery) {
  const { rows, total } = await queryProductSales(await breakdownRange(actor, query), query);
  return paginated(rows.map(toNumbers), query, total);
}

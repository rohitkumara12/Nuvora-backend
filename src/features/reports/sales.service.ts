import { Role } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated } from '../../utils/pagination';
import { wibMonthStart } from './report-period';
import {
  type MonthRow,
  type SalesRange,
  queryCategorySales,
  queryMonthlySales,
  queryProductSales,
} from './sales.query';
import type { MonthlySalesQuery, SalesBreakdownQuery } from './sales.schema';

// FEATURE 2 - SPRINT 5: Laporan penjualan (hanya pesanan CONFIRMED)
// Super admin: semua toko, bisa difilter per toko. Store admin: hanya tokonya.

type Actor = { role: Role; storeId: string | null };

const NO_STORE = 'Akun Anda belum ditugaskan ke toko';
const OTHER_STORE = 'Anda hanya dapat melihat laporan toko Anda';

/** Toko yang dilaporkan. `undefined` = semua toko (hanya super admin). */
export function scopeReportStore(actor: Actor, requested?: string): string | undefined {
  if (actor.role === Role.SUPER_ADMIN) return requested;
  if (!actor.storeId) throw AppError.forbidden(NO_STORE);
  if (requested && requested !== actor.storeId) throw AppError.forbidden(OTHER_STORE);
  return actor.storeId;
}

async function resolveReportStore(actor: Actor, requested?: string) {
  const id = scopeReportStore(actor, requested);
  if (!id) return null;
  const store = await prisma.store.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true } });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');
  return store;
}

/** bigint → number. JSON tidak mendukung bigint. */
export function toNumbers<T extends object>(row: T) {
  const entries = Object.entries(row).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value]);
  return Object.fromEntries(entries) as { [K in keyof T]: T[K] extends bigint ? number : T[K] };
}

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
export async function getMonthlySales(actor: Actor, { year, storeId }: MonthlySalesQuery) {
  const store = await resolveReportStore(actor, storeId);
  const rows = await queryMonthlySales({
    start: wibMonthStart(year, 1),
    end: wibMonthStart(year + 1, 1),
    storeId: store?.id,
  });
  const months = fillMonths(rows);
  return { year, store, months, totals: sumMonths(months) };
}

async function monthRange(actor: Actor, { month, storeId }: SalesBreakdownQuery): Promise<SalesRange> {
  const store = await resolveReportStore(actor, storeId);
  return {
    start: wibMonthStart(month.year, month.month),
    end: wibMonthStart(month.year, month.month + 1),
    storeId: store?.id,
  };
}

// FEATURE 2 - SPRINT 5: Penjualan satu bulan per kategori
export async function getCategorySales(actor: Actor, query: SalesBreakdownQuery) {
  const { rows, total } = await queryCategorySales(await monthRange(actor, query), query);
  return paginated(rows.map(toNumbers), query, total);
}

// FEATURE 2 - SPRINT 5: Penjualan satu bulan per produk
export async function getProductSales(actor: Actor, query: SalesBreakdownQuery) {
  const { rows, total } = await queryProductSales(await monthRange(actor, query), query);
  return paginated(rows.map(toNumbers), query, total);
}

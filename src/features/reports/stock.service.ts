import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated } from '../../utils/pagination';
import { toJournalEntry } from '../stocks/stocks.admin.service';
import { monthRange, resolveReportStore, toNumbers, type ReportActor } from './report-scope';
import { queryProductMovement, queryStockHistory, queryStockSummary, type StockHistoryRow } from './stock.query';
import type { StockHistoryQuery, StockSummaryQuery } from './stock.schema';

// FEATURE 2 - SPRINT 6: Ringkasan stok satu bulan untuk semua produk
export async function getStockSummary(actor: ReportActor, query: StockSummaryQuery) {
  const store = await resolveReportStore(actor, query.storeId);
  const { rows, totals: summed } = await queryStockSummary(monthRange(query.month, store?.id), query);
  const { total, ...totals } = toNumbers(summed);
  return { ...paginated(rows.map(toNumbers), query, total), store, totals };
}

export function toHistoryEntry({ order, stock, ...journal }: StockHistoryRow) {
  return { ...toJournalEntry(journal), orderNumber: order?.orderNumber ?? null, storeName: stock.store.name };
}

async function findReportProduct(id: string) {
  // Produk terhapus tetap bisa dibuka: riwayat stoknya masih berlaku.
  const product = await prisma.product.findUnique({
    where: { id },
    select: { id: true, name: true, category: { select: { name: true } } },
  });
  if (!product) throw AppError.notFound('Produk tidak ditemukan');
  return { id: product.id, name: product.name, categoryName: product.category.name };
}

// FEATURE 2 - SPRINT 6: Riwayat stok satu produk dalam satu bulan
export async function getStockHistory(actor: ReportActor, productId: string, query: StockHistoryQuery) {
  const store = await resolveReportStore(actor, query.storeId);
  const product = await findReportProduct(productId);
  const range = monthRange(query.month, store?.id);
  const [movement, { rows, total }] = await Promise.all([
    queryProductMovement(range, productId),
    queryStockHistory(range, productId, query),
  ]);
  const summary = toNumbers(movement);
  const closingStock = summary.openingStock + summary.totalIn - summary.totalOut;
  return { ...paginated(rows.map(toHistoryEntry), query, total), product, store, summary: { ...summary, closingStock } };
}

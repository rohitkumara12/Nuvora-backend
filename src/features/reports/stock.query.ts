import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { toPrismaPage } from '../../utils/pagination';
import { journalSelect } from '../stocks/stocks.admin.service';
import { nameFilter, sortDirection, type ReportRange } from './report.query';
import type { StockHistoryQuery, StockSummaryQuery } from './stock.schema';

// FEATURE 2 - SPRINT 6: SQL laporan stok.
// Stok hanya berubah lewat jurnal (append-only), jadi stok pada suatu waktu = jumlah bertanda
// (IN +, OUT -) semua jurnal sebelum waktu itu. Angka kembali sebagai bigint.

type Movement = { openingStock: bigint; totalIn: bigint; totalOut: bigint };
export type StockTotalsRow = Movement & { closingStock: bigint };
export type StockSummaryRow = StockTotalsRow & { id: string; name: string; categoryName: string };

function movements(start: Date) {
  const signed = Prisma.sql`CASE WHEN j.type = 'IN'::journal_type THEN j.quantity ELSE -j.quantity END`;
  const inMonth = (type: Prisma.Sql) => Prisma.sql`COALESCE(SUM(j.quantity) FILTER (
    WHERE j.type = ${type}::journal_type AND j.created_at >= ${start}::timestamp), 0)`;
  return Prisma.sql`COALESCE(SUM(${signed}) FILTER (WHERE j.created_at < ${start}::timestamp), 0) AS "openingStock",
    ${inMonth(Prisma.sql`'IN'`)} AS "totalIn", ${inMonth(Prisma.sql`'OUT'`)} AS "totalOut"`;
}

/** Jurnal sampai akhir periode. Toko yang sudah dihapus tidak ikut, sama seperti di Inventori. */
function journalsUntil({ end, storeId }: ReportRange) {
  return Prisma.sql`FROM stock_journals j JOIN stocks k ON k.id = j.stock_id
    JOIN stores s ON s.id = k.store_id AND s.deleted_at IS NULL
    WHERE j.created_at < ${end}::timestamp ${storeId ? Prisma.sql`AND k.store_id = ${storeId}::uuid` : Prisma.empty}`;
}

/** CTE `r`: satu baris per produk. Produk terhapus hanya muncul bila stoknya bergerak di bulan itu. */
export function stockReport(range: ReportRange, search?: string) {
  return Prisma.sql`WITH m AS (
      SELECT k.product_id, ${movements(range.start)} ${journalsUntil(range)} GROUP BY k.product_id
    ), r AS (
      SELECT p.id, p.name, c.name AS "categoryName", COALESCE(m."openingStock", 0) AS "openingStock",
        COALESCE(m."totalIn", 0) AS "totalIn", COALESCE(m."totalOut", 0) AS "totalOut",
        COALESCE(m."openingStock" + m."totalIn" - m."totalOut", 0) AS "closingStock"
      FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN m ON m.product_id = p.id
      WHERE (p.deleted_at IS NULL OR m."totalIn" > 0 OR m."totalOut" > 0) ${nameFilter(Prisma.sql`p.name`, search)}
    )`;
}

/** Kolom dari daftar tetap, bukan dari input mentah. */
const SORT_COLUMN: Record<StockSummaryQuery['sortBy'], Prisma.Sql> = {
  name: Prisma.sql`name`,
  openingStock: Prisma.sql`"openingStock"`,
  totalIn: Prisma.sql`"totalIn"`,
  totalOut: Prisma.sql`"totalOut"`,
  closingStock: Prisma.sql`"closingStock"`,
};

export async function queryStockSummary(range: ReportRange, query: StockSummaryQuery) {
  const { skip, take } = toPrismaPage(query);
  const report = stockReport(range, query.search);
  const [rows, [totals]] = await Promise.all([
    prisma.$queryRaw<StockSummaryRow[]>`${report} SELECT * FROM r
      ORDER BY ${SORT_COLUMN[query.sortBy]} ${sortDirection(query.order)}, id LIMIT ${take} OFFSET ${skip}`,
    // ::bigint: SUM atas bigint menghasilkan numeric, yang keluar sebagai string di JSON.
    prisma.$queryRaw<(StockTotalsRow & { total: bigint })[]>`${report} SELECT COUNT(*) AS total,
      COALESCE(SUM("openingStock"), 0)::bigint AS "openingStock", COALESCE(SUM("totalIn"), 0)::bigint AS "totalIn",
      COALESCE(SUM("totalOut"), 0)::bigint AS "totalOut", COALESCE(SUM("closingStock"), 0)::bigint AS "closingStock"
      FROM r`,
  ]);
  return { rows, totals };
}

/** Tanpa GROUP BY, jadi selalu satu baris walau produk belum punya jurnal. */
export async function queryProductMovement(range: ReportRange, productId: string) {
  const [row] = await prisma.$queryRaw<Movement[]>`SELECT ${movements(range.start)} ${journalsUntil(range)}
    AND k.product_id = ${productId}::uuid`;
  return row;
}

const historySelect = {
  ...journalSelect,
  order: { select: { orderNumber: true } },
  stock: { select: { store: { select: { name: true } } } },
} satisfies Prisma.StockJournalSelect;

export type StockHistoryRow = Prisma.StockJournalGetPayload<{ select: typeof historySelect }>;

export async function queryStockHistory(range: ReportRange, productId: string, query: StockHistoryQuery) {
  const where: Prisma.StockJournalWhereInput = {
    createdAt: { gte: range.start, lt: range.end },
    type: query.type,
    stock: { productId, storeId: range.storeId, store: { deletedAt: null } },
  };
  const [rows, total] = await Promise.all([
    prisma.stockJournal.findMany({
      where,
      select: historySelect,
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      ...toPrismaPage(query),
    }),
    prisma.stockJournal.count({ where }),
  ]);
  return { rows, total };
}

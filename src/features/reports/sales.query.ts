import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { toPrismaPage } from '../../utils/pagination';
import type { SalesBreakdownQuery } from './sales.schema';

// FEATURE 2 - SPRINT 5: SQL laporan penjualan. COUNT/SUM PostgreSQL kembali sebagai bigint.

export type SalesRange = { start: Date; end: Date; storeId?: string };

export type MonthRow = {
  month: number;
  orderCount: bigint;
  grossSales: bigint;
  discountTotal: bigint;
  shippingTotal: bigint;
  total: bigint;
};

type BreakdownRow = {
  name: string;
  orderCount: bigint;
  quantity: bigint;
  freeQuantity: bigint;
  discount: bigint;
  revenue: bigint;
};
export type CategoryRow = BreakdownRow & { id: number };
export type ProductRow = BreakdownRow & { id: string; categoryName: string };

/** Hanya pesanan selesai, dikelompokkan menurut waktu konfirmasi. */
function confirmedOrders({ start, end, storeId }: SalesRange) {
  return Prisma.sql`o.status = 'CONFIRMED'::order_status
    AND o.confirmed_at >= ${start}::timestamp AND o.confirmed_at < ${end}::timestamp
    ${storeId ? Prisma.sql`AND o.store_id = ${storeId}::uuid` : Prisma.empty}`;
}

/** `%`, `_`, dan `\` di input dicari apa adanya. */
export function likePattern(search: string) {
  return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
}

function nameFilter(column: Prisma.Sql, search?: string) {
  return search ? Prisma.sql`AND ${column} ILIKE ${likePattern(search)}` : Prisma.empty;
}

/** Kolom dan arah dari daftar tetap, bukan dari input mentah. */
function breakdownOrder(name: Prisma.Sql, { sortBy, order }: SalesBreakdownQuery) {
  const column = { revenue: Prisma.sql`revenue`, quantity: Prisma.sql`quantity`, name }[sortBy];
  return Prisma.sql`${column} ${order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`}`;
}

const itemTotals = Prisma.sql`COUNT(DISTINCT o.id) AS "orderCount", SUM(i.quantity) AS quantity,
  SUM(i.free_quantity) AS "freeQuantity", SUM(i.discount_amount) AS discount, SUM(i.line_total) AS revenue`;

export function queryMonthlySales(range: SalesRange) {
  return prisma.$queryRaw<MonthRow[]>`
    SELECT EXTRACT(MONTH FROM o.confirmed_at + INTERVAL '7 hours')::int AS month,
      COUNT(*) AS "orderCount", SUM(o.subtotal) AS "grossSales", SUM(o.discount_total) AS "discountTotal",
      SUM(o.shipping_cost - o.shipping_discount) AS "shippingTotal", SUM(o.total) AS total
    FROM orders o WHERE ${confirmedOrders(range)} GROUP BY 1 ORDER BY 1`;
}

/** Kategori saat dibeli (disalin ke order_items), bukan kategori produk sekarang. */
export async function queryCategorySales(range: SalesRange, query: SalesBreakdownQuery) {
  const { skip, take } = toPrismaPage(query);
  const name = Prisma.sql`c.name`;
  const from = Prisma.sql`FROM order_items i JOIN orders o ON o.id = i.order_id
    JOIN categories c ON c.id = i.category_id
    WHERE ${confirmedOrders(range)} ${nameFilter(name, query.search)}`;
  const [rows, [count]] = await Promise.all([
    prisma.$queryRaw<CategoryRow[]>`SELECT c.id, c.name, ${itemTotals} ${from}
      GROUP BY c.id, c.name ORDER BY ${breakdownOrder(name, query)}, c.id LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<{ total: bigint }[]>`SELECT COUNT(DISTINCT c.id) AS total ${from}`,
  ]);
  return { rows, total: Number(count.total) };
}

export async function queryProductSales(range: SalesRange, query: SalesBreakdownQuery) {
  const { skip, take } = toPrismaPage(query);
  const name = Prisma.sql`p.name`;
  const from = Prisma.sql`FROM order_items i JOIN orders o ON o.id = i.order_id
    JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id
    WHERE ${confirmedOrders(range)} ${nameFilter(name, query.search)}`;
  const [rows, [count]] = await Promise.all([
    prisma.$queryRaw<ProductRow[]>`SELECT p.id, p.name, c.name AS "categoryName", ${itemTotals} ${from}
      GROUP BY p.id, p.name, c.name ORDER BY ${breakdownOrder(name, query)}, p.id LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<{ total: bigint }[]>`SELECT COUNT(DISTINCT p.id) AS total ${from}`,
  ]);
  return { rows, total: Number(count.total) };
}

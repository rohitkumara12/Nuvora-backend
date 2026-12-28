import { Prisma } from '@prisma/client';

// Potongan SQL yang dipakai semua laporan (penjualan dan stok).

/** `start` termasuk, `end` tidak. Tanpa `storeId` = semua toko. */
export type ReportRange = { start: Date; end: Date; storeId?: string };

/** `%`, `_`, dan `\` di input dicari apa adanya. */
export function likePattern(search: string) {
  return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
}

export function nameFilter(column: Prisma.Sql, search?: string) {
  return search ? Prisma.sql`AND ${column} ILIKE ${likePattern(search)}` : Prisma.empty;
}

export function sortDirection(order: 'asc' | 'desc') {
  return order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
}

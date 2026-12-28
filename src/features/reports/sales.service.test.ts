import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Role } from '@prisma/client';
import { AppError } from '../../errors/appError';
import { currentWibMonth, wibMonthStart } from './report-period';
import { scopeReportStore, toNumbers } from './report-scope';
import { likePattern } from './report.query';
import { monthlySalesQuerySchema, salesBreakdownQuerySchema } from './sales.schema';
import { fillMonths, sumMonths } from './sales.service';

const isForbidden = (err: unknown) => err instanceof AppError && err.status === 403;

describe('periode WIB', () => {
  it('awal bulan WIB dalam UTC, termasuk pergantian tahun', () => {
    assert.equal(wibMonthStart(2026, 1).toISOString(), '2025-12-31T17:00:00.000Z');
    assert.equal(wibMonthStart(2026, 13).toISOString(), '2026-12-31T17:00:00.000Z');
  });

  it('31 Des 17.00 UTC sudah Januari di WIB', () => {
    assert.deepEqual(currentWibMonth(new Date('2026-12-31T16:59:59.999Z')), { year: 2026, month: 12 });
    assert.deepEqual(currentWibMonth(new Date('2026-12-31T17:00:00.000Z')), { year: 2027, month: 1 });
  });
});

describe('scopeReportStore', () => {
  const storeAdmin = { role: Role.STORE_ADMIN, storeId: 'a' };

  it('super admin: semua toko atau toko pilihan', () => {
    const superAdmin = { role: Role.SUPER_ADMIN, storeId: null };
    assert.equal(scopeReportStore(superAdmin), undefined);
    assert.equal(scopeReportStore(superAdmin, 'b'), 'b');
  });

  it('store admin: selalu tokonya', () => {
    assert.equal(scopeReportStore(storeAdmin), 'a');
    assert.equal(scopeReportStore(storeAdmin, 'a'), 'a');
  });

  it('toko lain atau belum punya toko → 403', () => {
    assert.throws(() => scopeReportStore(storeAdmin, 'b'), isForbidden);
    assert.throws(() => scopeReportStore({ role: Role.STORE_ADMIN, storeId: null }), isForbidden);
  });
});

describe('fillMonths dan sumMonths', () => {
  const december = {
    month: 12,
    orderCount: BigInt(5),
    grossSales: BigInt(3_000_000_000),
    discountTotal: BigInt(500),
    shippingTotal: BigInt(1_000),
    total: BigInt(3_000_000_500),
  };

  it('12 baris, bulan kosong 0, bigint menjadi number', () => {
    const months = fillMonths([december]);
    assert.deepEqual(months.map((m) => m.month), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert.equal(months[0].total, 0);
    assert.equal(months[11].netSales, 2_999_999_500);
    assert.doesNotThrow(() => JSON.stringify(months));
  });

  it('total setahun', () => {
    const totals = sumMonths(fillMonths([december, { ...december, month: 1 }]));
    assert.equal(totals.orderCount, 10);
    assert.equal(totals.total, 6_000_001_000);
    assert.equal(sumMonths(fillMonths([])).total, 0);
  });

  it('toNumbers membiarkan nilai lain', () => {
    assert.deepEqual(toNumbers({ id: 'p', quantity: BigInt(2) }), { id: 'p', quantity: 2 });
  });
});

describe('schema laporan', () => {
  it('default: tahun / bulan sekarang, revenue desc', () => {
    assert.equal(monthlySalesQuerySchema.parse({}).year, currentWibMonth().year);
    const query = salesBreakdownQuerySchema.parse({ month: '', storeId: '' });
    assert.deepEqual(query.month, currentWibMonth());
    assert.deepEqual([query.sortBy, query.order, query.storeId], ['revenue', 'desc', undefined]);
  });

  it('bulan "2026-12" dibaca, format salah ditolak', () => {
    assert.deepEqual(salesBreakdownQuerySchema.parse({ month: '2026-12' }).month, { year: 2026, month: 12 });
    for (const month of ['2026-13', '2026-00', '2026-1', '1999-01', 'abc']) {
      assert.equal(salesBreakdownQuerySchema.safeParse({ month }).success, false, month);
    }
  });

  it('tahun tidak valid dan kolom sort di luar daftar ditolak', () => {
    for (const year of ['abc', '1999', '2026.5']) {
      assert.equal(monthlySalesQuerySchema.safeParse({ year }).success, false, year);
    }
    assert.equal(salesBreakdownQuerySchema.safeParse({ sortBy: 'id; DROP TABLE orders' }).success, false);
  });

  it('likePattern: karakter khusus LIKE dicari apa adanya', () => {
    assert.equal(likePattern('50%_a\\'), '%50\\%\\_a\\\\%');
  });
});

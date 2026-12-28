import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JournalReason, JournalType } from '@prisma/client';
import { currentWibMonth } from './report-period';
import { monthRange } from './report-scope';
import { stockReport, type StockHistoryRow } from './stock.query';
import { stockHistoryQuerySchema, stockSummaryQuerySchema } from './stock.schema';
import { toHistoryEntry } from './stock.service';

const STORE_ID = '01a22b3a-2501-7320-8868-ea9a1bda98b5';

describe('schema laporan stok', () => {
  it('default ringkasan: bulan ini, semua toko, nama A-Z', () => {
    const query = stockSummaryQuerySchema.parse({ month: '', storeId: '', search: ' ' });
    assert.deepEqual(query.month, currentWibMonth());
    assert.deepEqual([query.storeId, query.search, query.sortBy, query.order], [undefined, undefined, 'name', 'asc']);
  });

  it('kolom sort di luar daftar dan bulan salah ditolak', () => {
    assert.equal(stockSummaryQuerySchema.safeParse({ sortBy: 'id; DROP TABLE stocks' }).success, false);
    assert.equal(stockSummaryQuerySchema.safeParse({ month: '2026-13' }).success, false);
  });

  it('riwayat: terbaru dulu, jenis IN/OUT atau kosong', () => {
    assert.equal(stockHistoryQuerySchema.parse({}).order, 'desc');
    assert.equal(stockHistoryQuerySchema.parse({ type: 'IN' }).type, JournalType.IN);
    assert.equal(stockHistoryQuerySchema.parse({ type: '' }).type, undefined);
    assert.equal(stockHistoryQuerySchema.safeParse({ type: 'X' }).success, false);
  });
});

describe('monthRange', () => {
  it('Desember berakhir di awal Januari WIB', () => {
    const { start, end, storeId } = monthRange({ year: 2026, month: 12 }, STORE_ID);
    assert.equal(start.toISOString(), '2026-11-30T17:00:00.000Z');
    assert.equal(end.toISOString(), '2026-12-31T17:00:00.000Z');
    assert.equal(storeId, STORE_ID);
  });
});

describe('stockReport', () => {
  const month = { year: 2026, month: 12 };

  it('semua toko: tanpa filter toko', () => {
    assert.doesNotMatch(stockReport(monthRange(month)).sql, /k\.store_id = \?/);
  });

  it('toko dan pencarian dikirim sebagai parameter, bukan disisipkan ke SQL', () => {
    const report = stockReport(monthRange(month, STORE_ID), "a'b%");
    assert.match(report.sql, /k\.store_id = \?/);
    assert.ok(report.values.includes(STORE_ID));
    assert.ok(report.values.includes("%a'b\\%%"));
    assert.ok(!report.sql.includes("a'b"));
  });
});

describe('toHistoryEntry', () => {
  const row: StockHistoryRow = {
    id: 1,
    type: JournalType.OUT,
    reason: JournalReason.ORDER,
    quantity: 2,
    quantityBefore: 5,
    quantityAfter: 3,
    note: null,
    orderId: 'order-1',
    createdAt: new Date('2026-12-10T03:00:00.000Z'),
    createdBy: { name: null, email: 'budi@example.com' },
    order: { orderNumber: 'NV-1' },
    stock: { store: { name: 'Nuvora BSD' } },
  };

  it('nomor pesanan dan nama toko diratakan, relasi mentah tidak ikut', () => {
    const entry = toHistoryEntry(row);
    assert.deepEqual([entry.orderNumber, entry.storeName, entry.createdBy], ['NV-1', 'Nuvora BSD', 'budi@example.com']);
    assert.equal('order' in entry || 'stock' in entry, false);
  });

  it('jurnal tanpa pesanan dan tanpa pelaku', () => {
    const entry = toHistoryEntry({ ...row, order: null, createdBy: null });
    assert.deepEqual([entry.orderNumber, entry.createdBy], [null, null]);
  });
});

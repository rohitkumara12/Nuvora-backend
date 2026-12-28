import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedOrders, SEED_ORDER_PREFIX, type SeedOrder } from '../../../prisma/seed-data/orders';
import { currentWibMonth } from './report-period';

const NOW = new Date('2026-12-28T05:00:00.000Z');
const products = Array.from({ length: 6 }, (_, i) => ({
  id: `p${i}`,
  name: `Produk ${i}`,
  price: 6_500 + i * 17_250,
  categoryId: (i % 3) + 1,
}));
const stores = [
  { id: 'a', products },
  { id: 'b', products: products.slice(0, 2) },
];
const orders = buildSeedOrders(stores, NOW);

const monthsOf = (list: SeedOrder[]) =>
  [...new Set(list.map((o) => currentWibMonth(o.confirmedAt)).map((m) => `${m.year}-${m.month}`))].sort();
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe('buildSeedOrders', () => {
  it('setiap toko punya pesanan di 3 bulan terakhir (WIB)', () => {
    for (const { id } of stores) {
      assert.deepEqual(monthsOf(orders.filter((o) => o.storeId === id)), ['2026-10', '2026-11', '2026-12']);
    }
  });

  it('awal Januari WIB: melewati pergantian tahun, tidak ada tanggal di masa depan', () => {
    const now = new Date('2026-12-31T17:30:00.000Z');
    const list = buildSeedOrders(stores, now);
    assert.deepEqual(monthsOf(list), ['2026-11', '2026-12', '2027-1']);
    assert.ok(list.every((o) => o.confirmedAt < now));
    assert.ok(list.some((o) => o.orderNumber.startsWith('SEED-202701-')));
  });

  it('angka pesanan dan item konsisten', () => {
    for (const o of orders) {
      for (const i of o.items) assert.equal(i.lineTotal, i.unitPrice * i.quantity - i.discountAmount);
      assert.equal(o.subtotal, sum(o.items.map((i) => i.unitPrice * i.quantity)));
      assert.ok(o.discountTotal >= sum(o.items.map((i) => i.discountAmount)));
      assert.equal(o.total, o.subtotal - o.discountTotal + o.shippingCost - o.shippingDiscount);
      assert.ok(o.total > 0);
      assert.equal(new Set(o.items.map((i) => i.productId)).size, o.items.length);
    }
  });

  it('data mencakup diskon item, item gratis, diskon pesanan, dan gratis ongkir', () => {
    const items = orders.flatMap((o) => o.items);
    assert.ok(items.some((i) => i.freeQuantity > 0));
    assert.ok(items.some((i) => i.freeQuantity === 0 && i.discountAmount > 0));
    assert.ok(orders.some((o) => o.discountTotal > sum(o.items.map((i) => i.discountAmount))));
    assert.ok(orders.some((o) => o.shippingDiscount > 0));
  });

  it('urutan tanggal mengikuti alur pesanan', () => {
    for (const o of orders) assert.ok(o.createdAt < o.paidAt && o.paidAt < o.shippedAt && o.shippedAt < o.confirmedAt);
  });

  it('nomor unik berawalan SEED-, hasil sama untuk input sama, toko tanpa produk dilewati', () => {
    assert.equal(new Set(orders.map((o) => o.orderNumber)).size, orders.length);
    assert.ok(orders.every((o) => o.orderNumber.startsWith(SEED_ORDER_PREFIX)));
    assert.deepEqual(buildSeedOrders(stores, NOW), orders);
    assert.deepEqual(buildSeedOrders([{ id: 'x', products: [] }], NOW), []);
  });
});

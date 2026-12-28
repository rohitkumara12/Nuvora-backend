import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AppliedKind } from '@prisma/client';
import { z } from 'zod';
import type { AppliedDiscount } from './discount-engine';
import { AppError } from '../../errors/appError';
import { loadUserVoucher, recordOrderDiscounts, toOrderDiscountRows } from './discounts.checkout.service';
import { CHECKOUT_QTY_MAX, applyDiscountsSchema } from './discounts.schema';

const ORDER = '01900000-0000-7000-8000-0000000000f1';
const STORE = '01900000-0000-7000-8000-00000000000a';
const PRODUCT_A = '01900000-0000-7000-8000-000000000001';
const PRODUCT_B = '01900000-0000-7000-8000-000000000002';

const directApplied: AppliedDiscount = {
  discountId: 'd-direct',
  userVoucherId: null,
  kind: AppliedKind.DIRECT,
  name: 'Promo Sayur',
  amount: 3_000,
  productId: PRODUCT_A,
};
const minApplied: AppliedDiscount = {
  discountId: 'd-min',
  userVoucherId: null,
  kind: AppliedKind.MIN_PURCHASE,
  name: 'Belanja Hemat',
  amount: 12_000,
  productId: null,
};
const orderItems = [
  { id: 11, productId: PRODUCT_A },
  { id: 12, productId: PRODUCT_B },
];

describe('toOrderDiscountRows', () => {
  it('potongan item ditautkan ke OrderItem, potongan pesanan tanpa item', () => {
    assert.deepEqual(toOrderDiscountRows(ORDER, { applied: [directApplied, minApplied] }, orderItems), [
      { orderId: ORDER, orderItemId: 11, discountId: 'd-direct', userVoucherId: null, kind: AppliedKind.DIRECT, name: 'Promo Sayur', amount: 3_000 },
      { orderId: ORDER, orderItemId: null, discountId: 'd-min', userVoucherId: null, kind: AppliedKind.MIN_PURCHASE, name: 'Belanja Hemat', amount: 12_000 },
    ]);
  });

  it('potongan 0 dilewati', () => {
    assert.deepEqual(toOrderDiscountRows(ORDER, { applied: [{ ...minApplied, amount: 0 }] }, orderItems), []);
  });

  it('voucher produk ditautkan ke item, voucher ongkir tanpa item', () => {
    const product: AppliedDiscount = { ...directApplied, discountId: null, userVoucherId: 'uv-1', kind: AppliedKind.VOUCHER_PRODUCT };
    const shipping: AppliedDiscount = { ...minApplied, discountId: null, userVoucherId: 'uv-2', kind: AppliedKind.VOUCHER_SHIPPING };
    const rows = toOrderDiscountRows(ORDER, { applied: [product, shipping] }, orderItems);
    assert.deepEqual(
      rows.map((r) => [r.orderItemId, r.discountId, r.userVoucherId]),
      [
        [11, null, 'uv-1'],
        [null, null, 'uv-2'],
      ],
    );
  });

  it('tanpa diskon → []', () => {
    assert.deepEqual(toOrderDiscountRows(ORDER, { applied: [] }, orderItems), []);
  });

  it('OrderItem produk tidak ada → error (bug pemanggil)', () => {
    assert.throws(() => toOrderDiscountRows(ORDER, { applied: [directApplied] }, [{ id: 12, productId: PRODUCT_B }]));
  });
});

describe('applyDiscountsSchema', () => {
  const valid = { storeId: STORE, items: [{ productId: PRODUCT_A, quantity: 2 }] };

  function errors(input: unknown) {
    const result = applyDiscountsSchema.safeParse(input);
    assert.equal(result.success, false, 'seharusnya gagal validasi');
    const { formErrors, fieldErrors } = z.flattenError(result.error!);
    return { formErrors, fields: Object.keys(fieldErrors) };
  }

  it('valid, ongkir default 0', () => {
    assert.equal(applyDiscountsSchema.parse(valid).shippingCost, 0);
  });

  it('produk duplikat ditolak', () => {
    const input = { ...valid, items: [...valid.items, { productId: PRODUCT_A, quantity: 1 }] };
    assert.deepEqual(errors(input).fields, ['items']);
  });

  it('jumlah 0 atau melebihi batas ditolak', () => {
    assert.deepEqual(errors({ ...valid, items: [{ productId: PRODUCT_A, quantity: 0 }] }).fields, ['items']);
    assert.deepEqual(
      errors({ ...valid, items: [{ productId: PRODUCT_A, quantity: CHECKOUT_QTY_MAX + 1 }] }).fields,
      ['items'],
    );
  });

  it('jumlah berupa string ditolak', () => {
    assert.deepEqual(errors({ ...valid, items: [{ productId: PRODUCT_A, quantity: '2' }] }).fields, ['items']);
  });

  it('keranjang kosong ditolak', () => {
    assert.deepEqual(errors({ ...valid, items: [] }).fields, ['items']);
  });

  it('userVoucherId opsional, harus UUID', () => {
    assert.equal(applyDiscountsSchema.safeParse({ ...valid, userVoucherId: ORDER }).success, true);
    assert.deepEqual(errors({ ...valid, userVoucherId: 'abc' }).fields, ['userVoucherId']);
  });

  it('ongkir negatif ditolak', () => {
    assert.deepEqual(errors({ ...valid, shippingCost: -1 }).fields, ['shippingCost']);
  });
});

describe('recordOrderDiscounts', () => {
  /** Transaksi palsu: mencatat panggilan, tanpa database. */
  function fakeTx(usedCount: number) {
    const calls: { createMany: unknown[]; updateMany: unknown[] } = { createMany: [], updateMany: [] };
    const tx = {
      orderDiscount: {
        createMany: async (args: { data: unknown[] }) => {
          calls.createMany.push(args);
          return { count: args.data.length };
        },
      },
      userVoucher: {
        updateMany: async (args: unknown) => {
          calls.updateMany.push(args);
          return { count: usedCount };
        },
      },
    };
    return { tx: tx as unknown as Parameters<typeof recordOrderDiscounts>[0], calls };
  }
  const voucherApplied: AppliedDiscount = {
    discountId: null,
    userVoucherId: 'uv-1',
    kind: AppliedKind.VOUCHER_TOTAL,
    name: 'Hemat',
    amount: 5_000,
    productId: null,
  };

  it('tanpa voucher: tidak menyentuh user_vouchers', async () => {
    const { tx, calls } = fakeTx(1);
    assert.equal(await recordOrderDiscounts(tx, { orderId: ORDER, calculation: { applied: [minApplied] }, orderItems }), 1);
    assert.equal(calls.updateMany.length, 0);
  });

  it('dengan voucher: ditandai terpakai hanya bila belum dipakai', async () => {
    const { tx, calls } = fakeTx(1);
    await recordOrderDiscounts(tx, { orderId: ORDER, calculation: { applied: [minApplied, voucherApplied] }, orderItems });
    const args = calls.updateMany[0] as { where: unknown; data: { usedOrderId: string; usedAt: Date } };
    assert.deepEqual(args.where, { id: 'uv-1', usedAt: null, expiresAt: { gt: args.data.usedAt } });
    assert.equal(args.data.usedOrderId, ORDER);
    assert.ok(args.data.usedAt instanceof Date);
  });

  it('voucher sudah dipakai order lain atau kedaluwarsa → 409', async () => {
    const { tx } = fakeTx(0);
    await assert.rejects(
      recordOrderDiscounts(tx, { orderId: ORDER, calculation: { applied: [voucherApplied] }, orderItems }),
      (err) => err instanceof AppError && err.status === 409,
    );
  });
});

describe('loadUserVoucher', () => {
  const NOW = new Date('2026-12-28T05:00:00.000Z');
  const params = { userId: 'user-1', userVoucherId: 'uv-1', storeId: STORE, now: NOW };
  const row = {
    id: 'uv-1',
    usedAt: null,
    expiresAt: new Date(NOW.getTime() + 1),
    voucher: { name: 'Hemat', value: 5_000, isActive: true, deletedAt: null, expiresAt: null, storeId: null },
  };

  /** Database palsu: satu voucher (atau tidak ada), mencatat filter. */
  function fakeDb(found: unknown) {
    const wheres: unknown[] = [];
    const db = { userVoucher: { findFirst: async (args: { where: unknown }) => (wheres.push(args.where), found) } };
    return { db: db as unknown as Parameters<typeof loadUserVoucher>[0], wheres };
  }
  const rejectsWith = (found: unknown, reason: RegExp) =>
    assert.rejects(loadUserVoucher(fakeDb(found).db, params), (err) => {
      assert.ok(err instanceof AppError && err.status === 400);
      assert.match((err.details as { userVoucherId: string[] }).userVoucherId[0], reason);
      return true;
    });

  it('valid → kolom mesin saja, dicari berdasarkan pemilik', async () => {
    const { db, wheres } = fakeDb(row);
    const voucher = await loadUserVoucher(db, params);
    assert.equal(voucher.userVoucherId, 'uv-1');
    assert.equal('storeId' in voucher, false);
    assert.deepEqual(wheres[0], { id: 'uv-1', userId: 'user-1' });
  });

  it('kedaluwarsa tepat sekarang → 400 kedaluwarsa', () => rejectsWith({ ...row, expiresAt: NOW }, /kedaluwarsa/));
  it('sudah dipakai → 400 sudah dipakai', () => rejectsWith({ ...row, usedAt: NOW }, /sudah dipakai/));
  it('tidak ada atau milik user lain → 400 tidak ditemukan', () => rejectsWith(null, /tidak ditemukan/));
});

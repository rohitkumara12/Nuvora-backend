import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ValueType, VoucherScope } from '@prisma/client';
import { AppError } from '../../errors/appError';
import type { OrderDiscountCalculation } from '../discounts/discounts.checkout.service';
import { validateVoucherSchema } from '../discounts/discounts.schema';
import { toMyVoucher, validateVoucher } from './vouchers.user.service';
import { listMyVouchersQuerySchema } from './vouchers.user.schema';

const ID = '01900000-0000-7000-8000-000000000001';
const input = { storeId: ID, items: [{ productId: ID, quantity: 1 }], shippingCost: 0, userVoucherId: ID };

describe('validateVoucher', () => {
  it('voucher berlaku → valid + potongan, dihitung untuk user yang login', async () => {
    let userId: string | undefined;
    const calculation = { voucherDiscount: null, discountTotal: 10_000, shippingDiscount: 0, total: 90_000 };
    const result = await validateVoucher('user-1', input, async (args) => {
      userId = args.userId;
      return calculation as unknown as OrderDiscountCalculation;
    });
    assert.deepEqual(result, { valid: true, reason: null, ...calculation });
    assert.equal(userId, 'user-1');
  });

  it('voucher ditolak → valid: false dengan alasannya', async () => {
    const reason = 'Voucher sudah kedaluwarsa';
    const result = await validateVoucher('user-1', input, async () => {
      throw AppError.badRequest('Voucher tidak dapat dipakai', { userVoucherId: [reason] });
    });
    assert.deepEqual(result, { valid: false, reason });
  });

  it('error selain voucher tetap dilempar', async () => {
    const errors = [AppError.badRequest('x', { items: ['x'] }), AppError.notFound(), new Error('db')];
    for (const error of errors) {
      await assert.rejects(validateVoucher('user-1', input, async () => Promise.reject(error)), error);
    }
  });
});

describe('toMyVoucher', () => {
  it('meratakan template, memakai kedaluwarsa efektif, tidak membocorkan kolom internal', () => {
    const now = new Date('2026-12-28T05:00:00.000Z');
    const early = new Date('2026-12-29T00:00:00.000Z');
    const item = toMyVoucher(
      {
        id: 'uv-1', code: 'NV-1', usedAt: null, createdAt: now, expiresAt: new Date('2027-01-28T00:00:00.000Z'),
        voucher: {
          name: 'Gratis Ongkir', description: null, scope: VoucherScope.SHIPPING, valueType: ValueType.PERCENTAGE,
          value: 100, maxDiscount: 20_000, minPurchase: null, isActive: true, deletedAt: null, expiresAt: early,
          store: null, product: null,
        },
      },
      now,
    );
    assert.equal(item.id, 'uv-1');
    assert.equal(item.status, 'available');
    assert.deepEqual(item.expiresAt, early);
    assert.equal('isActive' in item || 'deletedAt' in item, false);
  });
});

describe('schema voucher user', () => {
  it('default dan nilai kosong dari form GET', () => {
    const query = listMyVouchersQuerySchema.parse({ status: '', scope: '' });
    assert.deepEqual([query.status, query.scope, query.sortBy, query.order], [undefined, undefined, 'createdAt', 'desc']);
    assert.equal(listMyVouchersQuerySchema.safeParse({}).success, true);
    assert.equal(listMyVouchersQuerySchema.safeParse({ status: 'all' }).success, false);
  });

  it('validate mewajibkan userVoucherId', () => {
    assert.equal(validateVoucherSchema.safeParse(input).success, true);
    assert.equal(validateVoucherSchema.safeParse({ ...input, userVoucherId: undefined }).success, false);
  });
});

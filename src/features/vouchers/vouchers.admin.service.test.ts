import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Role, ValueType, VoucherScope, VoucherTrigger } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../errors/appError';
import {
  computeUserVoucherExpiry,
  mergeVoucherForValidation,
  pickVoucherStoreId,
  scopeVoucherStoreFilter,
  toVoucherColumns,
  voucherStatus,
} from './vouchers.admin.service';
import { createVoucherSchema, updateVoucherSchema, voucherRulesSchema } from './vouchers.schema';

const STORE_OWN = '01900000-0000-7000-8000-00000000000a';
const STORE_OTHER = '01900000-0000-7000-8000-00000000000b';
const PRODUCT = '01900000-0000-7000-8000-000000000001';

const superAdmin = { role: Role.SUPER_ADMIN, storeId: null };
const storeAdmin = { role: Role.STORE_ADMIN, storeId: STORE_OWN };
const unassigned = { role: Role.STORE_ADMIN, storeId: null };

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

const orderTotal = {
  name: 'Hemat Belanja',
  scope: 'ORDER_TOTAL',
  valueType: 'PERCENTAGE',
  value: 10,
  maxDiscount: 20_000,
  validDays: 30,
};
const product = { ...orderTotal, scope: 'PRODUCT', productId: PRODUCT, valueType: 'NOMINAL', value: 2000, maxDiscount: null };

function errorFields(schema: z.ZodType, input: unknown) {
  const result = schema.safeParse(input);
  assert.equal(result.success, false, 'seharusnya gagal validasi');
  return Object.keys(z.flattenError(result.error!).fieldErrors);
}

function assertStatus(fn: () => unknown, status: number) {
  assert.throws(fn, (err) => err instanceof AppError && err.status === status);
}

describe('voucherRulesSchema', () => {
  it('ORDER_TOTAL persen valid, default MANUAL + aktif', () => {
    const r = voucherRulesSchema.parse(orderTotal);
    assert.equal(r.trigger, VoucherTrigger.MANUAL);
    assert.equal(r.isActive, true);
  });

  it('persen tanpa maks → error maxDiscount', () => {
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, maxDiscount: null }), ['maxDiscount']);
  });

  it('nominal dengan maks → error maxDiscount', () => {
    assert.deepEqual(
      errorFields(voucherRulesSchema, { ...orderTotal, valueType: 'NOMINAL', value: 5000, maxDiscount: 1000 }),
      ['maxDiscount'],
    );
  });

  it('persen > 100 → error value', () => {
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, value: 101 }), ['value']);
  });

  it('PRODUCT tanpa produk → error productId', () => {
    assert.deepEqual(errorFields(voucherRulesSchema, { ...product, productId: undefined }), ['productId']);
  });

  it('ORDER_TOTAL membuang productId', () => {
    const r = voucherRulesSchema.parse({ ...orderTotal, productId: PRODUCT });
    assert.equal('productId' in r, false);
  });

  it('pemicu reward tanpa syarat → error field syarat', () => {
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, trigger: 'MIN_PURCHASE_REWARD' }), [
      'triggerMinPurchase',
    ]);
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, trigger: 'ORDER_COUNT_REWARD' }), [
      'triggerOrderCount',
    ]);
  });

  it('validDays batas 0 / 1 / 365 / 366', () => {
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, validDays: 0 }), ['validDays']);
    assert.equal(voucherRulesSchema.safeParse({ ...orderTotal, validDays: 1 }).success, true);
    assert.equal(voucherRulesSchema.safeParse({ ...orderTotal, validDays: 365 }).success, true);
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, validDays: 366 }), ['validDays']);
  });

  it('expiresAt tanpa zona waktu → error expiresAt', () => {
    assert.deepEqual(errorFields(voucherRulesSchema, { ...orderTotal, expiresAt: '2027-01-01T00:00:00' }), [
      'expiresAt',
    ]);
  });

  it('deskripsi kosong → null', () => {
    assert.equal(voucherRulesSchema.parse({ ...orderTotal, description: '  ' }).description, null);
  });
});

describe('createVoucherSchema / updateVoucherSchema', () => {
  it('create dengan expiresAt lampau → error expiresAt', () => {
    assert.deepEqual(errorFields(createVoucherSchema, { ...orderTotal, expiresAt: iso(-1) }), ['expiresAt']);
  });

  it('create dengan expiresAt masa depan → valid', () => {
    assert.equal(createVoucherSchema.safeParse({ ...orderTotal, expiresAt: iso(10) }).success, true);
  });

  it('update kosong → gagal', () => {
    assert.equal(updateVoucherSchema.safeParse({}).success, false);
  });

  it('update scope / storeId → error', () => {
    assert.deepEqual(errorFields(updateVoucherSchema, { scope: 'SHIPPING' }), ['scope']);
    assert.deepEqual(errorFields(updateVoucherSchema, { storeId: STORE_OWN }), ['storeId']);
  });

  it('update expiresAt null = kosongkan', () => {
    assert.equal(updateVoucherSchema.parse({ expiresAt: null }).expiresAt, null);
  });
});

describe('pickVoucherStoreId', () => {
  it('super admin tanpa toko → global (null)', () => {
    assert.equal(pickVoucherStoreId(superAdmin), null);
    assert.equal(pickVoucherStoreId(superAdmin, null), null);
  });

  it('super admin memilih toko', () => {
    assert.equal(pickVoucherStoreId(superAdmin, STORE_OTHER), STORE_OTHER);
  });

  it('store admin → tokonya', () => {
    assert.equal(pickVoucherStoreId(storeAdmin), STORE_OWN);
    assert.equal(pickVoucherStoreId(storeAdmin, STORE_OWN), STORE_OWN);
  });

  it('store admin minta global → 403', () => {
    assertStatus(() => pickVoucherStoreId(storeAdmin, null), 403);
  });

  it('store admin toko lain / tanpa toko → 403', () => {
    assertStatus(() => pickVoucherStoreId(storeAdmin, STORE_OTHER), 403);
    assertStatus(() => pickVoucherStoreId(unassigned), 403);
  });

  it('filter baca: super admin bebas, store admin terkunci', () => {
    assert.equal(scopeVoucherStoreFilter(superAdmin), undefined);
    assert.equal(scopeVoucherStoreFilter(storeAdmin), STORE_OWN);
    assertStatus(() => scopeVoucherStoreFilter(storeAdmin, STORE_OTHER), 403);
  });
});

describe('voucherStatus', () => {
  const now = new Date('2026-12-20T00:00:00Z');

  it('aktif tanpa kedaluwarsa', () => {
    assert.equal(voucherStatus({ isActive: true, expiresAt: null }, now), 'active');
  });

  it('nonaktif', () => {
    assert.equal(voucherStatus({ isActive: false, expiresAt: null }, now), 'inactive');
  });

  it('expiresAt === now → expired (walau nonaktif)', () => {
    assert.equal(voucherStatus({ isActive: true, expiresAt: now }, now), 'expired');
    assert.equal(voucherStatus({ isActive: false, expiresAt: now }, now), 'expired');
  });
});

describe('toVoucherColumns', () => {
  it('membersihkan field yang tidak relevan', () => {
    const rules = voucherRulesSchema.parse({
      ...orderTotal,
      valueType: 'NOMINAL',
      value: 5000,
      maxDiscount: undefined,
      trigger: 'MANUAL',
      triggerMinPurchase: 50_000,
      triggerOrderCount: 3,
    });
    const cols = toVoucherColumns(rules);
    assert.equal(cols.productId, null);
    assert.equal(cols.maxDiscount, null);
    assert.equal(cols.triggerMinPurchase, null);
    assert.equal(cols.triggerOrderCount, null);
    assert.equal(cols.expiresAt, null);
  });

  it('PRODUCT menyimpan productId; pemicu reward menyimpan syaratnya', () => {
    const cols = toVoucherColumns(
      voucherRulesSchema.parse({ ...product, trigger: 'ORDER_COUNT_REWARD', triggerOrderCount: 5 }),
    );
    assert.equal(cols.productId, PRODUCT);
    assert.equal(cols.triggerOrderCount, 5);
  });
});

describe('mergeVoucherForValidation', () => {
  const stored = {
    scope: VoucherScope.ORDER_TOTAL,
    name: 'Hemat',
    description: null,
    productId: null,
    valueType: ValueType.PERCENTAGE,
    value: 10,
    maxDiscount: 20_000,
    minPurchase: null,
    trigger: VoucherTrigger.MANUAL,
    triggerMinPurchase: null,
    triggerOrderCount: null,
    validDays: 30,
    expiresAt: new Date(Date.now() + 10 * DAY),
    isActive: true,
  };

  it('ganti ke nominal tanpa maxDiscount → maks dikosongkan, valid', () => {
    const merged = mergeVoucherForValidation(stored, { valueType: ValueType.NOMINAL, value: 5000 });
    assert.equal(merged.maxDiscount, null);
    assert.equal(voucherRulesSchema.safeParse(merged).success, true);
  });

  it('ganti ke persen tanpa maks → tetap pakai maks lama', () => {
    const nominal = { ...stored, valueType: ValueType.NOMINAL, value: 5000, maxDiscount: null };
    const merged = mergeVoucherForValidation(nominal, { valueType: ValueType.PERCENTAGE, value: 10 });
    assert.deepEqual(errorFields(voucherRulesSchema, merged), ['maxDiscount']);
  });

  it('expiresAt null mengosongkan kedaluwarsa', () => {
    assert.equal(mergeVoucherForValidation(stored, { expiresAt: null }).expiresAt, null);
  });
});

describe('computeUserVoucherExpiry', () => {
  const issuedAt = new Date('2026-12-01T00:00:00Z');

  it('tanpa expiresAt → issuedAt + validDays', () => {
    assert.deepEqual(computeUserVoucherExpiry({ validDays: 30, expiresAt: null }, issuedAt), new Date('2026-12-31T00:00:00Z'));
  });

  it('expiresAt lebih dulu → expiresAt', () => {
    const expiresAt = new Date('2026-12-11T00:00:00Z');
    assert.deepEqual(computeUserVoucherExpiry({ validDays: 30, expiresAt }, issuedAt), expiresAt);
  });

  it('validDays lebih dulu → issuedAt + validDays', () => {
    const expiresAt = new Date('2027-06-01T00:00:00Z');
    assert.deepEqual(computeUserVoucherExpiry({ validDays: 7, expiresAt }, issuedAt), new Date('2026-12-08T00:00:00Z'));
  });
});

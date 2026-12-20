import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DiscountType, Role, ValueType } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../errors/appError';
import {
  discountStatus,
  mergeForValidation,
  pickDiscountStoreId,
  scopeStoreFilter,
  toDiscountColumns,
} from './discounts.admin.service';
import {
  DISCOUNT_MAX_DAYS,
  createDiscountSchema,
  discountRulesSchema,
  listDiscountsQuerySchema,
  updateDiscountSchema,
} from './discounts.schema';

const STORE_OWN = '01900000-0000-7000-8000-00000000000a';
const STORE_OTHER = '01900000-0000-7000-8000-00000000000b';
const PRODUCT = '01900000-0000-7000-8000-000000000001';

const superAdmin = { role: Role.SUPER_ADMIN, storeId: null };
const storeAdmin = { role: Role.STORE_ADMIN, storeId: STORE_OWN };
const unassigned = { role: Role.STORE_ADMIN, storeId: null };

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();
const period = { name: 'Promo Akhir Tahun', startAt: iso(1), endAt: iso(10) };

const direct = { ...period, type: 'DIRECT', productId: PRODUCT, valueType: 'PERCENTAGE', value: 10 };
const minPurchase = { ...period, type: 'MIN_PURCHASE', valueType: 'PERCENTAGE', value: 10, minPurchase: 100_000, maxDiscount: 20_000 };
const buyXGetY = { ...period, type: 'BUY_X_GET_Y', productId: PRODUCT };

/** Field yang error, mis. ['value']. */
function errorFields(schema: z.ZodType, input: unknown) {
  const result = schema.safeParse(input);
  assert.equal(result.success, false, 'seharusnya gagal validasi');
  return Object.keys(z.flattenError(result.error!).fieldErrors);
}

function assertStatus(fn: () => unknown, status: number) {
  assert.throws(fn, (err) => err instanceof AppError && err.status === status);
}

describe('discountRulesSchema: DIRECT', () => {
  it('persen valid', () => {
    assert.equal(discountRulesSchema.safeParse(direct).success, true);
  });

  it('persen > 100 → error value', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, value: 101 }), ['value']);
  });

  it('nominal boleh > 100 (dicek terhadap harga di service)', () => {
    assert.equal(discountRulesSchema.safeParse({ ...direct, valueType: 'NOMINAL', value: 5000 }).success, true);
  });

  it('tanpa produk → error productId', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, productId: undefined }), ['productId']);
  });

  it('tanpa valueType → error valueType', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, valueType: undefined }), ['valueType']);
  });

  it('field milik tipe lain dibuang', () => {
    const result = discountRulesSchema.parse({ ...direct, minPurchase: 5000, buyQty: 2 });
    assert.equal('minPurchase' in result, false);
    assert.equal('buyQty' in result, false);
  });

  it('nilai berupa string → error (body JSON tanpa coerce)', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, value: '10' }), ['value']);
  });

  it('nilai pecahan atau 0 → error value', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, value: 1.5 }), ['value']);
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, value: 0 }), ['value']);
  });
});

describe('discountRulesSchema: MIN_PURCHASE', () => {
  it('persen dengan maks potongan valid, tanpa produk', () => {
    const result = discountRulesSchema.parse({ ...minPurchase, productId: PRODUCT });
    assert.equal('productId' in result, false);
  });

  it('persen tanpa maks potongan → error maxDiscount', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...minPurchase, maxDiscount: undefined }), ['maxDiscount']);
  });

  it('nominal dengan maks potongan → error maxDiscount', () => {
    assert.deepEqual(
      errorFields(discountRulesSchema, { ...minPurchase, valueType: 'NOMINAL', value: 10_000 }),
      ['maxDiscount'],
    );
  });

  it('nominal > minimal belanja → error value', () => {
    const input = { ...minPurchase, valueType: 'NOMINAL', value: 150_000, maxDiscount: null };
    assert.deepEqual(errorFields(discountRulesSchema, input), ['value']);
  });

  it('nominal = minimal belanja → boleh', () => {
    const input = { ...minPurchase, valueType: 'NOMINAL', value: 100_000, maxDiscount: null };
    assert.equal(discountRulesSchema.safeParse(input).success, true);
  });

  it('tanpa minimal belanja → error minPurchase', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...minPurchase, minPurchase: undefined }), ['minPurchase']);
  });
});

describe('discountRulesSchema: BUY_X_GET_Y', () => {
  it('default beli 1 gratis 1', () => {
    const result = discountRulesSchema.parse(buyXGetY);
    assert.equal(result.type, DiscountType.BUY_X_GET_Y);
    if (result.type === DiscountType.BUY_X_GET_Y) {
      assert.equal(result.buyQty, 1);
      assert.equal(result.freeQty, 1);
    }
  });

  it('beli 2 gratis 1 valid', () => {
    assert.equal(discountRulesSchema.safeParse({ ...buyXGetY, buyQty: 2, freeQty: 1 }).success, true);
  });

  it('jumlah 0 atau > 100 → error', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...buyXGetY, buyQty: 0 }), ['buyQty']);
    assert.deepEqual(errorFields(discountRulesSchema, { ...buyXGetY, freeQty: 101 }), ['freeQty']);
  });

  it('valueType / value dibuang', () => {
    const result = discountRulesSchema.parse({ ...buyXGetY, valueType: 'PERCENTAGE', value: 10 });
    assert.equal('value' in result, false);
  });
});

describe('discountRulesSchema: tipe & periode', () => {
  it('tipe tidak dikenal → error type', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...period, type: 'FOO' }), ['type']);
  });

  it('tanggal berakhir ≤ tanggal mulai → error endAt', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, endAt: direct.startAt }), ['endAt']);
  });

  it(`periode > ${DISCOUNT_MAX_DAYS} hari → error endAt`, () => {
    const input = { ...direct, startAt: iso(1), endAt: iso(DISCOUNT_MAX_DAYS + 2) };
    assert.deepEqual(errorFields(discountRulesSchema, input), ['endAt']);
  });

  it('tanggal tanpa zona waktu → error startAt', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, startAt: '2027-01-01T10:00:00' }), ['startAt']);
  });

  it('tanggal dengan +07:00 dibaca sebagai waktu UTC yang benar', () => {
    const result = discountRulesSchema.parse({
      ...direct,
      startAt: '2099-01-01T07:00:00+07:00',
      endAt: '2099-01-02T00:00:00Z',
    });
    assert.equal(result.startAt.toISOString(), '2099-01-01T00:00:00.000Z');
  });

  it('error dasar tidak memicu aturan lintas field (tanggal masih string)', () => {
    assert.deepEqual(errorFields(discountRulesSchema, { ...direct, value: 500, endAt: 'besok' }), ['endAt']);
  });
});

describe('createDiscountSchema', () => {
  it('diskon yang sudah berakhir → error endAt', () => {
    assert.deepEqual(errorFields(createDiscountSchema, { ...direct, startAt: iso(-10), endAt: iso(-1) }), ['endAt']);
  });

  it('mulai di masa lalu tapi masih berjalan → boleh', () => {
    assert.equal(createDiscountSchema.safeParse({ ...direct, startAt: iso(-1), endAt: iso(5) }).success, true);
  });

  it('storeId ikut diteruskan; isActive default true', () => {
    const result = createDiscountSchema.parse({ ...direct, storeId: STORE_OWN });
    assert.equal(result.storeId, STORE_OWN);
    assert.equal(result.isActive, true);
  });
});

describe('updateDiscountSchema', () => {
  it('body kosong → "Tidak ada data yang diubah"', () => {
    const result = updateDiscountSchema.safeParse({});
    assert.equal(result.success, false);
    assert.equal(z.flattenError(result.error!).formErrors[0], 'Tidak ada data yang diubah');
  });

  it('mengirim type atau storeId → error per field', () => {
    assert.deepEqual(errorFields(updateDiscountSchema, { type: 'DIRECT', storeId: STORE_OTHER }).sort(), [
      'storeId',
      'type',
    ]);
  });

  it('maxDiscount null = kosongkan', () => {
    assert.equal(updateDiscountSchema.parse({ maxDiscount: null }).maxDiscount, null);
  });

  it('endAt di masa lalu → error endAt', () => {
    assert.deepEqual(errorFields(updateDiscountSchema, { endAt: iso(-1) }), ['endAt']);
  });
});

describe('listDiscountsQuerySchema', () => {
  it('filter kosong dari form GET dianggap tidak diisi', () => {
    const result = listDiscountsQuerySchema.parse({ storeId: '', type: '', status: '', search: '' });
    assert.equal(result.storeId, undefined);
    assert.equal(result.type, undefined);
    assert.equal(result.status, undefined);
    assert.equal(result.search, undefined);
  });

  it('status / tipe tidak valid → error', () => {
    assert.deepEqual(errorFields(listDiscountsQuerySchema, { status: 'foo' }), ['status']);
    assert.deepEqual(errorFields(listDiscountsQuerySchema, { type: 'FOO' }), ['type']);
  });
});

describe('scope toko', () => {
  it('pickDiscountStoreId: super admin wajib memilih → 400 di storeId', () => {
    assert.throws(
      () => pickDiscountStoreId(superAdmin),
      (err) => err instanceof AppError && err.status === 400 && 'storeId' in (err.details as object),
    );
  });

  it('pickDiscountStoreId: super admin bebas memilih toko', () => {
    assert.equal(pickDiscountStoreId(superAdmin, STORE_OTHER), STORE_OTHER);
  });

  it('pickDiscountStoreId: store admin selalu tokonya', () => {
    assert.equal(pickDiscountStoreId(storeAdmin), STORE_OWN);
    assert.equal(pickDiscountStoreId(storeAdmin, STORE_OWN), STORE_OWN);
  });

  it('pickDiscountStoreId: store admin memilih toko lain atau belum punya toko → 403', () => {
    assertStatus(() => pickDiscountStoreId(storeAdmin, STORE_OTHER), 403);
    assertStatus(() => pickDiscountStoreId(unassigned), 403);
  });

  it('scopeStoreFilter: super admin tanpa pilihan = semua toko', () => {
    assert.equal(scopeStoreFilter(superAdmin), undefined);
    assert.equal(scopeStoreFilter(superAdmin, STORE_OTHER), STORE_OTHER);
  });

  it('scopeStoreFilter: store admin terkunci ke tokonya', () => {
    assert.equal(scopeStoreFilter(storeAdmin), STORE_OWN);
    assertStatus(() => scopeStoreFilter(storeAdmin, STORE_OTHER), 403);
  });
});

describe('discountStatus', () => {
  const now = new Date('2027-06-01T00:00:00Z');
  const at = (days: number) => new Date(now.getTime() + days * DAY);

  it('aktif, terjadwal, berakhir, nonaktif', () => {
    assert.equal(discountStatus({ isActive: true, startAt: at(-1), endAt: at(1) }, now), 'active');
    assert.equal(discountStatus({ isActive: true, startAt: at(1), endAt: at(2) }, now), 'scheduled');
    assert.equal(discountStatus({ isActive: true, startAt: at(-2), endAt: at(-1) }, now), 'expired');
    assert.equal(discountStatus({ isActive: false, startAt: at(-1), endAt: at(1) }, now), 'inactive');
  });

  it('sudah lewat tetap "expired" walau nonaktif', () => {
    assert.equal(discountStatus({ isActive: false, startAt: at(-2), endAt: at(-1) }, now), 'expired');
  });

  it('batas: endAt = sekarang → expired; startAt = sekarang → active', () => {
    assert.equal(discountStatus({ isActive: true, startAt: at(-1), endAt: now }, now), 'expired');
    assert.equal(discountStatus({ isActive: true, startAt: now, endAt: at(1) }, now), 'active');
  });
});

describe('toDiscountColumns', () => {
  it('DIRECT: kolom tipe lain null', () => {
    const cols = toDiscountColumns(discountRulesSchema.parse(direct));
    assert.equal(cols.productId, PRODUCT);
    assert.equal(cols.value, 10);
    assert.equal(cols.minPurchase, null);
    assert.equal(cols.buyQty, null);
  });

  it('MIN_PURCHASE: productId null, maxDiscount dipertahankan untuk persen', () => {
    const cols = toDiscountColumns(discountRulesSchema.parse(minPurchase));
    assert.equal(cols.productId, null);
    assert.equal(cols.maxDiscount, 20_000);
  });

  it('BUY_X_GET_Y: valueType & value null', () => {
    const cols = toDiscountColumns(discountRulesSchema.parse({ ...buyXGetY, buyQty: 2 }));
    assert.equal(cols.valueType, null);
    assert.equal(cols.value, null);
    assert.equal(cols.buyQty, 2);
    assert.equal(cols.freeQty, 1);
  });
});

describe('mergeForValidation', () => {
  const stored = {
    type: DiscountType.MIN_PURCHASE,
    name: 'Belanja Hemat',
    productId: null,
    valueType: ValueType.PERCENTAGE,
    value: 10,
    minPurchase: 100_000,
    maxDiscount: 20_000,
    buyQty: null,
    freeQty: null,
    startAt: new Date(Date.now() + DAY),
    endAt: new Date(Date.now() + 10 * DAY),
    isActive: true,
  };

  it('tipe tetap dari data lama; null dari DB jadi undefined', () => {
    const merged = mergeForValidation(stored, { name: 'Baru' });
    assert.equal(merged.type, DiscountType.MIN_PURCHASE);
    assert.equal(merged.name, 'Baru');
    assert.equal(merged.productId, undefined);
    assert.equal(merged.maxDiscount, 20_000);
    assert.equal(discountRulesSchema.safeParse(merged).success, true);
  });

  it('beralih ke nominal tanpa maxDiscount → maks potongan lama dikosongkan', () => {
    const merged = mergeForValidation(stored, { valueType: ValueType.NOMINAL, value: 15_000 });
    assert.equal(merged.maxDiscount, null);
    assert.equal(discountRulesSchema.safeParse(merged).success, true);
  });

  it('kosongkan maxDiscount pada diskon persen → aturan per tipe menolak', () => {
    const merged = mergeForValidation(stored, { maxDiscount: null });
    assert.deepEqual(errorFields(discountRulesSchema, merged), ['maxDiscount']);
  });

  it('BUY_X_GET_Y: ubah buyQty, freeQty tetap dari data lama', () => {
    const bxgy = { ...stored, type: DiscountType.BUY_X_GET_Y, productId: PRODUCT, valueType: null, value: null,
      minPurchase: null, maxDiscount: null, buyQty: 1, freeQty: 1 };
    const result = discountRulesSchema.parse(mergeForValidation(bxgy, { buyQty: 3 }));
    assert.equal(result.type, DiscountType.BUY_X_GET_Y);
    if (result.type === DiscountType.BUY_X_GET_Y) {
      assert.equal(result.buyQty, 3);
      assert.equal(result.freeQty, 1);
    }
  });

  it('ubah tanggal: Date dari PATCH dikembalikan ke ISO string', () => {
    const endAt = new Date(Date.now() + 20 * DAY);
    assert.equal(mergeForValidation(stored, { endAt }).endAt, endAt.toISOString());
  });
});

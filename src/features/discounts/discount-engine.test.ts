import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AppliedKind, DiscountType, ValueType, VoucherScope } from '@prisma/client';
import {
  type EngineDiscount,
  type EngineVoucher,
  VoucherNotApplicableError,
  calcVoucherAmount,
  calculateCheckout,
  directDiscountPerUnit,
  freeUnits,
  minPurchaseAmount,
  pickOrderDiscount,
  priceLine,
  toProductDiscountSummary,
} from './discount-engine';

const PRODUCT_A = '01900000-0000-7000-8000-000000000001';
const PRODUCT_B = '01900000-0000-7000-8000-000000000002';
const END_AT = new Date('2027-01-01T00:00:00Z');

function discount(overrides: Partial<EngineDiscount>): EngineDiscount {
  return {
    id: '01900000-0000-7000-8000-0000000000d1',
    name: 'Promo',
    type: DiscountType.DIRECT,
    productId: PRODUCT_A,
    valueType: ValueType.PERCENTAGE,
    value: 10,
    minPurchase: null,
    maxDiscount: null,
    buyQty: null,
    freeQty: null,
    endAt: END_AT,
    ...overrides,
  };
}

const direct = (o: Partial<EngineDiscount> = {}) => discount({ type: DiscountType.DIRECT, ...o });
const bogo = (buyQty: number | null, freeQty: number | null, o: Partial<EngineDiscount> = {}) =>
  discount({ type: DiscountType.BUY_X_GET_Y, valueType: null, value: null, buyQty, freeQty, ...o });
const minPurchase = (o: Partial<EngineDiscount> = {}) =>
  discount({
    type: DiscountType.MIN_PURCHASE,
    productId: null,
    valueType: ValueType.PERCENTAGE,
    value: 10,
    minPurchase: 100_000,
    maxDiscount: 20_000,
    ...o,
  });

describe('directDiscountPerUnit', () => {
  it('persen dibulatkan ke bawah', () => {
    assert.equal(directDiscountPerUnit(15_999, direct()), 1_599);
  });

  it('persen 100% = seluruh harga', () => {
    assert.equal(directDiscountPerUnit(20_000, direct({ value: 100 })), 20_000);
  });

  it('nominal dibatasi harga (harga turun setelah diskon dibuat)', () => {
    assert.equal(directDiscountPerUnit(5_000, direct({ valueType: ValueType.NOMINAL, value: 8_000 })), 5_000);
  });

  it('nominal di bawah harga dipakai apa adanya', () => {
    assert.equal(directDiscountPerUnit(20_000, direct({ valueType: ValueType.NOMINAL, value: 2_500 })), 2_500);
  });

  it('data tidak lengkap → 0', () => {
    assert.equal(directDiscountPerUnit(20_000, direct({ value: null })), 0);
    assert.equal(directDiscountPerUnit(20_000, direct({ valueType: null })), 0);
  });
});

describe('freeUnits', () => {
  it('beli 1 gratis 1: q=1/2/3/4 → 0/1/1/2', () => {
    assert.deepEqual([1, 2, 3, 4].map((q) => freeUnits(q, 1, 1)), [0, 1, 1, 2]);
  });

  it('beli 2 gratis 1: q=2/3/5/6 → 0/1/1/2', () => {
    assert.deepEqual([2, 3, 5, 6].map((q) => freeUnits(q, 2, 1)), [0, 1, 1, 2]);
  });

  it('beli 1 gratis 2: q=3 → 2', () => {
    assert.equal(freeUnits(3, 1, 2), 2);
  });

  it('buy/free kosong atau 0 → 0', () => {
    assert.equal(freeUnits(4, null, 1), 0);
    assert.equal(freeUnits(4, 1, null), 0);
    assert.equal(freeUnits(4, 0, 1), 0);
  });
});

describe('priceLine', () => {
  const line = { productId: PRODUCT_A, unitPrice: 10_000, quantity: 3 };

  it('tanpa diskon → lineTotal = harga × jumlah', () => {
    assert.deepEqual(priceLine(line), { ...line, freeQuantity: 0, discountAmount: 0, lineTotal: 30_000, discount: null });
  });

  it('DIRECT 10% × 3', () => {
    const result = priceLine(line, direct());
    assert.equal(result.discountAmount, 3_000);
    assert.equal(result.lineTotal, 27_000);
    assert.deepEqual(result.discount, {
      discountId: direct().id,
      userVoucherId: null,
      kind: AppliedKind.DIRECT,
      name: 'Promo',
      amount: 3_000,
      productId: PRODUCT_A,
    });
  });

  it('BUY_X_GET_Y 1+1, q=3 → 1 gratis', () => {
    const result = priceLine(line, bogo(1, 1));
    assert.equal(result.freeQuantity, 1);
    assert.equal(result.discountAmount, 10_000);
    assert.equal(result.lineTotal, 20_000);
    assert.equal(result.discount?.kind, AppliedKind.BUY_X_GET_Y);
  });

  it('BUY_X_GET_Y belum memenuhi (q=1) → tanpa potongan dan tanpa catatan', () => {
    const result = priceLine({ ...line, quantity: 1 }, bogo(1, 1));
    assert.equal(result.discountAmount, 0);
    assert.equal(result.discount, null);
  });

  it('diskon milik produk lain diabaikan', () => {
    const result = priceLine(line, direct({ productId: PRODUCT_B }));
    assert.equal(result.discountAmount, 0);
    assert.equal(result.discount, null);
  });

  it('MIN_PURCHASE tidak berlaku per baris', () => {
    const result = priceLine(line, minPurchase({ productId: PRODUCT_A }));
    assert.equal(result.discountAmount, 0);
  });
});

describe('minPurchaseAmount', () => {
  it('kurang 1 rupiah dari minimal → 0', () => {
    assert.equal(minPurchaseAmount(99_999, minPurchase()), 0);
  });

  it('tepat di minimal → berlaku', () => {
    assert.equal(minPurchaseAmount(100_000, minPurchase()), 10_000);
  });

  it('persen dibatasi maks potongan', () => {
    assert.equal(minPurchaseAmount(500_000, minPurchase()), 20_000);
  });

  it('persen tepat di maks potongan', () => {
    assert.equal(minPurchaseAmount(200_000, minPurchase()), 20_000);
  });

  it('nominal', () => {
    const d = minPurchase({ valueType: ValueType.NOMINAL, value: 15_000, maxDiscount: null });
    assert.equal(minPurchaseAmount(100_000, d), 15_000);
  });

  it('persen tanpa maks potongan (data lama) tidak crash', () => {
    assert.equal(minPurchaseAmount(500_000, minPurchase({ maxDiscount: null })), 50_000);
  });
});

describe('pickOrderDiscount', () => {
  const small = minPurchase({ id: 'a', name: 'Kecil', valueType: ValueType.NOMINAL, value: 10_000, maxDiscount: null });
  const big = minPurchase({ id: 'b', name: 'Besar', valueType: ValueType.NOMINAL, value: 15_000, maxDiscount: null });

  it('memilih potongan terbesar', () => {
    assert.equal(pickOrderDiscount(150_000, [small, big])?.discountId, 'b');
  });

  it('seri → id terkecil (urutan input tidak berpengaruh)', () => {
    const twin = { ...small, id: '0', name: 'Kembar' };
    assert.equal(pickOrderDiscount(150_000, [small, twin])?.discountId, '0');
    assert.equal(pickOrderDiscount(150_000, [twin, small])?.discountId, '0');
  });

  it('tidak ada yang memenuhi → null', () => {
    assert.equal(pickOrderDiscount(50_000, [small, big]), null);
  });

  it('hasil tingkat pesanan', () => {
    assert.deepEqual(pickOrderDiscount(150_000, [big]), {
      discountId: 'b',
      userVoucherId: null,
      kind: AppliedKind.MIN_PURCHASE,
      name: 'Besar',
      amount: 15_000,
      productId: null,
    });
  });
});

describe('calculateCheckout', () => {
  it('keranjang kosong → semua 0', () => {
    assert.deepEqual(calculateCheckout({ lines: [], productDiscounts: new Map(), orderDiscounts: [minPurchase()] }), {
      items: [],
      subtotal: 0,
      itemDiscountTotal: 0,
      orderDiscount: null,
      voucherDiscount: null,
      discountTotal: 0,
      shippingCost: 0,
      shippingDiscount: 0,
      total: 0,
      applied: [],
    });
  });

  it('diskon produk + MIN_PURCHASE + ongkir', () => {
    const result = calculateCheckout({
      lines: [
        { productId: PRODUCT_A, unitPrice: 50_000, quantity: 2 }, // DIRECT 10% → 90.000
        { productId: PRODUCT_B, unitPrice: 30_000, quantity: 2 }, // BOGO 1+1 → 30.000
      ],
      productDiscounts: new Map([
        [PRODUCT_A, direct()],
        [PRODUCT_B, bogo(1, 1, { id: 'bogo', productId: PRODUCT_B })],
      ]),
      orderDiscounts: [minPurchase()],
      shippingCost: 10_000,
    });

    assert.equal(result.subtotal, 160_000);
    assert.equal(result.itemDiscountTotal, 40_000);
    // 10% dari 120.000 = 12.000, di bawah maks 20.000.
    assert.equal(result.orderDiscount?.amount, 12_000);
    assert.equal(result.discountTotal, 52_000);
    assert.equal(result.total, 160_000 - 52_000 + 10_000);
    assert.deepEqual(
      result.applied.map((a) => a.kind),
      [AppliedKind.DIRECT, AppliedKind.BUY_X_GET_Y, AppliedKind.MIN_PURCHASE],
    );
  });

  it('MIN_PURCHASE dihitung dari subtotal setelah diskon produk', () => {
    const result = calculateCheckout({
      lines: [{ productId: PRODUCT_A, unitPrice: 100_000, quantity: 1 }], // kotor 100.000, bersih 90.000
      productDiscounts: new Map([[PRODUCT_A, direct()]]),
      orderDiscounts: [minPurchase()],
    });
    assert.equal(result.orderDiscount, null);
    assert.equal(result.total, 90_000);
  });

  it('total tidak pernah negatif', () => {
    const result = calculateCheckout({
      lines: [{ productId: PRODUCT_A, unitPrice: 10_000, quantity: 1 }],
      productDiscounts: new Map([[PRODUCT_A, direct({ value: 100 })]]),
      orderDiscounts: [],
    });
    assert.equal(result.total, 0);
  });

  it('urutan items mengikuti input', () => {
    const result = calculateCheckout({
      lines: [
        { productId: PRODUCT_B, unitPrice: 1_000, quantity: 1 },
        { productId: PRODUCT_A, unitPrice: 2_000, quantity: 1 },
      ],
      productDiscounts: new Map(),
      orderDiscounts: [],
    });
    assert.deepEqual(result.items.map((i) => i.productId), [PRODUCT_B, PRODUCT_A]);
  });
});

describe('toProductDiscountSummary', () => {
  it('DIRECT → finalPrice setelah potongan', () => {
    assert.equal(toProductDiscountSummary(20_000, direct())?.finalPrice, 18_000);
  });

  it('BUY_X_GET_Y → finalPrice = harga asli', () => {
    const summary = toProductDiscountSummary(20_000, bogo(1, 1));
    assert.equal(summary?.finalPrice, 20_000);
    assert.equal(summary?.buyQty, 1);
  });

  it('MIN_PURCHASE atau tanpa diskon → null', () => {
    assert.equal(toProductDiscountSummary(20_000, minPurchase()), null);
    assert.equal(toProductDiscountSummary(20_000, undefined), null);
  });
});

describe('voucher', () => {
  const voucher = (o: Partial<EngineVoucher> = {}): EngineVoucher => ({
    userVoucherId: 'uv-1',
    name: 'Voucher',
    scope: VoucherScope.ORDER_TOTAL,
    valueType: ValueType.NOMINAL,
    value: 10_000,
    maxDiscount: null,
    minPurchase: null,
    productId: null,
    ...o,
  });
  const lineA = { productId: PRODUCT_A, unitPrice: 50_000, quantity: 2 }; // 100.000
  const calc = (v: EngineVoucher, shippingCost = 0, lines = [lineA]) =>
    calculateCheckout({ lines, productDiscounts: new Map(), orderDiscounts: [], shippingCost, voucher: v });

  it('SHIPPING 50% maks 10.000, ongkir 30.000 → potong ongkir 10.000', () => {
    const r = calc(voucher({ scope: VoucherScope.SHIPPING, valueType: ValueType.PERCENTAGE, value: 50, maxDiscount: 10_000 }), 30_000);
    assert.equal(r.shippingDiscount, 10_000);
    assert.equal(r.discountTotal, 0);
    assert.equal(r.total, 100_000 + 30_000 - 10_000);
    assert.equal(r.voucherDiscount?.kind, AppliedKind.VOUCHER_SHIPPING);
    assert.equal(r.voucherDiscount?.productId, null);
  });

  it('SHIPPING nominal > ongkir → dibatasi ongkir', () => {
    const r = calc(voucher({ scope: VoucherScope.SHIPPING, value: 50_000 }), 20_000);
    assert.equal(r.shippingDiscount, 20_000);
    assert.equal(r.total, 100_000);
  });

  it('SHIPPING tanpa ongkir → tidak berlaku', () => {
    assert.throws(() => calc(voucher({ scope: VoucherScope.SHIPPING })), VoucherNotApplicableError);
  });

  it('ORDER_TOTAL nominal > subtotal → dibatasi subtotal, total = ongkir', () => {
    const r = calc(voucher({ value: 500_000 }), 15_000);
    assert.equal(r.voucherDiscount?.amount, 100_000);
    assert.equal(r.discountTotal, 100_000);
    assert.equal(r.total, 15_000);
  });

  it('ORDER_TOTAL persen dihitung setelah diskon produk + MIN_PURCHASE, dibatasi maks', () => {
    const r = calculateCheckout({
      lines: [lineA],
      productDiscounts: new Map([[PRODUCT_A, direct()]]), // 100.000 → 90.000
      orderDiscounts: [minPurchase({ minPurchase: 50_000 })], // 10% → 9.000, sisa 81.000
      voucher: voucher({ valueType: ValueType.PERCENTAGE, value: 50, maxDiscount: 30_000 }),
    });
    assert.equal(r.voucherDiscount?.amount, 30_000); // 50% dari 81.000 = 40.500 → maks 30.000
    assert.equal(r.discountTotal, 10_000 + 9_000 + 30_000);
    assert.deepEqual(
      r.applied.map((a) => a.kind),
      [AppliedKind.DIRECT, AppliedKind.MIN_PURCHASE, AppliedKind.VOUCHER_TOTAL],
    );
    assert.equal(r.applied[2]?.userVoucherId, 'uv-1');
    assert.equal(r.applied[2]?.discountId, null);
  });

  it('PRODUCT dari lineTotal produknya', () => {
    const lineB = { productId: PRODUCT_B, unitPrice: 5_000, quantity: 1 };
    const r = calc(voucher({ scope: VoucherScope.PRODUCT, productId: PRODUCT_B, value: 8_000 }), 0, [lineA, lineB]);
    assert.equal(r.voucherDiscount?.amount, 5_000);
    assert.equal(r.voucherDiscount?.kind, AppliedKind.VOUCHER_PRODUCT);
    assert.equal(r.voucherDiscount?.productId, PRODUCT_B);
  });

  it('PRODUCT tidak di keranjang → VoucherNotApplicableError', () => {
    assert.throws(
      () => calc(voucher({ scope: VoucherScope.PRODUCT, productId: PRODUCT_B })),
      (err) => err instanceof VoucherNotApplicableError && /tidak ada di keranjang/.test(err.reason),
    );
  });

  it('minimal belanja: tepat batas berlaku, kurang 1 tidak', () => {
    assert.equal(calc(voucher({ minPurchase: 100_000 })).voucherDiscount?.amount, 10_000);
    assert.throws(() => calc(voucher({ minPurchase: 100_001 })), VoucherNotApplicableError);
  });

  it('minimal belanja dibandingkan dengan subtotal setelah diskon produk', () => {
    const items = [priceLine(lineA, direct())]; // 90.000
    assert.deepEqual(
      calcVoucherAmount(voucher({ minPurchase: 95_000 }), {
        items,
        subtotalAfterItems: 90_000,
        subtotalAfterDiscounts: 90_000,
        shippingCost: 0,
      }),
      { reason: 'Minimal belanja Rp95.000 untuk voucher ini' },
    );
  });

  it('tanpa voucher → voucherDiscount null', () => {
    const r = calculateCheckout({ lines: [lineA], productDiscounts: new Map(), orderDiscounts: [] });
    assert.equal(r.voucherDiscount, null);
  });
});

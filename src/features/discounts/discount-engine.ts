import { AppliedKind, DiscountType, ValueType, VoucherScope } from '@prisma/client';

// FEATURE 2 - SPRINT 4: Mesin perhitungan diskon (fungsi murni, tanpa database).
// Dipakai katalog, pratinjau checkout, dan pembuatan order (Fitur 3) supaya hasilnya selalu sama.
// Semua nilai dalam Rupiah bulat; persen dibulatkan ke bawah. Panduan: ./README.md

/** Kolom diskon yang dibutuhkan mesin (subset model Discount). */
export type EngineDiscount = {
  id: string;
  name: string;
  type: DiscountType;
  productId: string | null;
  valueType: ValueType | null;
  value: number | null;
  minPurchase: number | null;
  maxDiscount: number | null;
  buyQty: number | null;
  freeQty: number | null;
  endAt: Date;
};

export type CheckoutLine = { productId: string; unitPrice: number; quantity: number };

/** Satu potongan yang dicatat ke `order_discounts`. */
export type AppliedDiscount = {
  /** Diskon yang dipakai; null untuk voucher. */
  discountId: string | null;
  /** Voucher milik user yang dipakai; null untuk diskon. */
  userVoucherId: string | null;
  kind: AppliedKind;
  name: string;
  amount: number;
  /** null untuk potongan tingkat pesanan (MIN_PURCHASE, voucher total belanja / ongkir). */
  productId: string | null;
};

export type PricedLine = CheckoutLine & {
  /** Unit gratis dari BUY_X_GET_Y; sudah termasuk di `quantity`. */
  freeQuantity: number;
  /** Total potongan baris, bukan per unit. */
  discountAmount: number;
  /** unitPrice * quantity - discountAmount */
  lineTotal: number;
  discount: AppliedDiscount | null;
};

export type CheckoutCalculation = {
  items: PricedLine[];
  /** Σ unitPrice * quantity (harga kotor) → Order.subtotal */
  subtotal: number;
  /** Σ discountAmount semua baris */
  itemDiscountTotal: number;
  /** MIN_PURCHASE yang terpilih. */
  orderDiscount: AppliedDiscount | null;
  /** Voucher yang dipakai (scope apa pun). */
  voucherDiscount: AppliedDiscount | null;
  /** itemDiscountTotal + orderDiscount + voucher non-ongkir → Order.discountTotal */
  discountTotal: number;
  shippingCost: number;
  /** Potongan ongkos kirim (voucher SHIPPING). */
  shippingDiscount: number;
  /** subtotal - discountTotal + shippingCost - shippingDiscount, minimal 0 → Order.total */
  total: number;
  /** Semua potongan yang dicatat ke order_discounts: item, tingkat pesanan, lalu voucher. */
  applied: AppliedDiscount[];
};

/** Potongan per unit untuk DIRECT. Nominal dibatasi harga, karena harga bisa turun setelah diskon dibuat. */
export function directDiscountPerUnit(unitPrice: number, d: Pick<EngineDiscount, 'valueType' | 'value'>): number {
  if (d.value == null || d.valueType == null || d.value <= 0 || unitPrice <= 0) return 0;
  if (d.valueType === ValueType.PERCENTAGE) return Math.floor((unitPrice * Math.min(d.value, 100)) / 100);
  return Math.min(d.value, unitPrice);
}

/** Unit gratis BUY_X_GET_Y dari `quantity` (unit gratis termasuk di dalamnya). Beli 1 gratis 1, q=3 → 1. */
export function freeUnits(quantity: number, buyQty: number | null, freeQty: number | null): number {
  if (buyQty == null || freeQty == null || buyQty < 1 || freeQty < 1 || quantity <= 0) return 0;
  return Math.floor(quantity / (buyQty + freeQty)) * freeQty;
}

/** Harga satu baris keranjang dengan diskon produknya (DIRECT atau BUY_X_GET_Y). */
export function priceLine(line: CheckoutLine, discount?: EngineDiscount | null): PricedLine {
  const gross = line.unitPrice * line.quantity;
  let freeQuantity = 0;
  let discountAmount = 0;
  let kind: AppliedKind | null = null;

  if (discount && discount.productId === line.productId) {
    if (discount.type === DiscountType.DIRECT) {
      discountAmount = directDiscountPerUnit(line.unitPrice, discount) * line.quantity;
      kind = AppliedKind.DIRECT;
    } else if (discount.type === DiscountType.BUY_X_GET_Y) {
      freeQuantity = freeUnits(line.quantity, discount.buyQty, discount.freeQty);
      discountAmount = freeQuantity * line.unitPrice;
      kind = AppliedKind.BUY_X_GET_Y;
    }
  }

  const applied =
    kind && discountAmount > 0
      ? {
          discountId: discount!.id,
          userVoucherId: null,
          kind,
          name: discount!.name,
          amount: discountAmount,
          productId: line.productId,
        }
      : null;

  return { ...line, freeQuantity, discountAmount, lineTotal: gross - discountAmount, discount: applied };
}

/** Potongan MIN_PURCHASE untuk `base` (subtotal setelah diskon produk). 0 = tidak memenuhi syarat. */
export function minPurchaseAmount(
  base: number,
  d: Pick<EngineDiscount, 'valueType' | 'value' | 'minPurchase' | 'maxDiscount'>,
): number {
  if (d.value == null || d.valueType == null || d.minPurchase == null || d.value <= 0) return 0;
  if (base <= 0 || base < d.minPurchase) return 0;
  if (d.valueType === ValueType.PERCENTAGE) {
    return Math.min(Math.floor((base * Math.min(d.value, 100)) / 100), d.maxDiscount ?? Infinity, base);
  }
  return Math.min(d.value, base);
}

/** MIN_PURCHASE dengan potongan terbesar; bila seri, `id` terkecil. */
export function pickOrderDiscount(base: number, discounts: EngineDiscount[]): AppliedDiscount | null {
  const candidates = discounts
    .filter((d) => d.type === DiscountType.MIN_PURCHASE)
    .map((d) => ({ d, amount: minPurchaseAmount(base, d) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.d.id.localeCompare(b.d.id));

  const best = candidates[0];
  if (!best) return null;
  return {
    discountId: best.d.id,
    userVoucherId: null,
    kind: AppliedKind.MIN_PURCHASE,
    name: best.d.name,
    amount: best.amount,
    productId: null,
  };
}

// ==================== Voucher (FEATURE 2 - SPRINT 4) ====================

/** Kolom voucher yang dibutuhkan mesin (dari UserVoucher + Voucher). */
export type EngineVoucher = {
  userVoucherId: string;
  name: string;
  scope: VoucherScope;
  valueType: ValueType;
  value: number;
  maxDiscount: number | null;
  minPurchase: number | null;
  productId: string | null;
};

const VOUCHER_KIND: Record<VoucherScope, AppliedKind> = {
  PRODUCT: AppliedKind.VOUCHER_PRODUCT,
  ORDER_TOTAL: AppliedKind.VOUCHER_TOTAL,
  SHIPPING: AppliedKind.VOUCHER_SHIPPING,
};

/** Voucher tidak berlaku untuk keranjang ini. `reason` siap ditampilkan ke pembeli. */
export class VoucherNotApplicableError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = 'VoucherNotApplicableError';
  }
}

const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

/**
 * Potongan voucher, atau alasan tidak berlaku.
 * - `minPurchase` dibandingkan dengan subtotal setelah diskon produk.
 * - PRODUCT: dari `lineTotal` produk itu. ORDER_TOTAL: dari subtotal setelah semua diskon. SHIPPING: dari ongkir.
 * - Persen dibatasi `maxDiscount`; nominal dibatasi dasar potongannya.
 */
export function calcVoucherAmount(
  v: EngineVoucher,
  ctx: { items: PricedLine[]; subtotalAfterItems: number; subtotalAfterDiscounts: number; shippingCost: number },
): { amount: number } | { reason: string } {
  if (v.minPurchase != null && ctx.subtotalAfterItems < v.minPurchase) {
    return { reason: `Minimal belanja ${rupiah(v.minPurchase)} untuk voucher ini` };
  }

  let base: number;
  switch (v.scope) {
    case VoucherScope.PRODUCT: {
      const item = ctx.items.find((i) => i.productId === v.productId);
      if (!item) return { reason: 'Produk voucher tidak ada di keranjang' };
      // Tidak melebihi sisa tagihan belanja (MIN_PURCHASE sudah memotong sebagian).
      base = Math.min(item.lineTotal, ctx.subtotalAfterDiscounts);
      break;
    }
    case VoucherScope.ORDER_TOTAL:
      base = ctx.subtotalAfterDiscounts;
      break;
    case VoucherScope.SHIPPING:
      if (ctx.shippingCost <= 0) return { reason: 'Tidak ada ongkos kirim untuk dipotong' };
      base = ctx.shippingCost;
      break;
  }

  if (base <= 0 || v.value <= 0) return { reason: 'Tidak ada tagihan untuk dipotong voucher ini' };
  const amount =
    v.valueType === ValueType.PERCENTAGE
      ? Math.min(Math.floor((base * Math.min(v.value, 100)) / 100), v.maxDiscount ?? Infinity)
      : Math.min(v.value, base);
  return { amount };
}

export type CalculateCheckoutInput = {
  lines: CheckoutLine[];
  /** productId → diskon produk aktif (DIRECT / BUY_X_GET_Y). */
  productDiscounts: Map<string, EngineDiscount>;
  /** Diskon MIN_PURCHASE aktif di toko. */
  orderDiscounts: EngineDiscount[];
  shippingCost?: number;
  /** Voucher milik user yang ingin dipakai (maks satu per order). */
  voucher?: EngineVoucher | null;
};

/**
 * Hitung satu keranjang: diskon produk per baris, lalu satu MIN_PURCHASE dari subtotal setelah
 * diskon produk, lalu voucher (bila ada). Urutan `items` mengikuti `lines`.
 *
 * @throws VoucherNotApplicableError bila voucher tidak berlaku untuk keranjang ini.
 */
export function calculateCheckout({
  lines,
  productDiscounts,
  orderDiscounts,
  shippingCost = 0,
  voucher,
}: CalculateCheckoutInput): CheckoutCalculation {
  const items = lines.map((line) => priceLine(line, productDiscounts.get(line.productId)));
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const itemDiscountTotal = items.reduce((sum, i) => sum + i.discountAmount, 0);
  const subtotalAfterItems = subtotal - itemDiscountTotal;
  const orderDiscount = pickOrderDiscount(subtotalAfterItems, orderDiscounts);
  const subtotalAfterDiscounts = subtotalAfterItems - (orderDiscount?.amount ?? 0);

  let voucherDiscount: AppliedDiscount | null = null;
  if (voucher) {
    const result = calcVoucherAmount(voucher, { items, subtotalAfterItems, subtotalAfterDiscounts, shippingCost });
    if ('reason' in result) throw new VoucherNotApplicableError(result.reason);
    voucherDiscount = {
      discountId: null,
      userVoucherId: voucher.userVoucherId,
      kind: VOUCHER_KIND[voucher.scope],
      name: voucher.name,
      amount: result.amount,
      productId: voucher.scope === VoucherScope.PRODUCT ? voucher.productId : null,
    };
  }

  const isShippingVoucher = voucher?.scope === VoucherScope.SHIPPING;
  const shippingDiscount = isShippingVoucher ? (voucherDiscount?.amount ?? 0) : 0;
  const discountTotal =
    itemDiscountTotal + (orderDiscount?.amount ?? 0) + (isShippingVoucher ? 0 : (voucherDiscount?.amount ?? 0));

  const applied = [
    ...items.flatMap((i) => (i.discount ? [i.discount] : [])),
    ...(orderDiscount ? [orderDiscount] : []),
    ...(voucherDiscount ? [voucherDiscount] : []),
  ];

  return {
    items,
    subtotal,
    itemDiscountTotal,
    orderDiscount,
    voucherDiscount,
    discountTotal,
    shippingCost,
    shippingDiscount,
    total: Math.max(0, subtotal - discountTotal + shippingCost - shippingDiscount),
    applied,
  };
}

export type ProductDiscountSummary = {
  id: string;
  name: string;
  type: DiscountType;
  valueType: ValueType | null;
  value: number | null;
  buyQty: number | null;
  freeQty: number | null;
  endAt: Date;
  /** Harga per unit setelah diskon. BUY_X_GET_Y = harga asli. */
  finalPrice: number;
};

/** Ringkasan diskon untuk katalog / detail produk. null bila tidak ada diskon produk. */
export function toProductDiscountSummary(
  unitPrice: number,
  d: EngineDiscount | null | undefined,
): ProductDiscountSummary | null {
  if (!d || d.type === DiscountType.MIN_PURCHASE) return null;
  const finalPrice = d.type === DiscountType.DIRECT ? unitPrice - directDiscountPerUnit(unitPrice, d) : unitPrice;
  return {
    id: d.id,
    name: d.name,
    type: d.type,
    valueType: d.valueType,
    value: d.value,
    buyQty: d.buyQty,
    freeQty: d.freeQty,
    endAt: d.endAt,
    finalPrice,
  };
}

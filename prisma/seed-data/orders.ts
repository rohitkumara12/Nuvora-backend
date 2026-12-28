import { currentWibMonth, wibMonthStart } from '../../src/features/reports/report-period';

/**
 * Pesanan selesai palsu untuk menguji laporan penjualan (lihat ../seed-orders.ts).
 * Fungsi murni: angka acak berasal dari seed tetap, jadi input yang sama memberi hasil yang sama.
 */

export const SEED_ORDER_PREFIX = 'SEED-';
/** Bulan berjalan + 2 bulan sebelumnya. */
export const SEED_MONTHS = 3;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Bulan terakhir paling ramai, supaya grafik terlihat naik. */
const MONTH_FACTORS = [0.8, 1, 1.2];
const ORDER_DISCOUNT = 10_000;
const ORDER_DISCOUNT_MIN = 100_000;

export type SeedOrderProduct = { id: string; name: string; price: number; categoryId: number };
export type SeedOrderStore = { id: string; products: SeedOrderProduct[] };

export type SeedOrderItem = {
  productId: string;
  productName: string;
  categoryId: number;
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  discountAmount: number;
  lineTotal: number;
};

export type SeedOrder = {
  orderNumber: string;
  storeId: string;
  subtotal: number;
  discountTotal: number;
  shippingCost: number;
  shippingDiscount: number;
  total: number;
  createdAt: Date;
  paymentDeadline: Date;
  paidAt: Date;
  shippedAt: Date;
  confirmedAt: Date;
  items: SeedOrderItem[];
};

type Random = () => number;
type Period = { label: string; start: number; end: number; factor: number };

/** mulberry32: generator acak kecil dengan seed tetap. */
function createRandom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const between = (random: Random, min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const pad = (value: number, length: number) => String(value).padStart(length, '0');

/** Periode WIB dari yang terlama. Bulan berjalan dipotong di `now` supaya tidak ada tanggal di masa depan. */
function buildPeriods(now: Date): Period[] {
  const current = currentWibMonth(now);
  return Array.from({ length: SEED_MONTHS }, (_, i) => {
    const offset = current.month - (SEED_MONTHS - 1 - i);
    const start = wibMonthStart(current.year, offset);
    const monthEnd = wibMonthStart(current.year, offset + 1).getTime();
    const end = Math.min(monthEnd, now.getTime());
    const { year, month } = currentWibMonth(start);
    const elapsed = (end - start.getTime()) / (monthEnd - start.getTime());
    return { label: `${year}${pad(month, 2)}`, start: start.getTime(), end, factor: MONTH_FACTORS[i] * elapsed };
  });
}

function pickProducts(random: Random, products: SeedOrderProduct[]) {
  const pool = [...products];
  const count = Math.min(between(random, 1, 5), pool.length);
  return Array.from({ length: count }, () => pool.splice(between(random, 0, pool.length - 1), 1)[0]);
}

/** ±10% beli 2 gratis 1, ±30% diskon 10%, sisanya harga normal. */
function buildItem(random: Random, product: SeedOrderProduct): SeedOrderItem {
  const promo = random();
  const isFreeItem = promo < 0.1;
  const quantity = isFreeItem ? 3 : between(random, 1, 4);
  const percentDiscount = promo < 0.4 ? Math.floor(product.price * 0.1) * quantity : 0;
  const discountAmount = isFreeItem ? product.price : percentDiscount;
  return {
    productId: product.id,
    productName: product.name,
    categoryId: product.categoryId,
    quantity,
    freeQuantity: isFreeItem ? 1 : 0,
    unitPrice: product.price,
    discountAmount,
    lineTotal: product.price * quantity - discountAmount,
  };
}

function buildAmounts(random: Random, items: SeedOrderItem[]) {
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const itemDiscount = items.reduce((sum, i) => sum + i.discountAmount, 0);
  const hasOrderDiscount = random() < 0.2 && subtotal - itemDiscount >= ORDER_DISCOUNT_MIN;
  const discountTotal = itemDiscount + (hasOrderDiscount ? ORDER_DISCOUNT : 0);
  const shippingCost = between(random, 10, 25) * 1_000;
  const shippingDiscount = random() < 0.15 ? shippingCost : 0;
  const total = subtotal - discountTotal + shippingCost - shippingDiscount;
  return { subtotal, discountTotal, shippingCost, shippingDiscount, total };
}

/** Dibuat 2-5 hari sebelum selesai, dibayar dalam satu jam, dikirim sehari sebelum selesai. */
function buildDates(random: Random, { start, end }: Period) {
  const confirmed = start + Math.floor(random() * (end - start));
  const created = confirmed - between(random, 2, 5) * DAY_MS;
  return {
    createdAt: new Date(created),
    paymentDeadline: new Date(created + HOUR_MS),
    paidAt: new Date(created + HOUR_MS / 2),
    shippedAt: new Date(confirmed - DAY_MS),
    confirmedAt: new Date(confirmed),
  };
}

export function buildSeedOrders(stores: SeedOrderStore[], now: Date): SeedOrder[] {
  const random = createRandom(20_261_228);
  const periods = buildPeriods(now);
  return stores.flatMap((store, storeIndex) => {
    if (store.products.length === 0) return [];
    // Toko pertama paling ramai, supaya filter toko terlihat bedanya.
    const base = Math.max(10, 28 - 4 * storeIndex);
    return periods.flatMap((period) =>
      Array.from({ length: Math.max(1, Math.round(base * period.factor)) }, (_, i) => {
        const items = pickProducts(random, store.products).map((product) => buildItem(random, product));
        return {
          orderNumber: `${SEED_ORDER_PREFIX}${period.label}-${pad(storeIndex + 1, 2)}-${pad(i + 1, 3)}`,
          storeId: store.id,
          ...buildAmounts(random, items),
          ...buildDates(random, period),
          items,
        };
      }),
    );
  });
}

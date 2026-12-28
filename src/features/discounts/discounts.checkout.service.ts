import { DiscountType, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { statusWhere } from './discounts.admin.service';
import { PRODUCT_DISCOUNT_TYPES } from './discounts.schema';
import { unusableReason } from '../vouchers/voucher-usability';
import {
  type CheckoutCalculation,
  type EngineDiscount,
  type EngineVoucher,
  VoucherNotApplicableError,
  calculateCheckout,
} from './discount-engine';

// FEATURE 2 - SPRINT 4: Diskon untuk katalog dan checkout.
// Memuat harga & diskon aktif dari database, lalu menghitung dengan discount-engine.ts.
// Kontrak untuk Fitur 3 (order): ./README.md bagian "Kontrak untuk Fitur 3".

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

const engineDiscountSelect = {
  id: true,
  name: true,
  type: true,
  productId: true,
  valueType: true,
  value: true,
  minPurchase: true,
  maxDiscount: true,
  buyQty: true,
  freeQty: true,
  endAt: true,
} satisfies Prisma.DiscountSelect;

/** Sama dengan status "active" di halaman admin (discountStatus / statusWhere). */
function activeWhere(storeId: string, now: Date): Prisma.DiscountWhereInput {
  return { storeId, deletedAt: null, ...statusWhere('active', now) };
}

/**
 * Diskon produk aktif (DIRECT / BUY_X_GET_Y) per produk di satu toko.
 * Admin mencegah dua diskon produk aktif yang tumpang tindih; bila tetap ada, yang mulai paling akhir dipakai.
 */
export async function getActiveProductDiscounts(
  storeId: string,
  productIds: string[],
  now = new Date(),
  db: Db = prisma,
): Promise<Map<string, EngineDiscount>> {
  const result = new Map<string, EngineDiscount>();
  if (productIds.length === 0) return result;

  const discounts = await db.discount.findMany({
    where: { ...activeWhere(storeId, now), type: { in: [...PRODUCT_DISCOUNT_TYPES] }, productId: { in: productIds } },
    select: engineDiscountSelect,
    orderBy: [{ startAt: 'desc' }, { id: 'asc' }],
  });
  for (const discount of discounts) {
    if (discount.productId && !result.has(discount.productId)) result.set(discount.productId, discount);
  }
  return result;
}

/** Diskon MIN_PURCHASE aktif di satu toko. */
export async function getActiveOrderDiscounts(storeId: string, now = new Date(), db: Db = prisma) {
  return db.discount.findMany({
    where: { ...activeWhere(storeId, now), type: DiscountType.MIN_PURCHASE },
    select: engineDiscountSelect,
    orderBy: { id: 'asc' },
  });
}

const VOUCHER_UNUSABLE = 'Voucher tidak dapat dipakai';

const userVoucherSelect = {
  id: true,
  usedAt: true,
  expiresAt: true,
  voucher: {
    select: {
      name: true,
      scope: true,
      valueType: true,
      value: true,
      maxDiscount: true,
      minPurchase: true,
      productId: true,
      isActive: true,
      deletedAt: true,
      expiresAt: true,
      storeId: true,
    },
  },
} satisfies Prisma.UserVoucherSelect;

/**
 * Voucher milik `userId` yang masih bisa dipakai di toko ini: belum dipakai, belum kedaluwarsa,
 * vouchernya aktif, belum dihapus, dan berlaku untuk semua toko atau toko ini.
 * Voucher milik user lain dianggap tidak ada, supaya keberadaannya tidak bocor.
 *
 * @throws AppError 400 `details.userVoucherId` berisi alasannya bila tidak memenuhi.
 */
export async function loadUserVoucher(
  db: Db,
  params: { userId: string; userVoucherId: string; storeId: string; now: Date },
): Promise<EngineVoucher> {
  const { userId, userVoucherId, storeId, now } = params;
  const uv = await db.userVoucher.findFirst({ where: { id: userVoucherId, userId }, select: userVoucherSelect });
  if (!uv) throw AppError.badRequest(VOUCHER_UNUSABLE, { userVoucherId: ['Voucher tidak ditemukan'] });

  const reason = unusableReason(uv, storeId, now);
  if (reason) throw AppError.badRequest(VOUCHER_UNUSABLE, { userVoucherId: [reason] });

  const { name, scope, valueType, value, maxDiscount, minPurchase, productId } = uv.voucher;
  return { userVoucherId: uv.id, name, scope, valueType, value, maxDiscount, minPurchase, productId };
}

export type CheckoutItemInput = { productId: string; quantity: number };

export type CalculateOrderDiscountsInput = {
  storeId: string;
  items: CheckoutItemInput[];
  shippingCost?: number;
  /** Pembeli. Wajib bila `userVoucherId` diisi (voucher harus miliknya). */
  userId?: string;
  /** Voucher milik pembeli yang ingin dipakai (maks satu per order). */
  userVoucherId?: string;
  /** Untuk test / perhitungan ulang. Default: waktu server sekarang. */
  now?: Date;
};

/** Data produk untuk mengisi OrderItem (nama & kategori disalin ke pesanan). */
export type CheckoutProduct = { id: string; name: string; categoryId: number; price: number };

export type OrderDiscountCalculation = CheckoutCalculation & { products: CheckoutProduct[] };

/**
 * Hitung harga, diskon, dan total satu keranjang di satu toko. Harga selalu dari database.
 *
 * - Tanpa `db`: pakai koneksi biasa (pratinjau checkout).
 * - Dengan `tx` dari transaksi pembuatan order (Fitur 3): hasil konsisten dengan data yang disimpan.
 *   Hasil pratinjau tidak mengikat; order selalu menghitung ulang.
 *
 * @throws AppError 400 bila produk duplikat atau tidak aktif (`details.items`), atau voucher tidak bisa
 *   dipakai / tidak berlaku untuk keranjang ini (`details.userVoucherId`).
 * @throws AppError 404 bila toko tidak ditemukan / nonaktif.
 *
 * @example
 * const calc = await calculateOrderDiscounts(
 *   { storeId, items: [{ productId, quantity: 2 }], shippingCost, userId, userVoucherId },
 *   tx,
 * );
 * // calc.subtotal, calc.discountTotal, calc.total → Order; calc.items → OrderItem
 */
export async function calculateOrderDiscounts(
  input: CalculateOrderDiscountsInput,
  db: Db = prisma,
): Promise<OrderDiscountCalculation> {
  const now = input.now ?? new Date();
  const ids = input.items.map((i) => i.productId);
  if (new Set(ids).size !== ids.length) {
    const message = 'Produk di keranjang tidak boleh duplikat';
    throw AppError.badRequest(message, { items: [message] });
  }

  // Berurutan, bukan Promise.all: `db` bisa berupa transaksi (satu koneksi).
  const store = await db.store.findFirst({
    where: { id: input.storeId, isActive: true, deletedAt: null },
    select: { id: true },
  });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');

  const products = await db.product.findMany({
    where: { id: { in: ids }, isActive: true, deletedAt: null },
    select: { id: true, name: true, categoryId: true, price: true },
  });
  const productById = new Map(products.map((p) => [p.id, p]));
  const missing = ids.filter((id) => !productById.has(id));
  if (missing.length > 0) {
    const message = 'Produk tidak ditemukan atau tidak aktif';
    throw AppError.badRequest(message, { items: missing.map((id) => `${message}: ${id}`) });
  }

  const productDiscounts = await getActiveProductDiscounts(store.id, ids, now, db);
  const orderDiscounts = await getActiveOrderDiscounts(store.id, now, db);

  let voucher: EngineVoucher | null = null;
  if (input.userVoucherId) {
    // Bug pemanggil: voucher selalu milik user yang login.
    if (!input.userId) throw new Error('userId wajib diisi bila userVoucherId dipakai');
    voucher = await loadUserVoucher(db, {
      userId: input.userId,
      userVoucherId: input.userVoucherId,
      storeId: store.id,
      now,
    });
  }

  let calculation: CheckoutCalculation;
  try {
    calculation = calculateCheckout({
      lines: input.items.map((i) => ({
        productId: i.productId,
        unitPrice: productById.get(i.productId)!.price,
        quantity: i.quantity,
      })),
      productDiscounts,
      orderDiscounts,
      shippingCost: input.shippingCost ?? 0,
      voucher,
    });
  } catch (err) {
    if (err instanceof VoucherNotApplicableError) {
      throw AppError.badRequest(err.reason, { userVoucherId: [err.reason] });
    }
    throw err;
  }

  return { ...calculation, products: ids.map((id) => productById.get(id)!) };
}

/**
 * Baris `order_discounts` dari hasil perhitungan. Potongan item ditautkan ke OrderItem dengan produk yang sama;
 * potongan tingkat pesanan `orderItemId: null`. Potongan 0 dilewati.
 */
export function toOrderDiscountRows(
  orderId: string,
  calculation: Pick<CheckoutCalculation, 'applied'>,
  orderItems: { id: number; productId: string }[],
): Prisma.OrderDiscountCreateManyInput[] {
  const itemIdByProduct = new Map(orderItems.map((i) => [i.productId, i.id]));

  return calculation.applied
    .filter((a) => a.amount > 0)
    .map((a) => {
      let orderItemId: number | null = null;
      if (a.productId) {
        const id = itemIdByProduct.get(a.productId);
        // Bug pemanggil (item tidak dibuat), bukan kesalahan input user.
        if (id === undefined) throw new Error(`OrderItem untuk produk ${a.productId} tidak ditemukan`);
        orderItemId = id;
      }
      return {
        orderId,
        orderItemId,
        discountId: a.discountId,
        userVoucherId: a.userVoucherId,
        kind: a.kind,
        name: a.name,
        amount: a.amount,
      };
    });
}

/**
 * Simpan diskon yang dipakai sebuah pesanan ke `order_discounts`, supaya bisa dilaporkan.
 * Wajib dipanggil di transaksi yang sama dengan pembuatan order. Nama diskon disalin, jadi perubahan
 * atau penghapusan diskon tidak mengubah riwayat pesanan.
 * Voucher yang dipakai ditandai terpakai (`usedAt`, `usedOrderId`).
 *
 * @throws AppError 409 bila voucher sudah dipakai order lain (mis. dua checkout bersamaan) atau kedaluwarsa.
 * @returns jumlah baris yang disimpan
 *
 * @example
 * await recordOrderDiscounts(tx, { orderId: order.id, calculation: calc, orderItems: order.items });
 */
export async function recordOrderDiscounts(
  tx: Tx,
  params: {
    orderId: string;
    calculation: Pick<CheckoutCalculation, 'applied'>;
    orderItems: { id: number; productId: string }[];
  },
): Promise<number> {
  const rows = toOrderDiscountRows(params.orderId, params.calculation, params.orderItems);
  if (rows.length === 0) return 0;
  const { count } = await tx.orderDiscount.createMany({ data: rows });

  const userVoucherId = params.calculation.applied.find((a) => a.userVoucherId)?.userVoucherId;
  if (userVoucherId) {
    const now = new Date();
    // `usedAt: null` di where: hanya satu order yang bisa menandai voucher ini.
    const used = await tx.userVoucher.updateMany({
      where: { id: userVoucherId, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now, usedOrderId: params.orderId },
    });
    if (used.count === 0) throw AppError.conflict('Voucher sudah dipakai atau kedaluwarsa');
  }
  return count;
}

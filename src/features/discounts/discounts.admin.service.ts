import { DiscountType, Prisma, Role, ValueType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import {
  PRODUCT_DISCOUNT_TYPES,
  discountRulesSchema,
  type CreateDiscountInput,
  type DiscountRules,
  type DiscountStatus,
  type ListDiscountsQuery,
  type UpdateDiscountInput,
} from './discounts.schema';

// FEATURE 2 - SPRINT 3: Diskon admin
// Super admin: semua toko (wajib memilih toko saat membuat). Store admin: hanya tokonya sendiri.

type Actor = { id: string; role: Role; storeId: string | null };
type Tx = Prisma.TransactionClient;
type ScopeActor = Pick<Actor, 'role' | 'storeId'>;

const STORE_REQUIRED = 'Pilih toko';
const NO_STORE = 'Akun Anda belum ditugaskan ke toko';
const OTHER_STORE = 'Anda hanya dapat mengelola diskon toko Anda';
const OVERLAP_MESSAGE = 'Periode bertabrakan dengan diskon lain untuk produk ini';
/** DB remote kadang lambat; default 5 detik Prisma terlalu ketat untuk cek + tulis. */
const TX_OPTIONS = { timeout: 15_000 };

// ==================== Scope toko ====================

/** Toko tujuan saat menulis. Super admin wajib memilih; store admin selalu tokonya sendiri. */
export function pickDiscountStoreId(actor: ScopeActor, requested?: string): string {
  if (actor.role === Role.SUPER_ADMIN) {
    if (!requested) throw AppError.badRequest(STORE_REQUIRED, { storeId: [STORE_REQUIRED] });
    return requested;
  }
  if (!actor.storeId) throw AppError.forbidden(NO_STORE);
  if (requested && requested !== actor.storeId) throw AppError.forbidden(OTHER_STORE);
  return actor.storeId;
}

/** Filter toko saat membaca. Super admin tanpa pilihan = semua toko. */
export function scopeStoreFilter(actor: ScopeActor, requested?: string): string | undefined {
  if (actor.role === Role.SUPER_ADMIN) return requested;
  return pickDiscountStoreId(actor, requested);
}

// ==================== Status ====================

/** Status dihitung dari waktu server. Diskon yang sudah lewat tetap "expired" walau dinonaktifkan. */
export function discountStatus(
  discount: { isActive: boolean; startAt: Date; endAt: Date },
  now = new Date(),
): DiscountStatus {
  if (discount.endAt <= now) return 'expired';
  if (!discount.isActive) return 'inactive';
  return discount.startAt > now ? 'scheduled' : 'active';
}

/** Padanan `discountStatus` dalam bentuk filter Prisma. */
export function statusWhere(status: DiscountStatus, now: Date): Prisma.DiscountWhereInput {
  switch (status) {
    case 'expired':
      return { endAt: { lte: now } };
    case 'inactive':
      return { isActive: false, endAt: { gt: now } };
    case 'scheduled':
      return { isActive: true, startAt: { gt: now } };
    case 'active':
      return { isActive: true, startAt: { lte: now }, endAt: { gt: now } };
  }
}

// ==================== Kolom & gabungan data ====================

/** Kolom yang disimpan. Kolom yang tidak relevan untuk tipenya selalu `null`, supaya data bersih. */
export function toDiscountColumns(rules: DiscountRules) {
  const empty = {
    productId: null,
    valueType: null,
    value: null,
    minPurchase: null,
    maxDiscount: null,
    buyQty: null,
    freeQty: null,
  };
  const common = {
    name: rules.name,
    type: rules.type,
    startAt: rules.startAt,
    endAt: rules.endAt,
    isActive: rules.isActive,
  };

  switch (rules.type) {
    case DiscountType.DIRECT:
      return { ...empty, ...common, productId: rules.productId, valueType: rules.valueType, value: rules.value };
    case DiscountType.MIN_PURCHASE:
      return {
        ...empty,
        ...common,
        valueType: rules.valueType,
        value: rules.value,
        minPurchase: rules.minPurchase,
        maxDiscount: rules.valueType === ValueType.PERCENTAGE ? (rules.maxDiscount ?? null) : null,
      };
    case DiscountType.BUY_X_GET_Y:
      return { ...empty, ...common, productId: rules.productId, buyQty: rules.buyQty, freeQty: rules.freeQty };
  }
}

type StoredDiscount = {
  type: DiscountType;
  name: string;
  productId: string | null;
  valueType: ValueType | null;
  value: number | null;
  minPurchase: number | null;
  maxDiscount: number | null;
  buyQty: number | null;
  freeQty: number | null;
  startAt: Date;
  endAt: Date;
  isActive: boolean;
};

/**
 * Data lama + perubahan PATCH, dalam bentuk input `discountRulesSchema` (tanggal sebagai ISO string,
 * `null` dari database jadi `undefined`). Tipe selalu dari data lama.
 * Beralih ke nominal tanpa mengirim `maxDiscount` otomatis mengosongkan maks potongan yang lama.
 */
export function mergeForValidation(current: StoredDiscount, input: UpdateDiscountInput) {
  const pick = <K extends keyof StoredDiscount>(key: K) =>
    (input as Partial<StoredDiscount>)[key] !== undefined ? (input as Partial<StoredDiscount>)[key] : current[key];

  const maxDiscount =
    input.maxDiscount !== undefined
      ? input.maxDiscount
      : input.valueType === ValueType.NOMINAL
        ? null
        : current.maxDiscount;

  return {
    type: current.type,
    name: pick('name'),
    productId: pick('productId') ?? undefined,
    valueType: pick('valueType') ?? undefined,
    value: pick('value') ?? undefined,
    minPurchase: pick('minPurchase') ?? undefined,
    maxDiscount,
    buyQty: pick('buyQty') ?? undefined,
    freeQty: pick('freeQty') ?? undefined,
    startAt: (pick('startAt') as Date).toISOString(),
    endAt: (pick('endAt') as Date).toISOString(),
    isActive: pick('isActive'),
  };
}

// ==================== Query ====================

const discountSelect = {
  id: true,
  name: true,
  type: true,
  valueType: true,
  value: true,
  minPurchase: true,
  maxDiscount: true,
  buyQty: true,
  freeQty: true,
  startAt: true,
  endAt: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  productId: true,
  store: { select: { id: true, name: true } },
  product: { select: { id: true, name: true, slug: true, price: true } },
  createdBy: { select: { name: true, email: true } },
} satisfies Prisma.DiscountSelect;

type DiscountRow = Prisma.DiscountGetPayload<{ select: typeof discountSelect }>;

function toAdminDiscount({ createdBy, productId: _productId, ...discount }: DiscountRow, now = new Date()) {
  return { ...discount, status: discountStatus(discount, now), createdBy: createdBy.name ?? createdBy.email };
}

/** Diskon yang belum dihapus. Diskon toko lain untuk store admin = 404 (tidak membocorkan keberadaannya). */
async function findDiscountOrThrow(actor: Actor, id: string, db: Tx | typeof prisma = prisma) {
  const storeId = actor.role === Role.SUPER_ADMIN ? undefined : pickDiscountStoreId(actor);
  const discount = await db.discount.findFirst({
    where: { id, deletedAt: null, ...(storeId && { storeId }) },
    select: discountSelect,
  });
  if (!discount) throw AppError.notFound('Diskon tidak ditemukan');
  return discount;
}

async function assertStoreExists(tx: Tx, storeId: string) {
  const store = await tx.store.findFirst({ where: { id: storeId, deletedAt: null }, select: { id: true } });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');
}

/** Produk harus ada; potongan nominal DIRECT harus lebih kecil dari harga produk. */
async function assertProductValid(tx: Tx, rules: DiscountRules) {
  if (rules.type === DiscountType.MIN_PURCHASE) return;

  const product = await tx.product.findFirst({
    where: { id: rules.productId, deletedAt: null },
    select: { price: true },
  });
  if (!product) throw AppError.badRequest('Produk tidak ditemukan', { productId: ['Produk tidak ditemukan'] });

  if (rules.type === DiscountType.DIRECT && rules.valueType === ValueType.NOMINAL && rules.value >= product.price) {
    const message = `Potongan harus lebih kecil dari harga produk (Rp ${product.price.toLocaleString('id-ID')})`;
    throw AppError.badRequest(message, { value: [message] });
  }
}

/**
 * Satu produk di satu toko hanya boleh punya satu diskon produk aktif di periode yang sama.
 * Advisory lock per toko + produk mencegah dua request bersamaan lolos cek yang sama.
 */
async function assertNoOverlap(tx: Tx, storeId: string, rules: DiscountRules, exceptId?: string) {
  if (rules.type === DiscountType.MIN_PURCHASE || !rules.isActive) return;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`discount:${storeId}:${rules.productId}`}, 0))`;

  const clash = await tx.discount.findFirst({
    where: {
      storeId,
      productId: rules.productId,
      deletedAt: null,
      isActive: true,
      type: { in: [...PRODUCT_DISCOUNT_TYPES] },
      startAt: { lt: rules.endAt },
      endAt: { gt: rules.startAt },
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { name: true },
  });
  if (clash) {
    throw AppError.conflict(`Produk ini sudah punya diskon "${clash.name}" di periode yang sama`, {
      startAt: [OVERLAP_MESSAGE],
      endAt: [OVERLAP_MESSAGE],
    });
  }
}

// ==================== CRUD ====================

// FEATURE 2 - SPRINT 3: Daftar diskon
export async function listDiscounts(actor: Actor, query: ListDiscountsQuery) {
  const now = new Date();
  const storeId = scopeStoreFilter(actor, query.storeId);

  const filters: Prisma.DiscountWhereInput[] = [];
  if (storeId) filters.push({ storeId });
  if (query.type) filters.push({ type: query.type });
  if (query.status) filters.push(statusWhere(query.status, now));
  if (query.search) {
    filters.push({
      OR: [
        { name: { contains: query.search, mode: 'insensitive' } },
        { product: { name: { contains: query.search, mode: 'insensitive' } } },
      ],
    });
  }
  const where: Prisma.DiscountWhereInput = { deletedAt: null, AND: filters };

  const [items, total] = await Promise.all([
    prisma.discount.findMany({
      where,
      select: discountSelect,
      // id sebagai urutan terakhir supaya pagination stabil.
      orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
      ...toPrismaPage(query),
    }),
    prisma.discount.count({ where }),
  ]);

  return paginated(
    items.map((d) => toAdminDiscount(d, now)),
    query,
    total,
  );
}

// FEATURE 2 - SPRINT 3: Detail diskon
export async function getDiscount(actor: Actor, id: string) {
  return toAdminDiscount(await findDiscountOrThrow(actor, id));
}

// FEATURE 2 - SPRINT 3: Buat diskon
export async function createDiscount(actor: Actor, input: CreateDiscountInput) {
  const storeId = pickDiscountStoreId(actor, input.storeId);

  return prisma.$transaction(async (tx) => {
    await assertStoreExists(tx, storeId);
    await assertProductValid(tx, input);
    await assertNoOverlap(tx, storeId, input);

    const discount = await tx.discount.create({
      data: { ...toDiscountColumns(input), storeId, createdById: actor.id },
      select: discountSelect,
    });
    return toAdminDiscount(discount);
  }, TX_OPTIONS);
}

// FEATURE 2 - SPRINT 3: Ubah diskon (tipe & toko tetap)
export async function updateDiscount(actor: Actor, id: string, input: UpdateDiscountInput) {
  return prisma.$transaction(async (tx) => {
    const current = await findDiscountOrThrow(actor, id, tx);

    // Aturan per tipe dicek ulang pada data gabungan, mis. ubah ke persen tanpa maks potongan.
    const parsed = discountRulesSchema.safeParse(mergeForValidation(current, input));
    if (!parsed.success) {
      const { formErrors, fieldErrors } = z.flattenError(parsed.error);
      throw AppError.badRequest(formErrors[0] ?? 'Data tidak valid', fieldErrors);
    }
    const rules = parsed.data;

    // Cek produk & harga hanya bila bagian itu diubah: menonaktifkan atau mengganti nama diskon
    // harus tetap bisa walau harga produk sudah turun di bawah potongan nominal.
    const productChanged = [input.productId, input.valueType, input.value].some((v) => v !== undefined);
    if (productChanged) await assertProductValid(tx, rules);
    await assertNoOverlap(tx, current.store.id, rules, id);

    const discount = await tx.discount.update({
      where: { id },
      data: toDiscountColumns(rules),
      select: discountSelect,
    });
    return toAdminDiscount(discount);
  }, TX_OPTIONS);
}

// FEATURE 2 - SPRINT 3: Hapus diskon
/** Soft delete: riwayat pesanan (`OrderDiscount.discountId`) tetap menunjuk ke baris ini. */
export async function deleteDiscount(actor: Actor, id: string) {
  const discount = await findDiscountOrThrow(actor, id);
  await prisma.discount.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  return { id, name: discount.name };
}

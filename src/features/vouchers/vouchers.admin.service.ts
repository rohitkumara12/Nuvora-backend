import { Prisma, Role, ValueType, VoucherScope, VoucherTrigger } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import {
  voucherRulesSchema,
  type CreateVoucherInput,
  type ListVouchersQuery,
  type UpdateVoucherInput,
  type VoucherRules,
  type VoucherStatus,
} from './vouchers.schema';

// FEATURE 2 - SPRINT 4: Voucher admin
// Super admin: semua toko + voucher global (storeId null). Store admin: hanya voucher tokonya.

type Actor = { id: string; role: Role; storeId: string | null };
type Tx = Prisma.TransactionClient;
type ScopeActor = Pick<Actor, 'role' | 'storeId'>;

const NO_STORE = 'Akun Anda belum ditugaskan ke toko';
const OTHER_STORE = 'Anda hanya dapat mengelola voucher toko Anda';
const GLOBAL_SUPER_ONLY = 'Voucher untuk semua toko hanya dapat dibuat Super Admin';
const DAY_MS = 86_400_000;
/** DB remote kadang lambat; default 5 detik Prisma terlalu ketat untuk cek + tulis. */
const TX_OPTIONS = { timeout: 15_000 };

// ==================== Scope toko ====================

/**
 * Toko tujuan saat membuat. Super admin: toko pilihan, atau `null` (semua toko) bila tidak memilih.
 * Store admin: selalu tokonya; meminta `null` (global) atau toko lain = 403.
 */
export function pickVoucherStoreId(actor: ScopeActor, requested?: string | null): string | null {
  if (actor.role === Role.SUPER_ADMIN) return requested ?? null;
  if (!actor.storeId) throw AppError.forbidden(NO_STORE);
  if (requested === null) throw AppError.forbidden(GLOBAL_SUPER_ONLY);
  if (requested && requested !== actor.storeId) throw AppError.forbidden(OTHER_STORE);
  return actor.storeId;
}

/** Filter toko saat membaca. Super admin tanpa pilihan = semua voucher (termasuk global). */
export function scopeVoucherStoreFilter(actor: ScopeActor, requested?: string): string | undefined {
  if (actor.role === Role.SUPER_ADMIN) return requested;
  if (!actor.storeId) throw AppError.forbidden(NO_STORE);
  if (requested && requested !== actor.storeId) throw AppError.forbidden(OTHER_STORE);
  return actor.storeId;
}

// ==================== Status ====================

/** Voucher yang sudah lewat kedaluwarsanya tetap "expired" walau dinonaktifkan. */
export function voucherStatus(v: { isActive: boolean; expiresAt: Date | null }, now = new Date()): VoucherStatus {
  if (v.expiresAt && v.expiresAt <= now) return 'expired';
  return v.isActive ? 'active' : 'inactive';
}

/** Padanan `voucherStatus` dalam bentuk filter Prisma. */
export function voucherStatusWhere(status: VoucherStatus, now: Date): Prisma.VoucherWhereInput {
  const notExpired: Prisma.VoucherWhereInput = { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  switch (status) {
    case 'expired':
      return { expiresAt: { lte: now } };
    case 'inactive':
      return { isActive: false, ...notExpired };
    case 'active':
      return { isActive: true, ...notExpired };
  }
}

// ==================== Kolom & gabungan data ====================

/** Kolom yang disimpan. Kolom yang tidak relevan untuk scope / nilai / pemicunya selalu `null`. */
export function toVoucherColumns(rules: VoucherRules) {
  return {
    name: rules.name,
    description: rules.description ?? null,
    scope: rules.scope,
    valueType: rules.valueType,
    value: rules.value,
    maxDiscount: rules.valueType === ValueType.PERCENTAGE ? (rules.maxDiscount ?? null) : null,
    minPurchase: rules.minPurchase ?? null,
    productId: rules.scope === VoucherScope.PRODUCT ? rules.productId : null,
    trigger: rules.trigger,
    triggerMinPurchase:
      rules.trigger === VoucherTrigger.MIN_PURCHASE_REWARD ? (rules.triggerMinPurchase ?? null) : null,
    triggerOrderCount: rules.trigger === VoucherTrigger.ORDER_COUNT_REWARD ? (rules.triggerOrderCount ?? null) : null,
    validDays: rules.validDays,
    expiresAt: rules.expiresAt ?? null,
    isActive: rules.isActive,
  };
}

type StoredVoucher = {
  scope: VoucherScope;
  name: string;
  description: string | null;
  productId: string | null;
  valueType: ValueType;
  value: number;
  maxDiscount: number | null;
  minPurchase: number | null;
  trigger: VoucherTrigger;
  triggerMinPurchase: number | null;
  triggerOrderCount: number | null;
  validDays: number;
  expiresAt: Date | null;
  isActive: boolean;
};

/**
 * Data lama + perubahan PATCH, dalam bentuk input `voucherRulesSchema` (tanggal sebagai ISO string).
 * Scope selalu dari data lama. Beralih ke nominal tanpa mengirim `maxDiscount` mengosongkan maks potongan lama.
 */
export function mergeVoucherForValidation(current: StoredVoucher, input: UpdateVoucherInput) {
  const pick = <K extends keyof StoredVoucher>(key: K): StoredVoucher[K] => {
    const value = (input as Partial<StoredVoucher>)[key];
    return value !== undefined ? (value as StoredVoucher[K]) : current[key];
  };

  const maxDiscount =
    input.maxDiscount !== undefined
      ? input.maxDiscount
      : input.valueType === ValueType.NOMINAL
        ? null
        : current.maxDiscount;
  const expiresAt = pick('expiresAt');

  return {
    scope: current.scope,
    name: pick('name'),
    description: pick('description'),
    productId: pick('productId') ?? undefined,
    valueType: pick('valueType'),
    value: pick('value'),
    maxDiscount,
    minPurchase: pick('minPurchase'),
    trigger: pick('trigger'),
    triggerMinPurchase: pick('triggerMinPurchase'),
    triggerOrderCount: pick('triggerOrderCount'),
    validDays: pick('validDays'),
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    isActive: pick('isActive'),
  };
}

/**
 * Tanggal kedaluwarsa `UserVoucher`: yang lebih dulu antara `issuedAt + validDays` dan `voucher.expiresAt`.
 * Dipakai fitur yang membagikan voucher ke user (referral, hadiah).
 */
export function computeUserVoucherExpiry(
  v: { validDays: number; expiresAt: Date | null },
  issuedAt = new Date(),
): Date {
  const byDays = new Date(issuedAt.getTime() + v.validDays * DAY_MS);
  return v.expiresAt && v.expiresAt < byDays ? new Date(v.expiresAt) : byDays;
}

// ==================== Query ====================

const voucherSelect = {
  id: true,
  name: true,
  description: true,
  scope: true,
  valueType: true,
  value: true,
  maxDiscount: true,
  minPurchase: true,
  productId: true,
  trigger: true,
  triggerMinPurchase: true,
  triggerOrderCount: true,
  validDays: true,
  expiresAt: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  store: { select: { id: true, name: true } },
  product: { select: { id: true, name: true, slug: true, price: true } },
  createdBy: { select: { name: true, email: true } },
  _count: { select: { userVouchers: true } },
} satisfies Prisma.VoucherSelect;

type VoucherRow = Prisma.VoucherGetPayload<{ select: typeof voucherSelect }>;

function toAdminVoucher({ createdBy, productId: _productId, _count, ...voucher }: VoucherRow, now = new Date()) {
  return {
    ...voucher,
    status: voucherStatus(voucher, now),
    createdBy: createdBy.name ?? createdBy.email,
    issuedCount: _count.userVouchers,
  };
}

/** Voucher yang belum dihapus. Store admin hanya voucher tokonya; voucher global/toko lain = 404. */
async function findVoucherOrThrow(actor: Actor, id: string, db: Tx | typeof prisma = prisma) {
  const storeId = actor.role === Role.SUPER_ADMIN ? undefined : scopeVoucherStoreFilter(actor);
  const voucher = await db.voucher.findFirst({
    where: { id, deletedAt: null, ...(storeId && { storeId }) },
    select: voucherSelect,
  });
  if (!voucher) throw AppError.notFound('Voucher tidak ditemukan');
  return voucher;
}

async function assertStoreExists(tx: Tx, storeId: string) {
  const store = await tx.store.findFirst({ where: { id: storeId, deletedAt: null }, select: { id: true } });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');
}

/** Voucher PRODUCT: produk harus ada; potongan nominal harus lebih kecil dari harga produk. */
async function assertProductValid(tx: Tx, rules: VoucherRules) {
  if (rules.scope !== VoucherScope.PRODUCT) return;

  const product = await tx.product.findFirst({
    where: { id: rules.productId, deletedAt: null },
    select: { price: true },
  });
  if (!product) throw AppError.badRequest('Produk tidak ditemukan', { productId: ['Produk tidak ditemukan'] });

  if (rules.valueType === ValueType.NOMINAL && rules.value >= product.price) {
    const message = `Potongan harus lebih kecil dari harga produk (Rp ${product.price.toLocaleString('id-ID')})`;
    throw AppError.badRequest(message, { value: [message] });
  }
}

// ==================== CRUD ====================

// FEATURE 2 - SPRINT 4: Daftar voucher
export async function listVouchers(actor: Actor, query: ListVouchersQuery) {
  const now = new Date();
  const storeId = scopeVoucherStoreFilter(actor, query.storeId);

  const filters: Prisma.VoucherWhereInput[] = [];
  if (storeId) filters.push({ storeId });
  if (query.scope) filters.push({ scope: query.scope });
  if (query.status) filters.push(voucherStatusWhere(query.status, now));
  if (query.search) {
    filters.push({
      OR: [
        { name: { contains: query.search, mode: 'insensitive' } },
        { product: { name: { contains: query.search, mode: 'insensitive' } } },
      ],
    });
  }
  const where: Prisma.VoucherWhereInput = { deletedAt: null, AND: filters };

  const [items, total] = await Promise.all([
    prisma.voucher.findMany({
      where,
      select: voucherSelect,
      // id sebagai urutan terakhir supaya pagination stabil.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toPrismaPage(query),
    }),
    prisma.voucher.count({ where }),
  ]);

  return paginated(
    items.map((v) => toAdminVoucher(v, now)),
    query,
    total,
  );
}

// FEATURE 2 - SPRINT 4: Detail voucher
export async function getVoucher(actor: Actor, id: string) {
  return toAdminVoucher(await findVoucherOrThrow(actor, id));
}

// FEATURE 2 - SPRINT 4: Buat voucher
export async function createVoucher(actor: Actor, input: CreateVoucherInput) {
  const storeId = pickVoucherStoreId(actor, input.storeId);

  return prisma.$transaction(async (tx) => {
    if (storeId) await assertStoreExists(tx, storeId);
    await assertProductValid(tx, input);

    const voucher = await tx.voucher.create({
      data: { ...toVoucherColumns(input), storeId, createdById: actor.id },
      select: voucherSelect,
    });
    return toAdminVoucher(voucher);
  }, TX_OPTIONS);
}

// FEATURE 2 - SPRINT 4: Ubah voucher (scope & toko tetap)
export async function updateVoucher(actor: Actor, id: string, input: UpdateVoucherInput) {
  return prisma.$transaction(async (tx) => {
    const current = await findVoucherOrThrow(actor, id, tx);

    const parsed = voucherRulesSchema.safeParse(mergeVoucherForValidation(current, input));
    if (!parsed.success) {
      const { formErrors, fieldErrors } = z.flattenError(parsed.error);
      throw AppError.badRequest(formErrors[0] ?? 'Data tidak valid', fieldErrors);
    }
    const rules = parsed.data;

    // Cek produk & harga hanya bila bagian itu diubah, supaya menonaktifkan tetap bisa walau harga turun.
    const productChanged = [input.productId, input.valueType, input.value].some((v) => v !== undefined);
    if (productChanged) await assertProductValid(tx, rules);

    const voucher = await tx.voucher.update({
      where: { id },
      data: toVoucherColumns(rules),
      select: voucherSelect,
    });
    return toAdminVoucher(voucher);
  }, TX_OPTIONS);
}

// FEATURE 2 - SPRINT 4: Hapus voucher
/** Soft delete: voucher yang sudah dibagikan tidak bisa dipakai lagi, riwayat pesanan tetap. */
export async function deleteVoucher(actor: Actor, id: string) {
  const voucher = await findVoucherOrThrow(actor, id);
  await prisma.voucher.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  return { id, name: voucher.name, issuedCount: voucher._count.userVouchers };
}

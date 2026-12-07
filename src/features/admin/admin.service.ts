import { randomBytes } from 'node:crypto';
import { Role, OrderStatus, Prisma, TokenType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { createInvitation, sendInvitationEmail } from '../auth/invitation.service';
import type { CreateStoreAdminInput, ListStoresQuery, ListUsersQuery, UpdateStoreAdminInput } from './admin.schema';
import { paginated, toPrismaPage } from '../../utils/pagination';

type Actor = { role: Role; storeId: string | null };

/**
 * Super admin melihat semua toko; store admin hanya tokonya sendiri.
 * Pola ini dipakai ulang di fitur order, inventory, dan report.
 */
export function storeScope(actor: Actor): { storeId?: string } {
  if (actor.role === Role.SUPER_ADMIN) return {};
  // Store admin tanpa toko → UUID kosong yang tidak cocok dengan toko mana pun.
  return { storeId: actor.storeId ?? '00000000-0000-0000-0000-000000000000' };
}

export async function getOverview(actor: Actor) {
  const scope = storeScope(actor);

  const [totalOrders, waitingConfirmation, processing, productCount, userCount, storeCount] =
    await Promise.all([
      prisma.order.count({ where: scope }),
      prisma.order.count({ where: { ...scope, status: OrderStatus.WAITING_CONFIRMATION } }),
      prisma.order.count({ where: { ...scope, status: OrderStatus.PROCESSING } }),
      prisma.product.count({ where: { deletedAt: null } }),
      actor.role === Role.SUPER_ADMIN
        ? prisma.user.count({ where: { deletedAt: null, role: Role.USER } })
        : null,
      actor.role === Role.SUPER_ADMIN
        ? prisma.store.count({ where: { deletedAt: null } })
        : null,
    ]);

  return { totalOrders, waitingConfirmation, processing, productCount, userCount, storeCount };
}

const adminUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  isVerified: true,
  createdAt: true,
  store: { select: { id: true, name: true } },
  // Undangan aktivasi yang masih menunggu (untuk akun yang belum membuat password).
  tokens: {
    where: { type: TokenType.VERIFY_EMAIL, usedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { expiresAt: true },
  },
} satisfies Prisma.UserSelect;

type AdminUserRow = Prisma.UserGetPayload<{ select: typeof adminUserSelect }>;

/** Ganti `tokens` dengan `invitation` yang lebih mudah dipakai frontend. */
function toAdminUser({ tokens, ...user }: AdminUserRow) {
  const pending = user.isVerified ? null : tokens[0];
  return {
    ...user,
    invitation: pending ? { expiresAt: pending.expiresAt, expired: pending.expiresAt <= new Date() } : null,
  };
}

function userOrderBy({ sortBy, order }: ListUsersQuery): Prisma.UserOrderByWithRelationInput[] {
  // Nama boleh kosong: taruh di akhir apa pun urutannya.
  const primary: Prisma.UserOrderByWithRelationInput =
    sortBy === 'name' ? { name: { sort: order, nulls: 'last' } } : { [sortBy]: order };
  // Urutan kedua yang unik supaya pagination stabil (tidak ada data dobel/hilang antar halaman).
  return [primary, { id: order }];
}

export async function listUsers(params: ListUsersQuery) {
  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    ...(params.role && { role: params.role }),
    ...(params.status && { isVerified: params.status === 'verified' }),
    ...(params.storeId && { storeId: params.storeId }),
    ...(params.search && {
      OR: [
        { email: { contains: params.search, mode: 'insensitive' } },
        { name: { contains: params.search, mode: 'insensitive' } },
        { store: { name: { contains: params.search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: adminUserSelect,
      orderBy: userOrderBy(params),
      ...toPrismaPage(params),
    }),
    prisma.user.count({ where }),
  ]);

  return paginated(items.map(toAdminUser), params, total);
}

// ==================== STORE ADMIN MANAGEMENT (super admin) ====================

export async function listStores(params: ListStoresQuery) {
  const where: Prisma.StoreWhereInput = {
    deletedAt: null,
    ...(params.search && { name: { contains: params.search, mode: 'insensitive' } }),
  };

  const [items, total] = await Promise.all([
    prisma.store.findMany({
      where,
      select: { id: true, name: true, isMain: true, isActive: true },
      orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
      ...toPrismaPage(params),
    }),
    prisma.store.count({ where }),
  ]);

  return paginated(items, params, total);
}

async function assertStoreExists(storeId: string) {
  const store = await prisma.store.findFirst({ where: { id: storeId, deletedAt: null }, select: { id: true } });
  if (!store) throw AppError.badRequest('Toko tidak ditemukan', { storeId: ['Toko tidak ditemukan'] });
}

/**
 * Kirim email undangan. Gagal kirim tidak membatalkan pembuatan akun:
 * super admin bisa menekan "Kirim ulang undangan" dari tabel user.
 */
async function trySendInvitation(user: AdminUserRow, invite: { token: string; expiresAt: Date }) {
  try {
    await sendInvitationEmail({ to: user.email, name: user.name, storeName: user.store?.name ?? null, ...invite });
    return true;
  } catch (error) {
    console.error('Gagal mengirim email undangan:', error);
    return false;
  }
}

async function assertEmailAvailable(email: string, exceptUserId?: string) {
  // Email unik di seluruh tabel users (termasuk akun yang sudah di-soft delete).
  const owner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (owner && owner.id !== exceptUserId) {
    throw AppError.conflict('Email sudah terdaftar', { email: ['Email sudah terdaftar'] });
  }
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function generateReferralCode() {
  return randomBytes(5).toString('hex').toUpperCase(); // 10 karakter
}

export async function createStoreAdmin(input: CreateStoreAdminInput) {
  await Promise.all([assertStoreExists(input.storeId), assertEmailAvailable(input.email)]);

  try {
    const { user, invite } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: null, // dibuat sendiri oleh store admin lewat link di email
          role: Role.STORE_ADMIN,
          storeId: input.storeId,
          isVerified: false, // jadi true setelah password dibuat
          referralCode: generateReferralCode(),
        },
        select: adminUserSelect,
      });
      return { user, invite: await createInvitation(tx, user.id) };
    });

    const emailSent = await trySendInvitation(user, invite);
    return { user: toAdminUser({ ...user, tokens: [{ expiresAt: invite.expiresAt }] }), emailSent };
  } catch (error) {
    // Jaga-jaga jika dua request membuat email yang sama bersamaan.
    if (isUniqueViolation(error)) throw AppError.conflict('Email sudah terdaftar', { email: ['Email sudah terdaftar'] });
    throw error;
  }
}

export async function updateStoreAdmin(userId: string, input: UpdateStoreAdminInput) {
  // Hanya akun STORE_ADMIN yang boleh diubah dari menu ini (bukan super admin / user biasa).
  const target = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null, role: Role.STORE_ADMIN },
    select: { email: true, isVerified: true },
  });
  if (!target) throw AppError.notFound('Store admin tidak ditemukan');

  await Promise.all([
    input.storeId !== undefined ? assertStoreExists(input.storeId) : null,
    input.email !== undefined ? assertEmailAvailable(input.email, userId) : null,
  ]);

  // Akun yang belum aktif dan emailnya diganti: link lama tidak berlaku, kirim undangan ke email baru.
  const reinvite = !target.isVerified && input.email !== undefined && input.email !== target.email;

  try {
    const { user, invite } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { name: input.name, email: input.email, storeId: input.storeId },
        select: adminUserSelect,
      });
      return { user, invite: reinvite ? await createInvitation(tx, userId) : null };
    });

    if (!invite) return { user: toAdminUser(user), emailSent: null };
    const emailSent = await trySendInvitation(user, invite);
    return { user: toAdminUser({ ...user, tokens: [{ expiresAt: invite.expiresAt }] }), emailSent };
  } catch (error) {
    if (isUniqueViolation(error)) throw AppError.conflict('Email sudah terdaftar', { email: ['Email sudah terdaftar'] });
    throw error;
  }
}

/** Kirim ulang link aktivasi (mis. link kedaluwarsa setelah 3 hari atau email tidak sampai). */
export async function resendInvitation(userId: string) {
  const target = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null, role: Role.STORE_ADMIN },
    select: { isVerified: true },
  });
  if (!target) throw AppError.notFound('Store admin tidak ditemukan');
  if (target.isVerified) throw AppError.badRequest('Akun ini sudah aktif, undangan tidak perlu dikirim ulang');

  const { user, invite } = await prisma.$transaction(async (tx) => ({
    invite: await createInvitation(tx, userId),
    user: await tx.user.findUniqueOrThrow({ where: { id: userId }, select: adminUserSelect }),
  }));

  if (!(await trySendInvitation(user, invite))) {
    throw AppError.serviceUnavailable('Email undangan gagal dikirim, coba lagi beberapa saat lagi');
  }
  return toAdminUser(user);
}

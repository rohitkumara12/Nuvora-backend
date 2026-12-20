import { MutationStatus, OrderStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import type { AdminListStoresQuery, CreateStoreInput, UpdateStoreInput } from './stores.schema';

/** Pesanan yang belum selesai: toko tidak boleh dihapus selama masih ada. */
const ACTIVE_ORDER_STATUSES = [
  OrderStatus.WAITING_PAYMENT,
  OrderStatus.WAITING_CONFIRMATION,
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
];

const citySelect = {
  id: true,
  name: true,
  type: true,
  province: { select: { id: true, name: true } },
} satisfies Prisma.CitySelect;

const adminStoreSelect = {
  id: true,
  name: true,
  addressLine: true,
  latitude: true,
  longitude: true,
  maxDistanceKm: true,
  isMain: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  city: { select: citySelect },
  _count: {
    select: {
      admins: { where: { deletedAt: null, role: Role.STORE_ADMIN } },
      orders: { where: { status: { in: ACTIVE_ORDER_STATUSES } } },
    },
  },
} satisfies Prisma.StoreSelect;

type StoreRow = Prisma.StoreGetPayload<{ select: typeof adminStoreSelect }>;

/** Decimal → number, `_count` → adminCount & activeOrderCount yang lebih mudah dipakai frontend. */
function toAdminStore({ _count, latitude, longitude, ...store }: StoreRow) {
  return {
    ...store,
    latitude: Number(latitude),
    longitude: Number(longitude),
    adminCount: _count.admins,
    activeOrderCount: _count.orders,
  };
}

const DUPLICATE_MESSAGE = 'Nama toko sudah digunakan';
const duplicateError = () => AppError.conflict(DUPLICATE_MESSAGE, { name: [DUPLICATE_MESSAGE] });

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Nama unik tanpa membedakan huruf besar/kecil, di antara toko yang belum dihapus. */
async function assertNameAvailable(name: string, exceptId?: string) {
  const existing = await prisma.store.findFirst({
    where: {
      deletedAt: null,
      name: { equals: name, mode: 'insensitive' },
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (existing) throw duplicateError();
}

async function assertCityExists(cityId: number) {
  const city = await prisma.city.findUnique({ where: { id: cityId }, select: { id: true } });
  if (!city) throw AppError.badRequest('Kota tidak ditemukan', { cityId: ['Kota tidak ditemukan'] });
}

async function findStoreOrThrow(id: string) {
  const store = await prisma.store.findFirst({ where: { id, deletedAt: null }, select: adminStoreSelect });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');
  return store;
}

// FEATURE 2 - SPRINT 3: Store List (super admin)
export async function listStores(params: AdminListStoresQuery) {
  const where: Prisma.StoreWhereInput = {
    deletedAt: null,
    ...(params.status && { isActive: params.status === 'active' }),
    ...(params.search && {
      OR: [
        { name: { contains: params.search, mode: 'insensitive' } },
        { city: { name: { contains: params.search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [items, total] = await Promise.all([
    prisma.store.findMany({
      where,
      select: adminStoreSelect,
      // id sebagai urutan terakhir supaya pagination stabil.
      orderBy: [{ isMain: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      ...toPrismaPage(params),
    }),
    prisma.store.count({ where }),
  ]);

  return paginated(items.map(toAdminStore), params, total);
}

// FEATURE 2 - SPRINT 3: Store Detail (super admin)
export async function getStore(id: string) {
  return toAdminStore(await findStoreOrThrow(id));
}

/** Pilihan kota untuk form toko. Hanya kota yang sudah ada di database. */
export async function listCities() {
  return prisma.city.findMany({
    select: citySelect,
    orderBy: [{ province: { name: 'asc' } }, { name: 'asc' }],
  });
}

// FEATURE 2 - SPRINT 3: Create Store (super admin)
export async function createStore(input: CreateStoreInput) {
  await Promise.all([assertNameAvailable(input.name), assertCityExists(input.cityId)]);

  try {
    const store = await prisma.$transaction(async (tx) => {
      // Hanya boleh ada satu toko utama.
      if (input.isMain) await tx.store.updateMany({ where: { isMain: true }, data: { isMain: false } });
      return tx.store.create({ data: input, select: adminStoreSelect });
    });
    return toAdminStore(store);
  } catch (error) {
    // Jaga-jaga jika dua request membuat nama yang sama bersamaan.
    if (isUniqueViolation(error)) throw duplicateError();
    throw error;
  }
}

// FEATURE 2 - SPRINT 3: Update Store (super admin)
/**
 * Toko utama tidak bisa dilepas langsung (jadikan toko lain sebagai utama) dan harus selalu aktif.
 * Menjadikan toko ini utama otomatis melepas toko utama yang lama.
 */
export async function updateStore(id: string, input: UpdateStoreInput) {
  const current = await findStoreOrThrow(id);
  const willBeMain = input.isMain ?? current.isMain;
  const willBeActive = input.isActive ?? current.isActive;

  if (current.isMain && input.isMain === false) {
    const message = 'Jadikan toko lain sebagai toko utama terlebih dahulu';
    throw AppError.badRequest(message, { isMain: [message] });
  }
  if (willBeMain && !willBeActive) {
    const message = current.isMain ? 'Toko utama tidak bisa dinonaktifkan' : 'Toko utama harus aktif';
    throw AppError.badRequest(message, { isActive: [message] });
  }

  await Promise.all([
    input.name !== undefined ? assertNameAvailable(input.name, id) : null,
    input.cityId !== undefined ? assertCityExists(input.cityId) : null,
  ]);

  try {
    const store = await prisma.$transaction(async (tx) => {
      // Selalu dijalankan (juga jika toko ini sudah utama) supaya data lama dengan dua toko utama ikut rapi.
      if (input.isMain === true) {
        await tx.store.updateMany({ where: { isMain: true, id: { not: id } }, data: { isMain: false } });
      }
      return tx.store.update({ where: { id }, data: input, select: adminStoreSelect });
    });
    return toAdminStore(store);
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateError();
    throw error;
  }
}

// FEATURE 2 - SPRINT 3: Delete Store (super admin)
/**
 * Soft delete. Ditolak jika toko utama, masih punya store admin, ada pesanan yang belum selesai,
 * atau ada mutasi stok yang masih dalam perjalanan.
 *
 * Kolom `name` unik di database (termasuk baris yang sudah dihapus), jadi nama diberi akhiran
 * agar bisa dipakai lagi untuk toko baru. ID lengkap dipakai karena awalan UUIDv7 berupa
 * timestamp, jadi potongannya bisa sama untuk dua toko yang dibuat berdekatan. Riwayat pesanan & stok tetap menunjuk ke baris ini.
 */
export async function deleteStore(id: string) {
  return prisma.$transaction(async (tx) => {
    const store = await tx.store.findFirst({ where: { id, deletedAt: null }, select: adminStoreSelect });
    if (!store) throw AppError.notFound('Toko tidak ditemukan');

    const { admins, orders } = store._count;
    if (store.isMain) {
      throw AppError.conflict(`"${store.name}" adalah toko utama. Jadikan toko lain sebagai toko utama terlebih dahulu.`);
    }
    if (admins > 0) {
      throw AppError.conflict(`Masih ada ${admins} store admin di "${store.name}". Pindahkan ke toko lain terlebih dahulu.`);
    }
    if (orders > 0) {
      throw AppError.conflict(`Masih ada ${orders} pesanan yang belum selesai di "${store.name}".`);
    }

    const inTransit = await tx.stockMutation.count({
      where: { status: MutationStatus.IN_TRANSIT, OR: [{ fromStoreId: id }, { toStoreId: id }] },
    });
    if (inTransit > 0) {
      throw AppError.conflict(`Masih ada ${inTransit} mutasi stok dalam perjalanan untuk "${store.name}".`);
    }

    await tx.store.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, name: `${store.name} [dihapus #${id}]` },
    });

    return { id, name: store.name };
  });
}

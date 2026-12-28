import { JournalReason, JournalType, Prisma, Role } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { paginated, toPrismaPage } from '../../utils/pagination';
import { createStockJournal } from './stock-journal.service';
import { LOW_STOCK_THRESHOLD } from './stocks.schema';
import type {
  AdjustStockInput,
  ClearStockInput,
  CreateStockInput,
  InventoryQuery,
  JournalQuery,
  SetStockInput,
} from './stocks.schema';

// FEATURE 2 - SPRINT 3: Inventori admin
// Super admin wajib memilih toko (storeId) di setiap endpoint stok; store admin selalu tokonya sendiri.

type Actor = { id: string; role: Role; storeId: string | null };
type Tx = Prisma.TransactionClient;

const storeSelect = { id: true, name: true, isMain: true, isActive: true } satisfies Prisma.StoreSelect;

export const journalSelect = {
  id: true,
  type: true,
  reason: true,
  quantity: true,
  quantityBefore: true,
  quantityAfter: true,
  note: true,
  orderId: true,
  createdAt: true,
  createdBy: { select: { name: true, email: true } },
} satisfies Prisma.StockJournalSelect;

const journalOrder: Prisma.StockJournalOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'desc' }];

export function toJournalEntry({ createdBy, ...journal }: Prisma.StockJournalGetPayload<{ select: typeof journalSelect }>) {
  return { ...journal, createdBy: createdBy ? (createdBy.name ?? createdBy.email) : null };
}

const STORE_REQUIRED = 'Pilih toko';
const NO_STORE = 'Akun Anda belum ditugaskan ke toko';

/**
 * Toko yang boleh dipakai actor.
 * - Super admin wajib mengirim storeId (400 bila kosong).
 * - Store admin selalu tokonya sendiri; storeId toko lain → 403 (bukan diam-diam dialihkan),
 *   akun tanpa toko → 403.
 */
export function pickStoreId(actor: Pick<Actor, 'role' | 'storeId'>, requested?: string): string {
  if (actor.role === Role.SUPER_ADMIN) {
    if (!requested) throw AppError.badRequest(STORE_REQUIRED, { storeId: [STORE_REQUIRED] });
    return requested;
  }
  if (!actor.storeId) throw AppError.forbidden(NO_STORE);
  if (requested && requested !== actor.storeId) {
    throw AppError.forbidden('Anda hanya dapat mengelola stok toko Anda');
  }
  return actor.storeId;
}

async function resolveStore(actor: Actor, requested?: string) {
  const store = await prisma.store.findFirst({
    where: { id: pickStoreId(actor, requested), deletedAt: null },
    select: storeSelect,
  });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');
  return store;
}

// FEATURE 2 - SPRINT 3: Pilihan toko di halaman inventori
// Super admin: semua toko (toko utama pertama, dipakai frontend sebagai default). Store admin: tokonya.
export async function listInventoryStores(actor: Actor) {
  const isSuper = actor.role === Role.SUPER_ADMIN;
  if (!isSuper && !actor.storeId) throw AppError.forbidden(NO_STORE);
  return prisma.store.findMany({
    where: { deletedAt: null, ...(!isSuper && { id: actor.storeId! }) },
    select: storeSelect,
    orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
  });
}

// FEATURE 2 - SPRINT 3: Daftar stok produk di satu toko + perubahan terakhir
export async function listInventory(actor: Actor, query: InventoryQuery) {
  const store = await resolveStore(actor, query.storeId);
  const inStore = { storeId: store.id };

  const filters: Prisma.ProductWhereInput[] = [];
  if (query.search) {
    filters.push({
      OR: [
        { name: { contains: query.search, mode: 'insensitive' } },
        { category: { name: { contains: query.search, mode: 'insensitive' } } },
      ],
    });
  }
  if (query.stock === 'low') {
    filters.push({ stocks: { some: { ...inStore, quantity: { gt: 0, lte: LOW_STOCK_THRESHOLD } } } });
  } else if (query.stock === 'empty') {
    // Produk tanpa baris stok di toko ini juga dihitung habis.
    filters.push({ OR: [{ stocks: { none: inStore } }, { stocks: { some: { ...inStore, quantity: 0 } } }] });
  }
  const where: Prisma.ProductWhereInput = { deletedAt: null, AND: filters };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      select: {
        id: true,
        name: true,
        slug: true,
        isActive: true,
        category: { select: { name: true } },
        images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1, select: { url: true } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      ...toPrismaPage(query),
    }),
    prisma.product.count({ where }),
  ]);

  const stocks = await prisma.stock.findMany({
    where: { ...inStore, productId: { in: products.map((p) => p.id) } },
    select: {
      productId: true,
      quantity: true,
      updatedAt: true,
      journals: { select: journalSelect, orderBy: journalOrder, take: 1 },
    },
  });
  const stockByProduct = new Map(stocks.map((s) => [s.productId, s]));

  const items = products.map(({ category, images, ...product }) => {
    const stock = stockByProduct.get(product.id);
    const last = stock?.journals[0];
    return {
      product: { ...product, categoryName: category.name, imageUrl: images[0]?.url ?? null },
      stock: stock?.quantity ?? 0,
      updatedAt: stock?.updatedAt ?? null,
      lastJournal: last ? toJournalEntry(last) : null,
    };
  });

  return { ...paginated(items, query, total), store };
}

// FEATURE 2 - SPRINT 3: Riwayat jurnal satu produk di satu toko
export async function listJournals(actor: Actor, query: JournalQuery) {
  const store = await resolveStore(actor, query.storeId);
  const stock = await prisma.stock.findUnique({
    where: { storeId_productId: { storeId: store.id, productId: query.productId } },
    select: { id: true },
  });
  if (!stock) return paginated([], query, 0);

  const [journals, total] = await Promise.all([
    prisma.stockJournal.findMany({
      where: { stockId: stock.id },
      select: journalSelect,
      orderBy: journalOrder,
      ...toPrismaPage(query),
    }),
    prisma.stockJournal.count({ where: { stockId: stock.id } }),
  ]);

  return paginated(journals.map(toJournalEntry), query, total);
}

// FEATURE 2 - SPRINT 3: Ubah stok manual (tambah / kurang)
export async function adjustStock(actor: Actor, input: AdjustStockInput) {
  const store = await resolveStore(actor, input.storeId);

  const product = await prisma.product.findFirst({
    where: { id: input.productId, deletedAt: null },
    select: { id: true },
  });
  if (!product) throw AppError.notFound('Produk tidak ditemukan');

  const journal = await createStockJournal({
    storeId: store.id,
    productId: product.id,
    type: input.type,
    reason: input.reason,
    quantity: input.quantity,
    note: input.note,
    createdById: actor.id,
  });

  return { journal, stock: journal.quantityAfter };
}

// ==================== CRUD stok per toko ====================
// Semua perubahan lewat createStockJournal, jadi selalu tercatat di jurnal (append-only).

/** Catatan jurnal bila admin tidak mengisi. */
const INITIAL_NOTE = 'Stok awal';
const CLEAR_NOTE = 'Stok dikosongkan';
/** DB dev cukup lambat; beri ruang untuk 3–4 query di satu transaksi. */
const TX_OPTIONS = { timeout: 15_000 };

/** Perubahan agar stok `current` menjadi `target`. null = tidak ada yang berubah. */
export function planStockChange(current: number, target: number) {
  if (target === current) return null;
  return target > current
    ? { type: JournalType.IN, quantity: target - current }
    : { type: JournalType.OUT, quantity: current - target };
}

async function assertProductExists(productId: string) {
  const product = await prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true } });
  if (!product) throw AppError.notFound('Produk tidak ditemukan');
}

/**
 * Kunci baris stok sampai transaksi selesai (null bila belum ada), supaya perubahan lain
 * (mis. order) tidak menyelip di antara membaca stok dan menulis jurnal.
 */
async function lockStock(tx: Tx, storeId: string, productId: string) {
  const rows = await tx.$queryRaw<{ quantity: number }[]>`
    SELECT quantity FROM stocks
    WHERE store_id = ${storeId}::uuid AND product_id = ${productId}::uuid
    FOR UPDATE`;
  return rows[0] ?? null;
}

/** Ubah stok menjadi `target` dengan satu jurnal ADJUSTMENT. Dipakai set jumlah & kosongkan. */
async function applyTarget(
  actor: Actor,
  storeId: string,
  productId: string,
  target: number,
  note: string,
  unchangedMessage: (current: number) => string,
) {
  return prisma.$transaction(async (tx) => {
    const stock = await lockStock(tx, storeId, productId);
    if (!stock) throw AppError.notFound('Stok produk ini belum ada di toko. Buat stok terlebih dahulu.');

    const change = planStockChange(stock.quantity, target);
    if (!change) {
      const message = unchangedMessage(stock.quantity);
      throw AppError.badRequest(message, { quantity: [message] });
    }

    const journal = await createStockJournal(
      { storeId, productId, ...change, reason: JournalReason.ADJUSTMENT, note, createdById: actor.id },
      tx,
    );
    return { journal, stock: journal.quantityAfter };
  }, TX_OPTIONS);
}

// FEATURE 2 - SPRINT 3: Buat stok produk di toko (jurnal "Stok awal" bila jumlah > 0)
export async function createStock(actor: Actor, input: CreateStockInput) {
  const store = await resolveStore(actor, input.storeId);
  await assertProductExists(input.productId);
  const keys = { storeId: store.id, productId: input.productId };

  return prisma.$transaction(async (tx) => {
    try {
      // Dibuat 0 dulu, lalu jurnal IN menaikkannya: before 0 → after jumlah awal.
      await tx.stock.create({ data: { ...keys, quantity: 0 }, select: { id: true } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const message = 'Stok produk ini sudah ada di toko. Gunakan ubah stok.';
        throw AppError.conflict(message, { productId: [message] });
      }
      throw err;
    }

    // Jurnal butuh jumlah > 0; stok awal 0 cukup baris stoknya.
    const journal =
      input.quantity > 0
        ? await createStockJournal(
            {
              ...keys,
              type: JournalType.IN,
              reason: JournalReason.INITIAL,
              quantity: input.quantity,
              note: input.note ?? INITIAL_NOTE,
              createdById: actor.id,
            },
            tx,
          )
        : null;
    return { journal, stock: input.quantity };
  }, TX_OPTIONS);
}

// FEATURE 2 - SPRINT 3: Set jumlah stok (mis. hasil stock opname)
export async function setStockQuantity(actor: Actor, productId: string, input: SetStockInput) {
  const store = await resolveStore(actor, input.storeId);
  await assertProductExists(productId);
  return applyTarget(actor, store.id, productId, input.quantity, input.note, (current) =>
    `Jumlah sama dengan stok saat ini (${current})`,
  );
}

// FEATURE 2 - SPRINT 3: Kosongkan stok (= "hapus"; baris stok & riwayat tetap ada)
export async function clearStock(actor: Actor, productId: string, storeId: string | undefined, input: ClearStockInput) {
  const store = await resolveStore(actor, storeId);
  await assertProductExists(productId);
  return applyTarget(actor, store.id, productId, 0, input.note ?? CLEAR_NOTE, () => 'Stok sudah kosong');
}

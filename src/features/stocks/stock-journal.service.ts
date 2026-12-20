import { JournalReason, JournalType, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';

// FEATURE 2: Jurnal stok. Satu-satunya jalan untuk mengubah Stock.quantity.
// Jurnal append-only: modul ini sengaja tidak punya fungsi update/delete jurnal.
// Koreksi dibuat dengan jurnal baru (reason ADJUSTMENT). Panduan pemakaian: ./README.md

type Tx = Prisma.TransactionClient;

/** Batas kolom INTEGER PostgreSQL. */
export const STOCK_QUANTITY_MAX = 2_147_483_647;

/** Alasan yang sah untuk setiap tipe jurnal. ADJUSTMENT boleh dua arah (stock opname). */
export const REASONS_BY_TYPE: Record<JournalType, readonly JournalReason[]> = {
  [JournalType.IN]: [
    JournalReason.INITIAL,
    JournalReason.RESTOCK,
    JournalReason.ADJUSTMENT,
    JournalReason.ORDER_CANCEL,
    JournalReason.MUTATION_IN,
  ],
  [JournalType.OUT]: [JournalReason.ADJUSTMENT, JournalReason.ORDER, JournalReason.MUTATION_OUT],
};

export type StockJournalInput = {
  storeId: string;
  productId: string;
  /** IN = stok bertambah, OUT = stok berkurang. */
  type: JournalType;
  reason: JournalReason;
  /** Selalu bilangan bulat positif; arah perubahan ditentukan oleh `type`. */
  quantity: number;
  note?: string | null;
  /** User yang memicu perubahan (admin, atau pemesan untuk ORDER). null = proses sistem. */
  createdById?: string | null;
  orderId?: string | null;
  stockMutationId?: string | null;
};

const journalSelect = {
  id: true,
  stockId: true,
  type: true,
  reason: true,
  quantity: true,
  quantityBefore: true,
  quantityAfter: true,
  note: true,
  orderId: true,
  stockMutationId: true,
  createdById: true,
  createdAt: true,
} satisfies Prisma.StockJournalSelect;

export type StockJournalResult = Prisma.StockJournalGetPayload<{ select: typeof journalSelect }>;

function assertValidInput({ type, reason, quantity }: StockJournalInput) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    const message = 'Jumlah stok harus bilangan bulat lebih dari 0';
    throw AppError.badRequest(message, { quantity: [message] });
  }
  if (quantity > STOCK_QUANTITY_MAX) {
    const message = `Jumlah stok maksimal ${STOCK_QUANTITY_MAX}`;
    throw AppError.badRequest(message, { quantity: [message] });
  }
  if (!REASONS_BY_TYPE[type]?.includes(reason)) {
    const message = `Alasan ${reason} tidak bisa dipakai untuk stok ${type === JournalType.IN ? 'masuk' : 'keluar'}`;
    throw AppError.badRequest(message, { reason: [message] });
  }
}

function normalizeNote(note: string | null | undefined) {
  const trimmed = note?.trim();
  return trimmed ? trimmed : null;
}

/** Ubah stok lalu tulis jurnalnya. Harus berjalan di dalam transaksi. */
async function applyChange(tx: Tx, input: StockJournalInput): Promise<StockJournalResult> {
  const { storeId, productId, type, quantity } = input;
  const key = { storeId_productId: { storeId, productId } };

  // Stok sesudah diambil dari hasil UPDATE itu sendiri (atomik), bukan baca-lalu-tulis,
  // supaya request bersamaan tidak saling menimpa.
  let stock: { id: number; quantity: number };
  if (type === JournalType.IN) {
    stock = await tx.stock.upsert({
      where: key,
      create: { storeId, productId, quantity },
      update: { quantity: { increment: quantity } },
      select: { id: true, quantity: true },
    });
  } else {
    try {
      stock = await tx.stock.update({
        where: { ...key, quantity: { gte: quantity } },
        data: { quantity: { decrement: quantity } },
        select: { id: true, quantity: true },
      });
    } catch (err) {
      // P2025 = tidak ada baris yang cocok: stok belum ada atau kurang. Tanpa ini
      // errorHandler akan menjawab 404 "Data tidak ditemukan" yang menyesatkan.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        const current = await tx.stock.findUnique({ where: key, select: { quantity: true } });
        const available = current?.quantity ?? 0;
        throw AppError.conflict(`Stok tidak mencukupi (tersedia ${available}, diminta ${quantity})`, {
          storeId,
          productId,
          available,
          requested: quantity,
        });
      }
      throw err;
    }
  }

  const quantityAfter = stock.quantity;
  const quantityBefore = type === JournalType.IN ? quantityAfter - quantity : quantityAfter + quantity;

  return tx.stockJournal.create({
    data: {
      stockId: stock.id,
      type,
      reason: input.reason,
      quantity,
      quantityBefore,
      quantityAfter,
      note: normalizeNote(input.note),
      orderId: input.orderId ?? null,
      stockMutationId: input.stockMutationId ?? null,
      createdById: input.createdById ?? null,
    },
    select: journalSelect,
  });
}

/** Urutan kunci baris yang konsisten antar transaksi, supaya tidak terjadi deadlock. */
function byStockKey(a: StockJournalInput, b: StockJournalInput) {
  return a.storeId.localeCompare(b.storeId) || a.productId.localeCompare(b.productId);
}

/**
 * Ubah stok satu produk di satu toko dan catat jurnalnya, dalam satu transaksi.
 *
 * - `type` IN menambah stok (baris stok dibuat bila belum ada), OUT mengurangi.
 * - `quantity` selalu positif. Stok tidak pernah minus: OUT yang melebihi stok ditolak.
 * - Tanpa `tx` fungsi membuka `prisma.$transaction` sendiri. Dengan `tx` (mis. dari transaksi
 *   order di Fitur 3) fungsi ikut transaksi itu, sehingga error membatalkan seluruh transaksi.
 *
 * @throws AppError 400 bila quantity tidak valid (`details.quantity`) atau reason tidak cocok
 *   dengan type (`details.reason`). Validasi dilakukan sebelum menyentuh database.
 * @throws AppError 409 "Stok tidak mencukupi" bila OUT melebihi stok,
 *   `details: { storeId, productId, available, requested }`.
 *
 * @example
 * await createStockJournal({
 *   storeId, productId, type: JournalType.IN, reason: JournalReason.RESTOCK,
 *   quantity: 10, note: 'Kiriman supplier', createdById: adminId,
 * });
 */
export async function createStockJournal(input: StockJournalInput, tx?: Tx): Promise<StockJournalResult> {
  assertValidInput(input);
  if (tx) return applyChange(tx, input);
  return prisma.$transaction((t) => applyChange(t, input));
}

/**
 * Versi banyak item dari {@link createStockJournal}, mis. semua item satu pesanan.
 * Semua input divalidasi dulu; lalu diproses berurutan (urut storeId, productId) di satu
 * transaksi. Satu item gagal → semuanya batal. Hasil mengikuti urutan pemrosesan itu.
 * Input kosong mengembalikan `[]` tanpa membuka transaksi.
 */
export async function createStockJournals(inputs: StockJournalInput[], tx?: Tx): Promise<StockJournalResult[]> {
  if (inputs.length === 0) return [];
  inputs.forEach(assertValidInput);
  const ordered = [...inputs].sort(byStockKey);

  const run = async (t: Tx) => {
    const results: StockJournalResult[] = [];
    // Berurutan, bukan Promise.all: satu transaksi = satu koneksi.
    for (const input of ordered) results.push(await applyChange(t, input));
    return results;
  };
  return tx ? run(tx) : prisma.$transaction(run);
}

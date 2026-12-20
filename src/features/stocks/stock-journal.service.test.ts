import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JournalReason, JournalType, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import {
  STOCK_QUANTITY_MAX,
  createStockJournal,
  createStockJournals,
  type StockJournalInput,
} from './stock-journal.service';

const STORE_A = '01900000-0000-7000-8000-00000000000a';
const STORE_B = '01900000-0000-7000-8000-00000000000b';
const PRODUCT_1 = '01900000-0000-7000-8000-000000000001';
const PRODUCT_2 = '01900000-0000-7000-8000-000000000002';

type StockRow = { id: number; storeId: string; productId: string; quantity: number };
type Key = { storeId_productId: { storeId: string; productId: string } };

/**
 * Pengganti Prisma.TransactionClient di memori, hanya untuk method yang dipakai service.
 * Tidak ada rollback: rollback adalah tugas Prisma begitu error keluar dari callback
 * $transaction, jadi test cukup memastikan error memang dilempar keluar.
 */
function createFakeTx(initial: Array<Omit<StockRow, 'id'>> = []) {
  const stocks: StockRow[] = initial.map((row, i) => ({ id: i + 1, ...row }));
  const journals: Array<Record<string, unknown>> = [];
  const find = ({ storeId_productId: k }: Key) =>
    stocks.find((s) => s.storeId === k.storeId && s.productId === k.productId);
  const pick = (row: StockRow) => ({ id: row.id, quantity: row.quantity });

  const tx = {
    stock: {
      async upsert(args: { where: Key; create: Omit<StockRow, 'id'>; update: { quantity: { increment: number } } }) {
        const row = find(args.where);
        if (row) {
          row.quantity += args.update.quantity.increment;
          return pick(row);
        }
        const created = { id: stocks.length + 1, ...args.create };
        stocks.push(created);
        return pick(created);
      },
      async update(args: { where: Key & { quantity: { gte: number } }; data: { quantity: { decrement: number } } }) {
        const row = find(args.where);
        if (!row || row.quantity < args.where.quantity.gte) {
          throw new Prisma.PrismaClientKnownRequestError('No record found', { code: 'P2025', clientVersion: 'test' });
        }
        row.quantity -= args.data.quantity.decrement;
        return pick(row);
      },
      async findUnique(args: { where: Key }) {
        const row = find(args.where);
        return row ? { quantity: row.quantity } : null;
      },
    },
    stockJournal: {
      async create(args: { data: Record<string, unknown> }) {
        const journal = { id: journals.length + 1, createdAt: new Date(), ...args.data };
        journals.push(journal);
        return journal;
      },
    },
  };

  const quantityOf = (storeId: string, productId: string) =>
    find({ storeId_productId: { storeId, productId } })?.quantity;

  return { tx: tx as unknown as Prisma.TransactionClient, stocks, journals, quantityOf };
}

function input(overrides: Partial<StockJournalInput> = {}): StockJournalInput {
  return {
    storeId: STORE_A,
    productId: PRODUCT_1,
    type: JournalType.IN,
    reason: JournalReason.RESTOCK,
    quantity: 1,
    ...overrides,
  };
}

/** Ganti prisma.$transaction supaya memakai fake tx; kembalikan penghitung panggilan. */
function stubTransaction(tx: Prisma.TransactionClient) {
  const original = prisma.$transaction;
  let calls = 0;
  (prisma as { $transaction: unknown }).$transaction = async (fn: (t: Prisma.TransactionClient) => unknown) => {
    calls++;
    return fn(tx);
  };
  restore = () => {
    (prisma as { $transaction: unknown }).$transaction = original;
  };
  return () => calls;
}
let restore: (() => void) | undefined;

function isAppError(status: number, check?: (err: AppError) => void) {
  return (err: unknown) => {
    assert.ok(err instanceof AppError, `bukan AppError: ${String(err)}`);
    assert.equal(err.status, status);
    check?.(err);
    return true;
  };
}

afterEach(() => {
  restore?.();
  restore = undefined;
});

describe('createStockJournal - stok masuk (IN)', () => {
  it('menambah stok yang sudah ada dan mencatat sebelum/sesudah', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 10 }]);

    const journal = await createStockJournal(input({ quantity: 5 }), db.tx);

    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 15);
    assert.equal(journal.type, JournalType.IN);
    assert.equal(journal.reason, JournalReason.RESTOCK);
    assert.equal(journal.quantity, 5);
    assert.equal(journal.quantityBefore, 10);
    assert.equal(journal.quantityAfter, 15);
    assert.equal(journal.stockId, 1);
  });

  it('membuat baris stok bila belum ada', async () => {
    const db = createFakeTx();

    const journal = await createStockJournal(input({ reason: JournalReason.INITIAL, quantity: 7 }), db.tx);

    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 7);
    assert.equal(journal.quantityBefore, 0);
    assert.equal(journal.quantityAfter, 7);
  });
});

describe('createStockJournal - stok keluar (OUT)', () => {
  it('mengurangi stok dan menyimpan orderId', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 10 }]);
    const orderId = '01900000-0000-7000-8000-0000000000aa';

    const journal = await createStockJournal(
      input({ type: JournalType.OUT, reason: JournalReason.ORDER, quantity: 3, orderId }),
      db.tx,
    );

    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 7);
    assert.equal(journal.quantityBefore, 10);
    assert.equal(journal.quantityAfter, 7);
    assert.equal(journal.orderId, orderId);
  });

  it('boleh menghabiskan stok tepat sampai 0', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 5 }]);

    const journal = await createStockJournal(
      input({ type: JournalType.OUT, reason: JournalReason.ADJUSTMENT, quantity: 5 }),
      db.tx,
    );

    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 0);
    assert.equal(journal.quantityAfter, 0);
  });

  it('menolak OUT yang melebihi stok (409) tanpa mengubah stok atau menulis jurnal', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 2 }]);

    await assert.rejects(
      createStockJournal(input({ type: JournalType.OUT, reason: JournalReason.ORDER, quantity: 3 }), db.tx),
      isAppError(409, (err) => {
        assert.match(err.message, /Stok tidak mencukupi/);
        assert.deepEqual(err.details, { storeId: STORE_A, productId: PRODUCT_1, available: 2, requested: 3 });
      }),
    );
    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 2);
    assert.equal(db.journals.length, 0);
  });

  it('menolak OUT pada stok yang belum ada (tersedia 0)', async () => {
    const db = createFakeTx();

    await assert.rejects(
      createStockJournal(input({ type: JournalType.OUT, reason: JournalReason.ORDER, quantity: 1 }), db.tx),
      isAppError(409, (err) => assert.equal((err.details as { available: number }).available, 0)),
    );
    assert.equal(db.stocks.length, 0);
  });

  it('meneruskan error Prisma selain P2025 apa adanya', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 5 }]);
    const failure = new Error('koneksi putus');
    (db.tx.stock as unknown as { update: () => never }).update = () => {
      throw failure;
    };

    await assert.rejects(
      createStockJournal(input({ type: JournalType.OUT, reason: JournalReason.ORDER, quantity: 1 }), db.tx),
      (err) => err === failure,
    );
  });
});

describe('createStockJournal - validasi input', () => {
  for (const quantity of [0, -1, 1.5, Number.NaN, STOCK_QUANTITY_MAX + 1]) {
    it(`menolak quantity ${quantity} (400) sebelum menyentuh database`, async () => {
      const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 10 }]);

      await assert.rejects(
        createStockJournal(input({ quantity }), db.tx),
        isAppError(400, (err) => assert.ok('quantity' in (err.details as object))),
      );
      assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 10);
      assert.equal(db.journals.length, 0);
    });
  }

  const mismatches: Array<[JournalType, JournalReason]> = [
    [JournalType.OUT, JournalReason.RESTOCK],
    [JournalType.OUT, JournalReason.INITIAL],
    [JournalType.OUT, JournalReason.ORDER_CANCEL],
    [JournalType.IN, JournalReason.ORDER],
    [JournalType.IN, JournalReason.MUTATION_OUT],
  ];
  for (const [type, reason] of mismatches) {
    it(`menolak ${type} dengan alasan ${reason} (400)`, async () => {
      const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 10 }]);

      await assert.rejects(
        createStockJournal(input({ type, reason }), db.tx),
        isAppError(400, (err) => assert.ok('reason' in (err.details as object))),
      );
      assert.equal(db.journals.length, 0);
    });
  }

  it('ADJUSTMENT boleh untuk IN maupun OUT', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 10 }]);

    await createStockJournal(input({ type: JournalType.IN, reason: JournalReason.ADJUSTMENT, quantity: 2 }), db.tx);
    await createStockJournal(input({ type: JournalType.OUT, reason: JournalReason.ADJUSTMENT, quantity: 4 }), db.tx);

    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 8);
    assert.equal(db.journals.length, 2);
  });
});

describe('createStockJournal - isi jurnal', () => {
  it('merapikan note: spasi saja menjadi null, sisanya di-trim', async () => {
    const db = createFakeTx();

    const empty = await createStockJournal(input({ note: '   ' }), db.tx);
    const filled = await createStockJournal(input({ note: '  stock opname  ' }), db.tx);
    const missing = await createStockJournal(input(), db.tx);

    assert.equal(empty.note, null);
    assert.equal(filled.note, 'stock opname');
    assert.equal(missing.note, null);
  });

  it('menyimpan createdById dan stockMutationId; default null', async () => {
    const db = createFakeTx();
    const adminId = '01900000-0000-7000-8000-0000000000ad';
    const mutationId = '01900000-0000-7000-8000-0000000000bb';

    const withIds = await createStockJournal(
      input({ reason: JournalReason.MUTATION_IN, createdById: adminId, stockMutationId: mutationId }),
      db.tx,
    );
    const withoutIds = await createStockJournal(input(), db.tx);

    assert.equal(withIds.createdById, adminId);
    assert.equal(withIds.stockMutationId, mutationId);
    assert.equal(withoutIds.createdById, null);
    assert.equal(withoutIds.stockMutationId, null);
    assert.equal(withoutIds.orderId, null);
  });
});

describe('createStockJournal - transaksi', () => {
  it('tanpa tx membuka prisma.$transaction sendiri', async () => {
    const db = createFakeTx();
    const calls = stubTransaction(db.tx);

    await createStockJournal(input({ quantity: 4 }));

    assert.equal(calls(), 1);
    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 4);
  });

  it('dengan tx tidak membuka transaksi baru', async () => {
    const db = createFakeTx();
    const calls = stubTransaction(db.tx);

    await createStockJournal(input(), db.tx);

    assert.equal(calls(), 0);
  });

  it('input tidak valid ditolak sebelum transaksi dibuka', async () => {
    const db = createFakeTx();
    const calls = stubTransaction(db.tx);

    await assert.rejects(createStockJournal(input({ quantity: 0 })), isAppError(400));
    assert.equal(calls(), 0);
  });
});

describe('createStockJournals - banyak item', () => {
  it('input kosong mengembalikan [] tanpa membuka transaksi', async () => {
    const db = createFakeTx();
    const calls = stubTransaction(db.tx);

    assert.deepEqual(await createStockJournals([]), []);
    assert.equal(calls(), 0);
  });

  it('semua item diproses dalam satu transaksi, terurut storeId lalu productId', async () => {
    const db = createFakeTx([
      { storeId: STORE_A, productId: PRODUCT_1, quantity: 10 },
      { storeId: STORE_A, productId: PRODUCT_2, quantity: 10 },
      { storeId: STORE_B, productId: PRODUCT_1, quantity: 10 },
    ]);
    const calls = stubTransaction(db.tx);
    const out = { type: JournalType.OUT, reason: JournalReason.ORDER } as const;

    const results = await createStockJournals([
      input({ ...out, storeId: STORE_B, productId: PRODUCT_1, quantity: 1 }),
      input({ ...out, storeId: STORE_A, productId: PRODUCT_2, quantity: 2 }),
      input({ ...out, storeId: STORE_A, productId: PRODUCT_1, quantity: 3 }),
    ]);

    assert.equal(calls(), 1);
    assert.deepEqual(
      results.map((j) => j.stockId),
      [1, 2, 3],
    );
    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 7);
    assert.equal(db.quantityOf(STORE_A, PRODUCT_2), 8);
    assert.equal(db.quantityOf(STORE_B, PRODUCT_1), 9);
  });

  it('memvalidasi semua item sebelum stok mana pun berubah', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 10 }]);

    await assert.rejects(
      createStockJournals([input({ quantity: 2 }), input({ productId: PRODUCT_2, quantity: 0 })], db.tx),
      isAppError(400),
    );
    assert.equal(db.quantityOf(STORE_A, PRODUCT_1), 10);
    assert.equal(db.journals.length, 0);
  });

  it('melempar 409 keluar bila satu item kurang stok (Prisma lalu me-rollback semuanya)', async () => {
    const db = createFakeTx([
      { storeId: STORE_A, productId: PRODUCT_1, quantity: 10 },
      { storeId: STORE_A, productId: PRODUCT_2, quantity: 1 },
    ]);
    const out = { type: JournalType.OUT, reason: JournalReason.ORDER } as const;

    await assert.rejects(
      createStockJournals(
        [input({ ...out, productId: PRODUCT_1, quantity: 2 }), input({ ...out, productId: PRODUCT_2, quantity: 5 })],
        db.tx,
      ),
      isAppError(409, (err) => assert.equal((err.details as { productId: string }).productId, PRODUCT_2)),
    );
  });

  it('produk yang sama dua kali dihitung berurutan', async () => {
    const db = createFakeTx([{ storeId: STORE_A, productId: PRODUCT_1, quantity: 5 }]);
    const out = input({ type: JournalType.OUT, reason: JournalReason.ORDER, quantity: 3 });

    await assert.rejects(
      createStockJournals([out, out], db.tx),
      isAppError(409, (err) => assert.equal((err.details as { available: number }).available, 2)),
    );
  });
});
